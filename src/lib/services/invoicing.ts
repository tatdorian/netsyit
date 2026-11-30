import { Prisma } from "@prisma/client";
import { computePool, isSimBilledInPeriod } from "../billing";
import { getPricingConfig, getVatRate } from "../config";
import { prisma } from "../db";
import { nextPeriod, periodLabel, periodOf, periodStart, periodEnd, type Period } from "../period";
import { getTiime } from "../tiime";
import { syncNetwo } from "./usage";

/**
 * Cycle de facturation :
 *  1. Chaque mois a une facture BROUILLON par client (dans la base et dans Tiime).
 *  2. À l'ouverture du mois, on y met l'abonnement des cartes déjà en service.
 *  3. Chaque nouvelle commande ajoute une ligne « N carte(s) SIM » au brouillon.
 *  4. À la clôture du mois, on ajoute le surplus data mutualisé et on valide la facture.
 */

function subscriptionDescription(period: Period, carriedOver: boolean): string {
  return carriedOver
    ? `Abonnement cartes SIM – ${periodLabel(period)}`
    : `Nouvelle(s) carte(s) SIM – abonnement ${periodLabel(period)}`;
}

async function billedSimCount(clientId: string, period: Period, onlyBeforeStart: boolean) {
  const start = periodStart(period);
  const end = periodEnd(period);
  const sims = await prisma.sim.findMany({
    where: { clientId },
    select: { createdAt: true, terminatedAt: true, status: true },
  });
  return sims.filter(
    (s) => isSimBilledInPeriod(s, start, end) && (!onlyBeforeStart || s.createdAt < start),
  ).length;
}

/**
 * Renvoie la facture du mois, en la créant si besoin avec l'abonnement des cartes
 * déjà en service au début du mois.
 */
export async function openPeriodInvoice(clientId: string, period: Period) {
  const existing = await prisma.invoice.findUnique({ where: { clientId_period: { clientId, period } } });
  if (existing) return existing;

  const pricing = getPricingConfig();
  const carriedOver = await billedSimCount(clientId, period, true);

  try {
    return await prisma.invoice.create({
      data: {
        clientId,
        period,
        totalHtCents: carriedOver * pricing.simMonthlyPriceCents,
        lines:
          carriedOver > 0
            ? {
                create: {
                  description: subscriptionDescription(period, true),
                  quantity: carriedOver,
                  unitPriceCents: pricing.simMonthlyPriceCents,
                  totalCents: carriedOver * pricing.simMonthlyPriceCents,
                },
              }
            : undefined,
      },
    });
  } catch (e) {
    // Création concurrente : on relit celle qui a gagné
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return prisma.invoice.findUniqueOrThrow({ where: { clientId_period: { clientId, period } } });
    }
    throw e;
  }
}

/** Ajoute l'abonnement de nouvelles cartes à la facture du mois en cours. */
export async function addNewSimsToInvoice(clientId: string, quantity: number, period: Period) {
  const pricing = getPricingConfig();
  const invoice = await openPeriodInvoice(clientId, period);
  if (invoice.status !== "DRAFT") {
    throw new Error(`La facture ${period} est déjà clôturée`);
  }
  const total = quantity * pricing.simMonthlyPriceCents;
  await prisma.$transaction([
    prisma.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        description: subscriptionDescription(period, false),
        quantity,
        unitPriceCents: pricing.simMonthlyPriceCents,
        totalCents: total,
      },
    }),
    prisma.invoice.update({
      where: { id: invoice.id },
      data: { totalHtCents: { increment: total } },
    }),
  ]);
  return invoice.id;
}

/**
 * Pousse vers Tiime tout ce qui n'y est pas encore (brouillon + lignes).
 * Idempotent : peut être rappelée après une erreur réseau.
 */
export async function syncInvoiceToTiime(invoiceId: string): Promise<void> {
  const tiime = getTiime();
  const vatRate = getVatRate();
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { client: true, lines: { where: { syncedToTiime: false }, orderBy: { createdAt: "asc" } } },
  });

  let tiimeInvoiceId = invoice.tiimeInvoiceId;
  if (!tiimeInvoiceId) {
    const created = await tiime.createDraftInvoice({
      tiimeClientId: invoice.client.tiimeClientId,
      title: `Cartes SIM – ${periodLabel(invoice.period)}`,
      date: new Date(),
    });
    tiimeInvoiceId = created.id;
    await prisma.invoice.update({ where: { id: invoice.id }, data: { tiimeInvoiceId } });
  }

  for (const line of invoice.lines) {
    await tiime.addInvoiceLine(tiimeInvoiceId, {
      description: line.description,
      quantity: line.quantity,
      unitPriceHtCents: line.unitPriceCents,
      vatRate,
    });
    await prisma.invoiceLine.update({ where: { id: line.id }, data: { syncedToTiime: true } });
  }
}

