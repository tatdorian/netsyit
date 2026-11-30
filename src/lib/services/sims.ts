import { z } from "zod";
import { prisma } from "../db";
import {
  describeNetwoError,
  getNetwo,
  getNetwoDataQuotaBytes,
  getNetwoProductSku,
  type NetwoSimCard,
} from "../netwo";
import { currentPeriod, nextPeriod, periodStart } from "../period";
import { addNewSimsToInvoice, trySyncInvoiceToTiime } from "./invoicing";

export const MAX_SIMS_PER_ORDER = 100;

export const orderSchema = z
  .object({
    simType: z.enum(["ESIM", "PHYSICAL"]),
    quantity: z.coerce.number().int().min(1, "Au moins 1 carte").max(MAX_SIMS_PER_ORDER).optional(),
    identifiers: z.string().optional(),
  })
  .transform((v, ctx) => {
    if (v.simType === "ESIM") {
      if (!v.quantity) ctx.addIssue({ code: "custom", path: ["quantity"], message: "Quantité requise" });
      return { simType: v.simType, identifiers: [] as string[], quantity: v.quantity ?? 0 };
    }
    const identifiers = (v.identifiers ?? "")
      .split(/[\s,;]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (identifiers.length === 0) {
      ctx.addIssue({ code: "custom", path: ["identifiers"], message: "Saisissez au moins un numéro de SIM" });
    }
    if (identifiers.length > MAX_SIMS_PER_ORDER) {
      ctx.addIssue({ code: "custom", path: ["identifiers"], message: `Maximum ${MAX_SIMS_PER_ORDER} cartes par commande` });
    }
    const bad = identifiers.filter((x) => !/^\d{13,20}$/.test(x));
    if (bad.length) {
      ctx.addIssue({ code: "custom", path: ["identifiers"], message: `Numéro(s) invalide(s) : ${bad.slice(0, 3).join(", ")}` });
    }
    if (new Set(identifiers).size !== identifiers.length) {
      ctx.addIssue({ code: "custom", path: ["identifiers"], message: "Un même numéro de SIM est saisi deux fois" });
    }
    return { simType: v.simType, identifiers, quantity: identifiers.length };
  });

export type OrderInput = z.infer<typeof orderSchema>;

export interface OrderResult {
  orderId: string;
  created: number;
  errors: string[];
}

/**
 * Passe une commande : une souscription Netwo par carte (API v2), validée immédiatement.
 * Les cartes acceptées sont ajoutées à la facture du mois ; les refus sont remontés au client.
 */
export async function placeOrder(clientId: string, userId: string, input: OrderInput): Promise<OrderResult> {
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
  if (!client.siret || !/^\d{14}$/.test(client.siret)) {
    throw new Error("Votre SIRET n'est pas renseigné : contactez SYIT pour finaliser votre compte.");
  }

  const netwo = getNetwo();
  // Les identifiants d'offre changent à chaque version : on les relit à chaque commande via le SKU
  const product = await netwo.findProduct(getNetwoProductSku()).catch((e) => {
    console.error("[netwo] lecture du catalogue impossible", e);
    throw new Error(describeNetwoError(e));
  });
  if (!product) throw new Error("L'offre mobile SYIT est introuvable chez Netwo. Contactez SYIT.");
  if (input.simType === "ESIM" && !product.esim) throw new Error("L'eSIM n'est pas disponible sur cette offre.");
  const quota = getNetwoDataQuotaBytes();
  if (product.payAsYouGo && !quota) {
    throw new Error("Configuration incomplète : plafond data requis pour cette offre. Contactez SYIT.");
  }

  const order = await prisma.order.create({
    data: { clientId, createdById: userId, simType: input.simType, quantity: input.quantity },
  });

  const cards: NetwoSimCard[] =
    input.simType === "ESIM"
      ? Array.from({ length: input.quantity }, () => ({ type: "esim" as const }))
      : input.identifiers.map((identifier) => ({ type: "physical" as const, identifier }));

  const errors: string[] = [];
  let created = 0;
  for (const [i, card] of cards.entries()) {
    const label = card.type === "esim" ? `eSIM n°${i + 1}` : `SIM ${card.identifier}`;
    try {
      const res = await netwo.subscribe({
        product,
        simCard: card,
        customer: { name: client.name, companyNumber: client.siret },
        externalReference: `SYIT-${order.id}-${i + 1}`,
        mainAreaDataQuotaBytes: quota,
      });
      await prisma.sim.create({
        data: {
          clientId,
          orderId: order.id,
          netwoSubscriptionId: res.subscriptionId,
          type: input.simType,
          iccid: card.type === "physical" && product.simIdentifierType === "iccid" ? card.identifier : null,
          status: "PENDING",
        },
      });
      created++;
    } catch (e) {
      console.error(`[netwo] souscription refusée (${label})`, e);
      errors.push(`${label} : ${describeNetwoError(e)}`);
    }
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: created === 0 ? "FAILED" : errors.length ? "PARTIAL" : "CONFIRMED",
      errorMessage: errors.length ? errors.join("\n") : null,
    },
  });

  if (created > 0) {
    const invoiceId = await addNewSimsToInvoice(clientId, created, currentPeriod());
    await trySyncInvoiceToTiime(invoiceId);
  }
  return { orderId: order.id, created, errors };
}

