import { isSimBilledInPeriod } from "../billing";
import { prisma } from "../db";
import { getNetwo } from "../netwo";
import { periodEnd, periodStart, type Period } from "../period";

const DEFAULT_MAX_AGE_MS = 15 * 60_000;

async function inBatches<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn));
  }
}

/**
 * Met à jour depuis Netwo la consommation des cartes du client sur la période
 * (et le statut des cartes en cours d'activation). Les données de moins de
 * `maxAgeMs` ne sont pas redemandées.
 */
export async function syncUsage(
  clientId: string,
  period: Period,
  { maxAgeMs = DEFAULT_MAX_AGE_MS }: { maxAgeMs?: number } = {},
) {
  const netwo = getNetwo();
  const start = periodStart(period);
  const end = periodEnd(period);
  const sims = (
    await prisma.sim.findMany({
      where: { clientId },
      include: { usages: { where: { period } } },
    })
  ).filter((s) => isSimBilledInPeriod(s, start, end));

  const now = Date.now();

  await inBatches(sims, 10, async (sim) => {
    if (sim.status === "PENDING") {
      const line = await netwo.getLine(sim.netwoLineId);
      if (line.status !== "PENDING") {
        await prisma.sim.update({
          where: { id: sim.id },
          data: {
            status: line.status,
            iccid: line.iccid ?? sim.iccid,
            msisdn: line.msisdn ?? sim.msisdn,
            activatedAt: line.status === "ACTIVE" ? new Date() : sim.activatedAt,
          },
        });
      }
    }

    const cached = sim.usages[0];
    if (cached && now - cached.syncedAt.getTime() < maxAgeMs) return;

    const usage = await netwo.getUsage(sim.netwoLineId, period);
    await prisma.simUsage.upsert({
      where: { simId_period: { simId: sim.id, period } },
      create: { simId: sim.id, period, ...usage, syncedAt: new Date() },
      update: { ...usage, syncedAt: new Date() },
    });
  });

  return prisma.simUsage.findMany({ where: { period, simId: { in: sims.map((s) => s.id) } } });
}
