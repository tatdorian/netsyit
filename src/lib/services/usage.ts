import type { SimStatus } from "@prisma/client";
import { isSimBilledInPeriod } from "../billing";
import { prisma } from "../db";
import { getNetwo, type NetwoServiceStatus } from "../netwo";
import { currentPeriod, periodEnd, periodOf, periodStart, previousPeriod, type Period } from "../period";
import { creditCancelledSim } from "./invoicing";

/**
 * Synchronisation avec Netwo, faite pour tout le parc d'un coup (les routes Netwo
 * de consommation et de CDR sont « parc entier ») :
 *  1. statut et détails des lignes (numéro, ICCID, code eSIM, suspension, résiliation) ;
 *  2. tickets voix / SMS (CDR) importés au fil de l'eau grâce à un curseur ;
 *  3. data consommée sur le mois (historique mensuel) ;
 *  4. agrégation dans SimUsage, lu par le tableau de bord et la facturation.
 */

const MIN_INTERVAL_MS = 10 * 60_000;
const CDR_PAGE = 5000;
const BYTES_PER_MB = 1024 * 1024;

const SERVICE_TO_SIM: Record<NetwoServiceStatus, SimStatus> = {
  initialized: "PENDING",
  active: "ACTIVE",
  suspended: "SUSPENDED",
  cancellation_in_progress: "TERMINATION_SCHEDULED",
  cancelled: "TERMINATED",
};

async function inBatches<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(fn));
}

/** 1. Statut et détails des lignes non résiliées. */
export async function syncLines(): Promise<void> {
  const netwo = getNetwo();
  const sims = await prisma.sim.findMany({
    where: { status: { in: ["PENDING", "ACTIVE", "SUSPENDED", "TERMINATION_SCHEDULED"] } },
  });
  if (sims.length === 0) return;
  const statuses = await netwo.getServiceStatuses(sims.map((s) => s.netwoSubscriptionId));

  await inBatches(sims, 5, async (sim) => {
    const svc = statuses.get(sim.netwoSubscriptionId);

    // Pas encore de service : la commande est en cours… ou a été annulée
    if (!svc) {
      const st = await netwo.getSubscriptionStatus(sim.netwoSubscriptionId);
      if (st === "cancelled") {
        await prisma.sim.update({ where: { id: sim.id }, data: { status: "CANCELLED" } });
        await creditCancelledSim(sim.id);
      } else if (st === "terminated") {
        await prisma.sim.update({
          where: { id: sim.id },
          data: { status: "TERMINATED", terminatedAt: sim.terminatedAt ?? new Date() },
        });
      }
      return;
    }

    const status = SERVICE_TO_SIM[svc];
    const needsDetail =
      !sim.msisdn ||
      !sim.iccid ||
      (sim.type === "ESIM" && !sim.esimActivationCode) ||
      status !== sim.status;

    const data: Parameters<typeof prisma.sim.update>[0]["data"] = { status };
    if (needsDetail) {
      const d = await netwo.getSubscription(sim.netwoSubscriptionId);
      data.msisdn = d.msisdn ?? sim.msisdn;
      data.iccid = d.iccid ?? sim.iccid;
      data.esimActivationCode = d.esimActivationCode ?? sim.esimActivationCode;
      if (d.activatedAt && !sim.activatedAt) data.activatedAt = new Date(d.activatedAt);
      if (d.terminationDate) data.terminatedAt = new Date(d.terminationDate);
    }
    if (status === "TERMINATED" && !sim.terminatedAt && !data.terminatedAt) data.terminatedAt = new Date();
    // Résiliation annulée côté Netwo : la ligne redevient normale
    if (["PENDING", "ACTIVE", "SUSPENDED"].includes(status) && sim.terminatedAt) data.terminatedAt = null;

    await prisma.sim.update({ where: { id: sim.id }, data });
  });
}

