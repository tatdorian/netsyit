import type { PricingConfig } from "./billing";

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`Variable d'environnement ${name} invalide : "${raw}"`);
  }
  return n;
}

export function getPricingConfig(): PricingConfig {
  const rounding = process.env.OVERAGE_ROUNDING === "exact" ? "exact" : "ceil";
  return {
    simMonthlyPriceCents: Math.round(num("SIM_MONTHLY_PRICE_EUR", 10) * 100),
    includedDataGbPerSim: num("SIM_INCLUDED_DATA_GB", 1),
    overagePricePerGbCents: Math.round(num("OVERAGE_PRICE_PER_GB_EUR", 3) * 100),
    overageRounding: rounding,
  };
}

export function getVatRate(): number {
  return num("VAT_RATE", 20);
}
