import { computeMonthlyBill, isSimBilledInPeriod } from "../billing";
import { getPricingConfig } from "../config";
import { prisma } from "../db";
import { periodEnd, periodStart, type Period } from "../period";
import { syncUsage } from "./usage";

/** Vue d'ensemble d'un client sur un mois : cartes, consommation, estimation de facture. */
export async function getClientOverview(clientId: string, period: Period) {
  let syncError: string | null = null;
  try {
    await syncUsage(clientId, period);
  } catch (e) {
    syncError = e instanceof Error ? e.message : String(e);
    console.error("[netwo] synchronisation de la consommation échouée", e);
  }

  const start = periodStart(period);
  const end = periodEnd(period);
  const sims = await prisma.sim.findMany({
    where: { clientId },
    include: { usages: { where: { period } } },
    orderBy: [{ createdAt: "asc" }],
  });

  const rows = sims.map((sim) => {
    const u = sim.usages[0];
    return {
      id: sim.id,
      label: sim.label,
      iccid: sim.iccid,
      msisdn: sim.msisdn,
      status: sim.status,
      createdAt: sim.createdAt,
      billed: isSimBilledInPeriod(sim, start, end),
      dataMb: u?.dataMb ?? 0,
      voiceMinutes: u?.voiceMinutes ?? 0,
      smsCount: u?.smsCount ?? 0,
      syncedAt: u?.syncedAt ?? null,
    };
  });

  const billedRows = rows.filter((r) => r.billed);
  const totals = billedRows.reduce(
    (acc, r) => ({
      dataMb: acc.dataMb + r.dataMb,
      voiceMinutes: acc.voiceMinutes + r.voiceMinutes,
      smsCount: acc.smsCount + r.smsCount,
    }),
    { dataMb: 0, voiceMinutes: 0, smsCount: 0 },
  );

  const pricing = getPricingConfig();
  const bill = computeMonthlyBill(billedRows.length, totals.dataMb, pricing);

  const counts = {
    active: rows.filter((r) => r.status === "ACTIVE").length,
    pending: rows.filter((r) => r.status === "PENDING").length,
    suspended: rows.filter((r) => r.status === "SUSPENDED").length,
    terminated: rows.filter((r) => r.status === "TERMINATED").length,
  };

  return { period, rows, totals, bill, counts, pricing, syncError };
}
