import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { periodEnd, periodStart } from "../period";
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
 * Netwo simulé pour le développement (NETWO_MODE=mock) : rien n'est envoyé à Netwo.
 * Même contrat que l'API v2 ; l'état (suspensions, résiliations) est gardé dans
 * un fichier local pour survivre aux redémarrages. Consommations déterministes.
 */

const ACTIVATION_DELAY_MS = 60_000;
// NETWO_MOCK_STATE_FILE permet de placer l'état sur un volume partagé (Docker : app + seed).
const STATE_FILE = process.env.NETWO_MOCK_STATE_FILE || path.join(process.cwd(), ".netwo-mock-state.json");

interface MockSub {
  createdAt: number;
  esim: boolean;
  identifier: string | null;
  suspended: boolean;
  terminationDate: string | null;
}
type State = Record<string, MockSub>;

function load(): State {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as State;
  } catch {
    return {};
  }
}
function save(state: State) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
}

function hash(input: string): number {
  return createHash("sha256").update(input).digest().readUInt32BE(0);
}
const rand = (seed: string) => hash(seed) / 2 ** 32;
function digits(seed: string, length: number): string {
  const hex = createHash("sha256").update(seed).digest("hex");
  return BigInt(`0x${hex}`).toString().slice(-length).padStart(length, "0");
}

const msisdnOf = (id: string) => `+336${digits(id + "msisdn", 8)}`;
const activeSince = (s: MockSub) => s.createdAt + ACTIVATION_DELAY_MS;

/** Enregistre une souscription simulée avec une date passée (utilisé par le seed). */
export function seedMockSubscription(id: string, createdAt: Date, esim: boolean) {
  const state = load();
  state[id] = { createdAt: createdAt.getTime(), esim, identifier: null, suspended: false, terminationDate: null };
  save(state);
}

export class MockNetwoClient implements NetwoClient {
  private get(id: string): MockSub {
    const sub = load()[id];
    if (!sub) throw new NetwoError(`Souscription ${id} inconnue`, 404);
    return sub;
  }

  async findProduct(sku: string): Promise<NetwoProductChoice | null> {
    return {
      sku,
      name: "Téléphonie mobile (simulée)",
      productVersionId: "00000000-0000-4000-8000-000000000001",
      variantId: "00000000-0000-4000-8000-000000000002",
      quotaLabel: "Simulation",
      esim: true,
      simIdentifierType: "iccid",
      payAsYouGo: false,
      voice: true,
      sms: true,
    };
  }

  async subscribe(input: NetwoSubscribeInput) {
    const state = load();
    if (input.simCard.type === "physical") {
      const id = input.simCard.identifier;
      if (!/^\d{13,20}$/.test(id)) throw new NetwoError("SIM introuvable", 422);
      if (Object.values(state).some((s) => s.identifier === id && !s.terminationDate)) {
        throw new NetwoError("ICCID déjà engagé", 409);
      }
    }
    const subscriptionId = `mock-${Date.now()}-${digits(input.externalReference, 8)}`;
    state[subscriptionId] = {
      createdAt: Date.now(),
      esim: input.simCard.type === "esim",
      identifier: input.simCard.type === "physical" ? input.simCard.identifier : null,
      suspended: false,
      terminationDate: null,
    };
    save(state);
    return { subscriptionId, status: "created" as NetwoSubscriptionStatus };
  }

  async getSubscriptionStatus(id: string): Promise<NetwoSubscriptionStatus> {
    const sub = this.get(id);
    if (sub.terminationDate && new Date(sub.terminationDate).getTime() <= Date.now()) return "terminated";
    return Date.now() < activeSince(sub) ? "confirmed" : "deploying";
  }

