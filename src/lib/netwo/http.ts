import { nextPeriod } from "../period";
import type {
  NetwoCdrEvent,
  NetwoClient,
  NetwoProductChoice,
  NetwoServiceStatus,
  NetwoSubscribeInput,
  NetwoSubscriptionDetail,
  NetwoSubscriptionStatus,
} from "./types";
import { NetwoError } from "./types";

/**
 * Client de l'API Netwo — Mobile Client API v2-beta.
 *
 * Authentification : en-têtes `x-api-key` + `x-actor-slug` (+ `x-realm: test` pour le bac à sable).
 * Doc : https://developer.netwo.io/v2.0-beta/docs/souscription-ligne-mobile
 */

const PREFIX = "/api/v2-beta/mobile";
const PAGE_SIZE = 200;

type Query = Record<string, string | number | string[] | undefined>;

function buildQuery(q: Query): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined) continue;
    // Convention Netwo pour les listes : name[]=a&name[]=b
    if (Array.isArray(v)) for (const item of v) parts.push(`${encodeURIComponent(k)}[]=${encodeURIComponent(item)}`);
    else parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

interface RawVariant {
  variant_id?: string;
  sku: string;
  quota_label?: string | null;
  esim: boolean;
  sim_identifier_type: "iccid" | "nsce";
  pay_as_you_go: boolean;
  voice: boolean;
  sms: boolean;
}

interface RawProduct {
  product_version_id: string;
  name: string;
  variants_or_pfs: RawVariant[] | RawVariant;
}

export class HttpNetwoClient implements NetwoClient {
  constructor(
    private readonly opts: { baseUrl: string; apiKey: string; actorSlug: string; realm?: string },
  ) {
    if (!opts.apiKey || !opts.actorSlug) {
      throw new Error("NETWO_API_KEY et NETWO_ACTOR_SLUG sont requis (ou passez NETWO_MODE=mock)");
    }
  }