/** 2. Import incrémental des CDR voix / SMS. */
export async function syncCdrs(kind: "voice" | "sms"): Promise<number> {
  const netwo = getNetwo();
  const key = `cdr:${kind}`;
  const dbKind = kind === "voice" ? "VOICE" : "SMS";
  const state = await prisma.syncState.findUnique({ where: { key } });
  // Premier import : depuis le début du mois précédent
  let since = state?.cursor ? new Date(state.cursor) : periodStart(previousPeriod(currentPeriod()));
  let imported = 0;

  for (let page = 0; page < 50; page++) {
    const events = await netwo.getCdrEvents(kind, since, CDR_PAGE);
    if (events.length === 0) break;

    const ops = events.map((e) =>
      e.type === "deleted"
        ? prisma.cdr.deleteMany({ where: { id: `${kind}:${e.cdrId}` } })
        : prisma.cdr.upsert({
            where: { id: `${kind}:${e.cdrId}` },
            create: {
              id: `${kind}:${e.cdrId}`,
              kind: dbKind,
              msisdn: e.msisdn,
              direction: e.direction,
              durationSec: e.durationSec,
              occurredAt: new Date(e.occurredAt),
              period: periodOf(new Date(e.occurredAt)),
            },
            update: {
              msisdn: e.msisdn,
              direction: e.direction,
              durationSec: e.durationSec,
              occurredAt: new Date(e.occurredAt),
              period: periodOf(new Date(e.occurredAt)),
            },
          }),
    );
    for (let i = 0; i < ops.length; i += 500) await prisma.$transaction(ops.slice(i, i + 500));
    imported += events.length;

    // Le curseur est inclusif : rejouer la dernière date est sans risque (upsert)
    const last = new Date(events[events.length - 1].eventDate);
    const stuck = last.getTime() <= since.getTime();
    since = last;
    if (events.length < CDR_PAGE || stuck) break;
  }

  await prisma.syncState.upsert({
    where: { key },
    create: { key, cursor: since.toISOString(), lastRunAt: new Date() },
    update: { cursor: since.toISOString(), lastRunAt: new Date() },
  });
  return imported;
}

async function billedSimsOf(period: Period) {
  const start = periodStart(period);
  const end = periodEnd(period);
  return (await prisma.sim.findMany()).filter((s) => isSimBilledInPeriod(s, start, end));
}

/** 3 + 4. Data du mois depuis Netwo, voix/SMS depuis les CDR importés → SimUsage. */
export async function refreshUsage(period: Period): Promise<void> {
  const sims = await billedSimsOf(period);
  if (sims.length === 0) return;

  const bytes = await getNetwo().getMonthlyDataBytes(
    period,
    sims.map((s) => s.netwoSubscriptionId),
  );

  const msisdns = sims.map((s) => s.msisdn).filter((m): m is string => !!m);
  const cdrs = await prisma.cdr.groupBy({
    by: ["msisdn", "kind"],
    where: { period, direction: "outgoing", msisdn: { in: msisdns } },
    _sum: { durationSec: true },
    _count: { _all: true },
  });
  const voiceSec = new Map<string, number>();
  const smsCount = new Map<string, number>();
  for (const c of cdrs) {
    if (c.kind === "VOICE") voiceSec.set(c.msisdn, c._sum.durationSec ?? 0);
    else smsCount.set(c.msisdn, c._count._all);
  }

  const now = new Date();
  await prisma.$transaction(
    sims.map((sim) => {
      const usage = {
        dataMb: (bytes.get(sim.netwoSubscriptionId) ?? 0) / BYTES_PER_MB,
        voiceMinutes: sim.msisdn ? (voiceSec.get(sim.msisdn) ?? 0) / 60 : 0,
        smsCount: sim.msisdn ? (smsCount.get(sim.msisdn) ?? 0) : 0,
        syncedAt: now,
      };
      return prisma.simUsage.upsert({
        where: { simId_period: { simId: sim.id, period } },
        create: { simId: sim.id, period, ...usage },
        update: usage,
      });
    }),
  );
}

let running: Promise<void> | null = null;

/**
 * Point d'entrée unique. Sans `force`, ne fait rien si la dernière synchro a moins
 * de 10 minutes (Netwo rafraîchit ses compteurs toutes les ~10 min).
 */
export async function syncNetwo({
  periods = [currentPeriod()],
  force = false,
}: { periods?: Period[]; force?: boolean } = {}): Promise<void> {
  if (running) return running;
  running = (async () => {
    const key = "netwo:sync";
    const state = await prisma.syncState.findUnique({ where: { key } });
    if (!force && state?.lastRunAt && Date.now() - state.lastRunAt.getTime() < MIN_INTERVAL_MS) return;

    await syncLines();
    await syncCdrs("voice");
    await syncCdrs("sms");
    for (const p of periods) await refreshUsage(p);

    await prisma.syncState.upsert({
      where: { key },
      create: { key, lastRunAt: new Date() },
      update: { lastRunAt: new Date() },
    });
  })().finally(() => {
    running = null;
  });
  return running;
}

export async function lastSyncAt(): Promise<Date | null> {
  return (await prisma.syncState.findUnique({ where: { key: "netwo:sync" } }))?.lastRunAt ?? null;
}
