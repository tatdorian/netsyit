/**
 * Règles de facturation SYIT (fonctions pures, testées dans tests/billing.test.ts).
 *
 * - Chaque carte SIM facturée sur le mois coûte un abonnement fixe (10 € HT par défaut).
 * - Chaque carte apporte un volume de data inclus (1 Go par défaut) dans un pot commun
 *   au client : la consommation est mutualisée sur toutes ses cartes.
 * - Seul le dépassement du pot commun est facturé (3 € HT / Go par défaut).
 */

export const MB_PER_GB = 1024;

export interface PricingConfig {
  simMonthlyPriceCents: number;
  includedDataGbPerSim: number;
  overagePricePerGbCents: number;
  /** "ceil" : chaque Go entamé est facturé. "exact" : facturé au prorata (au centime). */
  overageRounding: "ceil" | "exact";
}

export const DEFAULT_PRICING: PricingConfig = {
  simMonthlyPriceCents: 1000,
  includedDataGbPerSim: 1,
  overagePricePerGbCents: 300,
  overageRounding: "ceil",
};

export interface PoolResult {
  billedSimCount: number;
  includedGb: number;
  usedGb: number;
  /** Dépassement réel, non arrondi */
  overageGb: number;
  /** Quantité facturée sur la ligne de surplus */
  billableOverageGb: number;
  overageCents: number;
}

export interface MonthlyBill extends PoolResult {
  subscriptionCents: number;
  totalCents: number;
}

/** Évite les artefacts de virgule flottante (ex: 3.0000000001 Go arrondi à 4). */
function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function computePool(
  billedSimCount: number,
  totalDataMb: number,
  config: PricingConfig = DEFAULT_PRICING,
): PoolResult {
  if (billedSimCount < 0 || totalDataMb < 0) {
    throw new Error("Le nombre de cartes et la consommation doivent être positifs");
  }
  const includedGb = billedSimCount * config.includedDataGbPerSim;
  const usedGb = roundTo(totalDataMb / MB_PER_GB, 6);
  const overageGb = Math.max(0, roundTo(usedGb - includedGb, 6));

  let billableOverageGb: number;
  let overageCents: number;
  if (config.overageRounding === "ceil") {
    billableOverageGb = Math.ceil(overageGb);
    overageCents = billableOverageGb * config.overagePricePerGbCents;
  } else {
    billableOverageGb = roundTo(overageGb, 3);
    overageCents = Math.round(overageGb * config.overagePricePerGbCents);
  }

  return { billedSimCount, includedGb, usedGb, overageGb, billableOverageGb, overageCents };
}

export function computeMonthlyBill(
  billedSimCount: number,
  totalDataMb: number,
  config: PricingConfig = DEFAULT_PRICING,
): MonthlyBill {
  const pool = computePool(billedSimCount, totalDataMb, config);
  const subscriptionCents = billedSimCount * config.simMonthlyPriceCents;
  return { ...pool, subscriptionCents, totalCents: subscriptionCents + pool.overageCents };
}

/**
 * Une carte est facturée sur un mois si elle a été commandée avant la fin du mois
 * et que sa résiliation ne prend pas effet au plus tard le 1er de ce mois.
 * Chez Netwo, une résiliation prend effet le 1er du mois suivant : le mois en cours
 * reste dû (pas de prorata, pas de frais de mise en service).
 * Une commande annulée par Netwo avant activation n'est jamais facturée.
 */
export function isSimBilledInPeriod(
  sim: { createdAt: Date; terminatedAt: Date | null; status?: string },
  periodStart: Date,
  periodEnd: Date,
): boolean {
  if (sim.status === "CANCELLED") return false;
  if (sim.createdAt >= periodEnd) return false;
  if (sim.terminatedAt && sim.terminatedAt <= periodStart) return false;
  return true;
}