  async getSubscription(id: string): Promise<NetwoSubscriptionDetail> {
    const sub = this.get(id);
    const ready = Date.now() >= activeSince(sub);
    return {
      subscriptionId: id,
      msisdn: ready ? msisdnOf(id) : null,
      iccid: sub.identifier ?? (ready ? `8933${digits(id + "iccid", 15)}` : null),
      esimActivationCode: sub.esim && ready ? `LPA:1$smdp.example.invalid$${digits(id + "lpa", 20)}` : null,
      suspensionStatus: ready ? (sub.suspended ? "suspended" : "enabled") : null,
      terminationDate: sub.terminationDate,
      activatedAt: ready ? new Date(activeSince(sub)).toISOString() : null,
    };
  }

  async getServiceStatuses(ids: string[]) {
    const state = load();
    const out = new Map<string, NetwoServiceStatus>();
    for (const id of ids) {
      const sub = state[id];
      if (!sub) continue;
      if (Date.now() < activeSince(sub)) out.set(id, "initialized");
      else if (sub.terminationDate && new Date(sub.terminationDate).getTime() <= Date.now()) out.set(id, "cancelled");
      else if (sub.terminationDate) out.set(id, "cancellation_in_progress");
      else out.set(id, sub.suspended ? "suspended" : "active");
    }
    return out;
  }

  async setSuspension(id: string, status: "suspended" | "enabled") {
    const state = load();
    if (!state[id]) throw new NetwoError("Souscription inconnue", 404);
    state[id].suspended = status === "suspended";
    save(state);
  }

  async setTerminationDate(id: string, date: string | null) {
    const state = load();
    if (!state[id]) throw new NetwoError("Souscription inconnue", 404);
    state[id].terminationDate = date;
    save(state);
  }

  async getMonthlyDataBytes(period: string, ids: string[]) {
    const state = load();
    const out = new Map<string, number>();
    const start = periodStart(period).getTime();
    const end = periodEnd(period).getTime();
    for (const id of ids) {
      const sub = state[id];
      if (!sub) continue;
      const from = Math.max(start, activeSince(sub));
      const to = Math.min(end, Date.now(), sub.terminationDate ? new Date(sub.terminationDate).getTime() : Infinity);
      const fraction = to <= from ? 0 : (to - from) / (end - start);
      const seed = `${id}:${period}`;
      const profile = rand(seed + "profile");
      // 70 % de petits consommateurs, 20 % moyens, 10 % gros (en Mo / mois complet)
      const monthlyMb =
        profile < 0.7 ? rand(seed + "d") * 300 : profile < 0.9 ? 300 + rand(seed + "d") * 1200 : 2000 + rand(seed + "d") * 6000;
      out.set(id, Math.round(monthlyMb * fraction * 1024 * 1024));
    }
    return out;
  }

  async getCdrEvents(kind: "voice" | "sms", since: Date, limit: number): Promise<NetwoCdrEvent[]> {
    const state = load();
    const now = Date.now();
    const DAY = 86_400_000;
    const firstDay = Math.max(Math.floor(since.getTime() / DAY) * DAY, now - 62 * DAY);
    const events: NetwoCdrEvent[] = [];

    for (const [id, sub] of Object.entries(state)) {
      const msisdn = msisdnOf(id);
      for (let day = firstDay; day <= now; day += DAY) {
        const n = Math.floor(rand(`${id}:${kind}:${day}`) * (kind === "voice" ? 5 : 7));
        for (let i = 0; i < n; i++) {
          const at = day + Math.floor(rand(`${id}:${kind}:${day}:${i}:t`) * DAY);
          if (at < activeSince(sub) || at > now || at < since.getTime()) continue;
          const iso = new Date(at).toISOString();
          events.push({
            type: "published",
            eventDate: iso,
            cdrId: String(hash(`${id}:${kind}:${day}:${i}`)),
            msisdn,
            direction: rand(`${id}:${day}:${i}:dir`) < 0.6 ? "outgoing" : "incoming",
            durationSec: kind === "voice" ? 20 + Math.floor(rand(`${id}:${day}:${i}:d`) * 600) : 0,
            occurredAt: iso,
          });
        }
      }
    }
    events.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
    return events.slice(0, limit);
  }
}