  private async request<T>(method: string, path: string, body?: unknown, attempt = 0): Promise<T> {
    const headers: Record<string, string> = {
      "x-api-key": this.opts.apiKey,
      "x-actor-slug": this.opts.actorSlug,
      accept: "application/json",
    };
    if (this.opts.realm) headers["x-realm"] = this.opts.realm;
    if (body !== undefined) headers["content-type"] = "application/json";

    const res = await fetch(`${this.opts.baseUrl}${PREFIX}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });

    // Limite : 200 appels / minute. On attend la fin de la fenêtre puis on réessaie (2 fois max).
    if (res.status === 429 && attempt < 2) {
      const reset = Number(res.headers.get("x-ratelimit-reset") ?? 5);
      await new Promise((r) => setTimeout(r, Math.min(Math.max(reset, 1), 60) * 1000));
      return this.request<T>(method, path, body, attempt + 1);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new NetwoError(`Netwo ${method} ${path} → ${res.status}`, res.status, text.slice(0, 1000));
    }
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async findProduct(sku: string): Promise<NetwoProductChoice | null> {
    const products = await this.request<RawProduct[]>("GET", "/products");
    for (const p of products) {
      const variants = Array.isArray(p.variants_or_pfs) ? p.variants_or_pfs : [p.variants_or_pfs];
      const v = variants.find((x) => x.sku === sku);
      if (v) {
        return {
          sku: v.sku,
          name: p.name,
          productVersionId: p.product_version_id,
          // Produit sans variantes : pas de variant_id à envoyer
          variantId: Array.isArray(p.variants_or_pfs) ? (v.variant_id ?? null) : null,
          quotaLabel: v.quota_label ?? null,
          esim: v.esim,
          simIdentifierType: v.sim_identifier_type,
          payAsYouGo: v.pay_as_you_go,
          voice: v.voice,
          sms: v.sms,
        };
      }
    }
    return null;
  }

  async subscribe(input: NetwoSubscribeInput) {
    const simCard =
      input.simCard.type === "esim"
        ? "esim"
        : { regular: { [input.product.simIdentifierType]: input.simCard.identifier } };

    const res = await this.request<{ subscription_id: string; status: NetwoSubscriptionStatus }>(
      "POST",
      "/subscriptions",
      {
        product_version_id: input.product.productVersionId,
        ...(input.product.variantId ? { variant_id: input.product.variantId } : {}),
        sim_card: simCard,
        customer: { name: input.customer.name, company_number: input.customer.companyNumber },
        external_reference: input.externalReference,
        ...(input.product.payAsYouGo ? { main_area_data_quota_bytes: input.mainAreaDataQuotaBytes } : {}),
      },
    );
    return { subscriptionId: res.subscription_id, status: res.status };
  }

  async getSubscriptionStatus(subscriptionId: string) {
    // La réponse est un littéral JSON de type string, ex. "deploying"
    return this.request<NetwoSubscriptionStatus>(
      "GET",
      `/subscriptions/${encodeURIComponent(subscriptionId)}/status`,
    );
  }

  async getSubscription(subscriptionId: string): Promise<NetwoSubscriptionDetail> {
    const res = await this.request<{
      subscription_id: string;
      service: null | {
        msisdn?: string | null;
        suspension_status?: "enabled" | "suspended" | null;
        termination_date?: string | null;
        activated_at?: string | null;
        sim_card?: null | { iccid?: string | null; activation_code?: string | null };
      };
    }>("GET", `/subscriptions/${encodeURIComponent(subscriptionId)}?legacy=false`);
    const s = res.service;
    return {
      subscriptionId: res.subscription_id,
      msisdn: s?.msisdn ?? null,
      iccid: s?.sim_card?.iccid ?? null,
      esimActivationCode: s?.sim_card?.activation_code ?? null,
      suspensionStatus: s?.suspension_status ?? null,
      terminationDate: s?.termination_date ?? null,
      activatedAt: s?.activated_at ?? null,
    };
  }

  async getServiceStatuses(subscriptionIds: string[]) {
    const out = new Map<string, NetwoServiceStatus>();
    for (const ids of chunk(subscriptionIds, 50)) {
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const page = await this.request<{
          elements: { subscription_id: string; service_status: NetwoServiceStatus }[];
          total_results: number;
        }>("GET", `/services${buildQuery({ subscription_ids: ids, limit: PAGE_SIZE, offset })}`);
        for (const e of page.elements) out.set(e.subscription_id, e.service_status);
        if (offset + PAGE_SIZE >= page.total_results || page.elements.length === 0) break;
      }
    }
    return out;
  }

  async setSuspension(subscriptionId: string, status: "suspended" | "enabled") {
    await this.request("PUT", `/subscriptions/${encodeURIComponent(subscriptionId)}/update-suspension-status`, {
      status,
    });
  }

  async setTerminationDate(subscriptionId: string, date: string | null) {
    await this.request("PATCH", `/subscriptions/${encodeURIComponent(subscriptionId)}`, {
      termination_date: date,
    });
  }

  async getMonthlyDataBytes(period: string, subscriptionIds: string[]) {
    const wanted = new Set(subscriptionIds);
    const out = new Map<string, number>();
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await this.request<{
        elements: {
          subscription_id: string;
          history: { volumes: { volume_in_bytes: number }[] }[];
        }[];
        total_results: number;
      }>(
        "GET",
        `/subscriptions/consumption-history${buildQuery({
          step: "monthly",
          start_date: `${period}-01`,
          end_date: `${nextPeriod(period)}-01`,
          limit: PAGE_SIZE,
          offset,
        })}`,
      );
      for (const e of page.elements) {
        if (!wanted.has(e.subscription_id)) continue;
        // Somme de toutes les zones (national, Europe/DOM…)
        const bytes = e.history.reduce(
          (sum, h) => sum + h.volumes.reduce((s, v) => s + Number(v.volume_in_bytes), 0),
          0,
        );
        out.set(e.subscription_id, bytes);
      }
      if (offset + PAGE_SIZE >= page.total_results || page.elements.length === 0) break;
    }
    return out;
  }

  async getCdrEvents(kind: "voice" | "sms", since: Date, limit: number): Promise<NetwoCdrEvent[]> {
    const events = await this.request<
      {
        event_date: string;
        event_data:
          | {
              event_type: "published";
              cdr_id: number;
              msisdn: string;
              direction: "incoming" | "outgoing";
              duration_sec?: number;
              call_start_date?: string;
              date?: string;
            }
          | { event_type: "deleted"; cdr_id: number };
      }[]
    >("GET", `/cdr/${kind}${buildQuery({ start_time: since.toISOString(), limit })}`);

    return events.map((e): NetwoCdrEvent => {
      const d = e.event_data;
      if (d.event_type === "deleted") return { type: "deleted", eventDate: e.event_date, cdrId: String(d.cdr_id) };
      return {
        type: "published",
        eventDate: e.event_date,
        cdrId: String(d.cdr_id),
        msisdn: d.msisdn,
        direction: d.direction,
        durationSec: kind === "voice" ? Number(d.duration_sec ?? 0) : 0,
        occurredAt: (kind === "voice" ? d.call_start_date : d.date) ?? e.event_date,
      };
    });
  }
}
