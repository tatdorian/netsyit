import type {
  NetwoClient,
  NetwoLine,
  NetwoLineStatus,
  NetwoOrderResult,
  NetwoShipping,
  NetwoUsage,
} from "./types";
import { NetwoError } from "./types";

/**
 * Client HTTP de l'API Netwo.
 *
 * ⚠️ Les chemins et formats ci-dessous sont des HYPOTHÈSES à aligner sur la
 * documentation officielle de l'API Netwo dès qu'elle est disponible. Toute la
 * correspondance est concentrée ici : le reste de l'application ne dépend que
 * de l'interface NetwoClient.
 */
export class HttpNetwoClient implements NetwoClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {
    if (!apiKey) throw new Error("NETWO_API_KEY manquante (ou passez NETWO_MODE=mock)");
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(new URL(path, this.baseUrl), {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new NetwoError(`Netwo ${method} ${path} → ${res.status} ${text.slice(0, 300)}`, res.status);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  private static mapStatus(raw: string): NetwoLineStatus {
    const s = raw.toUpperCase();
    if (s.includes("SUSPEND")) return "SUSPENDED";
    if (s.includes("TERMIN") || s.includes("RESIL") || s.includes("CANCEL")) return "TERMINATED";
    if (s.includes("ACTIV")) return "ACTIVE";
    return "PENDING";
  }

  private static mapLine(raw: {
    id: string;
    iccid?: string | null;
    msisdn?: string | null;
    status: string;
  }): NetwoLine {
    return {
      lineId: raw.id,
      iccid: raw.iccid ?? null,
      msisdn: raw.msisdn ?? null,
      status: HttpNetwoClient.mapStatus(raw.status),
    };
  }

  async orderSims(input: {
    accountId: string | null;
    quantity: number;
    shipping: NetwoShipping;
    reference: string;
  }): Promise<NetwoOrderResult> {
    // TODO(netwo-doc): endpoint et payload de commande de SIM physiques
    const res = await this.request<{
      id: string;
      lines: { id: string; iccid?: string; msisdn?: string; status: string }[];
    }>("POST", "/v1/sim-orders", {
      account_id: input.accountId,
      quantity: input.quantity,
      external_reference: input.reference,
      shipping_address: {
        name: input.shipping.name,
        street: input.shipping.address,
        zip_code: input.shipping.zip,
        city: input.shipping.city,
        country: "FR",
      },
    });
    return { orderId: res.id, lines: res.lines.map(HttpNetwoClient.mapLine) };
  }

  async getLine(lineId: string): Promise<NetwoLine> {
    // TODO(netwo-doc)
    const res = await this.request<{ id: string; iccid?: string; msisdn?: string; status: string }>(
      "GET",
      `/v1/lines/${encodeURIComponent(lineId)}`,
    );
    return HttpNetwoClient.mapLine(res);
  }

  async getUsage(lineId: string, period: string): Promise<NetwoUsage> {
    // TODO(netwo-doc) : unité de la data (octets ? Mo ?) à confirmer
    const res = await this.request<{ data_mb: number; voice_minutes: number; sms_count: number }>(
      "GET",
      `/v1/lines/${encodeURIComponent(lineId)}/usage?period=${encodeURIComponent(period)}`,
    );
    return { dataMb: res.data_mb, voiceMinutes: res.voice_minutes, smsCount: res.sms_count };
  }

  async suspendLine(lineId: string): Promise<void> {
    await this.request("POST", `/v1/lines/${encodeURIComponent(lineId)}/suspend`); // TODO(netwo-doc)
  }

  async reactivateLine(lineId: string): Promise<void> {
    await this.request("POST", `/v1/lines/${encodeURIComponent(lineId)}/reactivate`); // TODO(netwo-doc)
  }

  async terminateLine(lineId: string): Promise<void> {
    await this.request("POST", `/v1/lines/${encodeURIComponent(lineId)}/terminate`); // TODO(netwo-doc)
  }
}