/** Version « au mieux » : une panne Tiime ne doit pas bloquer une commande déjà passée chez Netwo. */
export async function trySyncInvoiceToTiime(invoiceId: string): Promise<boolean> {
  try {
    await syncInvoiceToTiime(invoiceId);
    return true;
  } catch (e) {
    console.error(`[tiime] synchronisation de la facture ${invoiceId} échouée, sera retentée`, e);
    return false;
  }
}

export interface CloseReport {
  clientId: string;
  clientName: string;
  status: "finalized" | "skipped" | "error";
  billedSims?: number;
  usedGb?: number;
  overageCents?: number;
  totalHtCents?: number;
  error?: string;
}

/** Clôture un mois : surplus data, validation dans Tiime, ouverture du mois suivant. */
export async function closePeriod(period: Period): Promise<CloseReport[]> {
  const pricing = getPricingConfig();
  // Consommation définitive du mois depuis Netwo (une seule fois pour tout le parc)
  await syncNetwo({ periods: [period], force: true });
  const clients = await prisma.client.findMany({ orderBy: { name: "asc" } });
  const reports: CloseReport[] = [];

  for (const client of clients) {
    try {
      const billed = await billedSimCount(client.id, period, false);
      const existing = await prisma.invoice.findUnique({
        where: { clientId_period: { clientId: client.id, period } },
      });
      if (billed === 0 && !existing) {
        reports.push({ clientId: client.id, clientName: client.name, status: "skipped" });
        continue;
      }
      if (existing?.status === "FINALIZED") {
        reports.push({ clientId: client.id, clientName: client.name, status: "skipped" });
        continue;
      }

      const invoice = existing ?? (await openPeriodInvoice(client.id, period));
      const start = periodStart(period);
      const end = periodEnd(period);
      const sims = (
        await prisma.sim.findMany({ where: { clientId: client.id }, include: { usages: { where: { period } } } })
      ).filter((s) => isSimBilledInPeriod(s, start, end));
      const totalMb = sims.reduce((sum, s) => sum + (s.usages[0]?.dataMb ?? 0), 0);
      const pool = computePool(billed, totalMb, pricing);

      if (pool.overageCents > 0) {
        await prisma.$transaction([
          prisma.invoiceLine.create({
            data: {
              invoiceId: invoice.id,
              description:
                `Surplus data mutualisée – ${periodLabel(period)} ` +
                `(${pool.usedGb.toFixed(2)} Go consommés, ${pool.includedGb} Go inclus)`,
              quantity: pool.billableOverageGb,
              unitPriceCents: pricing.overagePricePerGbCents,
              totalCents: pool.overageCents,
            },
          }),
          prisma.invoice.update({
            where: { id: invoice.id },
            data: { totalHtCents: { increment: pool.overageCents } },
          }),
        ]);
      }

      await syncInvoiceToTiime(invoice.id);
      const synced = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
      await getTiime().finalizeInvoice(synced.tiimeInvoiceId!);
      const finalized = await prisma.invoice.update({
        where: { id: invoice.id },
        data: { status: "FINALIZED", finalizedAt: new Date() },
      });

      const next = await openPeriodInvoice(client.id, nextPeriod(period));
      await trySyncInvoiceToTiime(next.id);

      reports.push({
        clientId: client.id,
        clientName: client.name,
        status: "finalized",
        billedSims: billed,
        usedGb: pool.usedGb,
        overageCents: pool.overageCents,
        totalHtCents: finalized.totalHtCents,
      });
    } catch (e) {
      reports.push({
        clientId: client.id,
        clientName: client.name,
        status: "error",
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return reports;
}

/**
 * Une commande annulée par Netwo avant activation ne doit pas être facturée :
 * on ajoute un avoir sur la facture du mois de commande si elle est encore ouverte.
 */
export async function creditCancelledSim(simId: string): Promise<void> {
  const pricing = getPricingConfig();
  const sim = await prisma.sim.findUniqueOrThrow({ where: { id: simId } });
  const period = periodOf(sim.createdAt);
  const invoice = await prisma.invoice.findUnique({
    where: { clientId_period: { clientId: sim.clientId, period } },
  });
  if (!invoice || invoice.status !== "DRAFT") {
    console.warn(`[facturation] SIM ${simId} annulée mais facture ${period} déjà émise : avoir à faire manuellement`);
    return;
  }
  await prisma.$transaction([
    prisma.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        description: `Annulation carte SIM non activée${sim.label ? ` (${sim.label})` : ""}`,
        quantity: 1,
        unitPriceCents: -pricing.simMonthlyPriceCents,
        totalCents: -pricing.simMonthlyPriceCents,
      },
    }),
    prisma.invoice.update({
      where: { id: invoice.id },
      data: { totalHtCents: { decrement: pricing.simMonthlyPriceCents } },
    }),
  ]);
  await trySyncInvoiceToTiime(invoice.id);
}
