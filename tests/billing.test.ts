import { describe, expect, it } from "vitest";
import { computeMonthlyBill, computePool, DEFAULT_PRICING, isSimBilledInPeriod, MB_PER_GB } from "@/lib/billing";

const GB = MB_PER_GB;

describe("data mutualisée", () => {
  it("exemple SYIT : 10 cartes, une à 10 Go et neuf à 0 → pas de surplus", () => {
    const bill = computeMonthlyBill(10, 10 * GB + 0 * 9);
    expect(bill.includedGb).toBe(10);
    expect(bill.overageCents).toBe(0);
    expect(bill.subscriptionCents).toBe(10_000);
    expect(bill.totalCents).toBe(10_000);
  });

  it("10 cartes, 13 Go au total → 3 Go de surplus à 3 €", () => {
    const bill = computeMonthlyBill(10, 13 * GB);
    expect(bill.billableOverageGb).toBe(3);
    expect(bill.overageCents).toBe(900);
    expect(bill.totalCents).toBe(10_900);
  });

  it("chaque Go entamé est facturé par défaut", () => {
    const pool = computePool(10, 13.2 * GB);
    expect(pool.billableOverageGb).toBe(4);
    expect(pool.overageCents).toBe(1200);
  });

  it("pas d'arrondi au Go supérieur sur un dépassement nul à la virgule flottante près", () => {
    const pool = computePool(3, 3 * GB + 1e-9);
    expect(pool.billableOverageGb).toBe(0);
  });

  it("mode au prorata", () => {
    const pool = computePool(10, 13.2 * GB, { ...DEFAULT_PRICING, overageRounding: "exact" });
    expect(pool.overageCents).toBe(960);
  });

  it("aucune carte → tout est en surplus, sans abonnement", () => {
    const bill = computeMonthlyBill(0, 2 * GB);
    expect(bill.subscriptionCents).toBe(0);
    expect(bill.overageCents).toBe(600);
  });

  it("refuse les valeurs négatives", () => {
    expect(() => computePool(-1, 0)).toThrow();
  });
});

describe("cartes facturées sur un mois", () => {
  const start = new Date(2026, 10, 1);
  const end = new Date(2026, 11, 1);

  it("carte en service tout le mois", () => {
    expect(isSimBilledInPeriod({ createdAt: new Date(2026, 5, 1), terminatedAt: null }, start, end)).toBe(true);
  });
  it("carte commandée en cours de mois : mois complet, pas de prorata", () => {
    expect(isSimBilledInPeriod({ createdAt: new Date(2026, 10, 28), terminatedAt: null }, start, end)).toBe(true);
  });
  it("carte commandée le mois suivant", () => {
    expect(isSimBilledInPeriod({ createdAt: new Date(2026, 11, 2), terminatedAt: null }, start, end)).toBe(false);
  });
  it("carte résiliée en cours de mois : encore due ce mois-ci", () => {
    expect(
      isSimBilledInPeriod({ createdAt: new Date(2026, 1, 1), terminatedAt: new Date(2026, 10, 10) }, start, end),
    ).toBe(true);
  });
  it("résiliation Netwo effective le 1er du mois : plus facturée ce mois-là", () => {
    expect(
      isSimBilledInPeriod({ createdAt: new Date(2026, 1, 1), terminatedAt: new Date(2026, 10, 1) }, start, end),
    ).toBe(false);
  });
  it("résiliation programmée au 1er du mois suivant : mois en cours dû", () => {
    expect(
      isSimBilledInPeriod({ createdAt: new Date(2026, 1, 1), terminatedAt: new Date(2026, 11, 1) }, start, end),
    ).toBe(true);
  });
  it("commande annulée par Netwo : jamais facturée", () => {
    expect(
      isSimBilledInPeriod({ createdAt: new Date(2026, 10, 3), terminatedAt: null, status: "CANCELLED" }, start, end),
    ).toBe(false);
  });
  it("carte résiliée avant le mois : plus facturée", () => {
    expect(
      isSimBilledInPeriod({ createdAt: new Date(2026, 1, 1), terminatedAt: new Date(2026, 9, 30) }, start, end),
    ).toBe(false);
  });
});
