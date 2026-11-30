import { periodEnd, periodStart } from "../period";
import type { NetwoClient, NetwoLine, NetwoOrderResult, NetwoUsage } from "./types";

/** Délai simulé entre la commande et l'activation de la ligne. */
const ACTIVATION_DELAY_MS = 60_000;

function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Nombre pseudo-aléatoire stable dans [0, 1) dérivé d'une graine. */
function rand(seed: string): number {
  return hash(seed) / 2 ** 32;
}

function digits(seed: string, length: number): string {
  let out = "";
  for (let i = 0; out.length < length; i++) out += String(hash(`${seed}:${i}`) % 10);
  return out;
}

function createdAtOf(lineId: string): number {
  return Number(lineId.split("-")[1] ?? 0);
}

/** Part du mois pendant laquelle la ligne a été active (0 si pas encore activée). */
function activeFraction(lineId: string, period: string): number {
  const start = periodStart(period).getTime();
  const end = periodEnd(period).getTime();
  const from = Math.max(start, createdAtOf(lineId) + ACTIVATION_DELAY_MS);
  const to = Math.min(end, Date.now());
  return to <= from ? 0 : (to - from) / (end - start);
}

function lineFromId(lineId: string): NetwoLine {
  const ts = createdAtOf(lineId);
  const active = Date.now() - ts >= ACTIVATION_DELAY_MS;
  return {
    lineId,
    iccid: `893320${digits(lineId + "iccid", 13)}`,
    msisdn: `+336${digits(lineId + "msisdn", 8)}`,
    status: active ? "ACTIVE" : "PENDING",
  };
}

/**
 * Netwo simulé pour le développement : aucune donnée n'est envoyée nulle part.
 * La consommation est déterministe (même ligne + même mois = mêmes chiffres)
 * et progresse au fil du mois.
 */
export class MockNetwoClient implements NetwoClient {
  async orderSims(input: { quantity: number; reference: string }): Promise<NetwoOrderResult> {
    const now = Date.now();
    const lines = Array.from({ length: input.quantity }, (_, i) => {
      const lineId = `mock-${now}-${digits(`${input.reference}:${i}`, 6)}`;
      return { ...lineFromId(lineId), status: "PENDING" as const };
    });
    return { orderId: `mock-order-${now}`, lines };
  }

  async getLine(lineId: string): Promise<NetwoLine> {
    return lineFromId(lineId);
  }

  async getUsage(lineId: string, period: string): Promise<NetwoUsage> {
    const seed = `${lineId}:${period}`;
    const profile = rand(seed + "profile");
    // 70 % de petits consommateurs, 20 % moyens, 10 % gros
    const monthlyDataMb =
      profile < 0.7
        ? rand(seed + "d") * 300
        : profile < 0.9
          ? 300 + rand(seed + "d") * 1200
          : 2000 + rand(seed + "d") * 6000;
    const f = activeFraction(lineId, period);
    return {
      dataMb: Math.round(monthlyDataMb * f),
      voiceMinutes: Math.round(rand(seed + "v") * 300 * f),
      smsCount: Math.round(rand(seed + "s") * 200 * f),
    };
  }

  async suspendLine(): Promise<void> {}
  async reactivateLine(): Promise<void> {}
  async terminateLine(): Promise<void> {}
}