async function getOwnedSim(clientId: string, simId: string) {
  const sim = await prisma.sim.findFirst({ where: { id: simId, clientId } });
  if (!sim) throw new Error("Carte SIM introuvable");
  return sim;
}

async function callNetwo(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    console.error("[netwo]", e);
    throw new Error(describeNetwoError(e));
  }
}

export async function renameSim(clientId: string, simId: string, label: string) {
  await getOwnedSim(clientId, simId);
  const clean = label.trim().slice(0, 80);
  await prisma.sim.update({ where: { id: simId }, data: { label: clean || null } });
}

export async function suspendSim(clientId: string, simId: string) {
  const sim = await getOwnedSim(clientId, simId);
  if (sim.status !== "ACTIVE") throw new Error("Seule une carte active peut être suspendue");
  await callNetwo(() => getNetwo().setSuspension(sim.netwoSubscriptionId, "suspended"));
  await prisma.sim.update({ where: { id: simId }, data: { status: "SUSPENDED" } });
}

export async function reactivateSim(clientId: string, simId: string) {
  const sim = await getOwnedSim(clientId, simId);
  if (sim.status !== "SUSPENDED") throw new Error("Seule une carte suspendue peut être réactivée");
  await callNetwo(() => getNetwo().setSuspension(sim.netwoSubscriptionId, "enabled"));
  await prisma.sim.update({ where: { id: simId }, data: { status: "ACTIVE" } });
}

/** Chez Netwo, la résiliation prend effet le 1er du mois suivant. */
export function nextTerminationDate(): { iso: string; date: Date } {
  const p = nextPeriod(currentPeriod());
  return { iso: `${p}-01`, date: periodStart(p) };
}

export async function terminateSim(clientId: string, simId: string) {
  const sim = await getOwnedSim(clientId, simId);
  if (sim.status !== "ACTIVE" && sim.status !== "SUSPENDED") {
    throw new Error("Seule une carte active ou suspendue peut être résiliée");
  }
  const { iso, date } = nextTerminationDate();
  await callNetwo(() => getNetwo().setTerminationDate(sim.netwoSubscriptionId, iso));
  await prisma.sim.update({
    where: { id: simId },
    data: { status: "TERMINATION_SCHEDULED", terminatedAt: date },
  });
}

export async function cancelTermination(clientId: string, simId: string) {
  const sim = await getOwnedSim(clientId, simId);
  if (sim.status !== "TERMINATION_SCHEDULED") throw new Error("Aucune résiliation programmée sur cette carte");
  await callNetwo(() => getNetwo().setTerminationDate(sim.netwoSubscriptionId, null));
  await prisma.sim.update({ where: { id: simId }, data: { status: "ACTIVE", terminatedAt: null } });
}
