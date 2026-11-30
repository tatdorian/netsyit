import { z } from "zod";
import { prisma } from "../db";
import { getNetwo } from "../netwo";
import { currentPeriod } from "../period";
import { addNewSimsToInvoice, trySyncInvoiceToTiime } from "./invoicing";

export const MAX_SIMS_PER_ORDER = 100;

export const orderSchema = z.object({
  quantity: z.coerce
    .number({ invalid_type_error: "Quantité invalide" })
    .int("Quantité invalide")
    .min(1, "Au moins 1 carte")
    .max(MAX_SIMS_PER_ORDER, `Maximum ${MAX_SIMS_PER_ORDER} cartes par commande`),
  shippingName: z.string().trim().min(2, "Destinataire requis").max(120),
  shippingAddress: z.string().trim().min(5, "Adresse requise").max(250),
  shippingZip: z.string().trim().regex(/^\d{5}$/, "Code postal à 5 chiffres"),
  shippingCity: z.string().trim().min(2, "Ville requise").max(120),
});

export type OrderInput = z.infer<typeof orderSchema>;

/**
 * Passe une commande : validée immédiatement, transmise à Netwo (qui crée les
 * lignes et envoie les cartes), puis ajoutée à la facture du mois dans Tiime.
 */
export async function placeOrder(clientId: string, userId: string, input: OrderInput) {
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
  const reference = `SYIT-${client.id.slice(-6)}-${Date.now()}`;

  let result;
  try {
    result = await getNetwo().orderSims({
      accountId: client.netwoAccountId,
      quantity: input.quantity,
      shipping: {
        name: input.shippingName,
        address: input.shippingAddress,
        zip: input.shippingZip,
        city: input.shippingCity,
      },
      reference,
    });
  } catch (e) {
    await prisma.order.create({
      data: {
        clientId,
        createdById: userId,
        ...input,
        status: "FAILED",
        errorMessage: e instanceof Error ? e.message : String(e),
      },
    });
    throw new Error("La commande n'a pas pu être transmise à Netwo. Réessayez ou contactez SYIT.");
  }

  const order = await prisma.order.create({
    data: {
      clientId,
      createdById: userId,
      ...input,
      status: "CONFIRMED",
      netwoOrderId: result.orderId,
      sims: {
        create: result.lines.map((line) => ({
          clientId,
          netwoLineId: line.lineId,
          iccid: line.iccid,
          msisdn: line.msisdn,
          status: line.status,
          activatedAt: line.status === "ACTIVE" ? new Date() : null,
        })),
      },
    },
  });

  const invoiceId = await addNewSimsToInvoice(clientId, result.lines.length, currentPeriod());
  await trySyncInvoiceToTiime(invoiceId);

  return order;
}

async function getOwnedSim(clientId: string, simId: string) {
  const sim = await prisma.sim.findFirst({ where: { id: simId, clientId } });
  if (!sim) throw new Error("Carte SIM introuvable");
  return sim;
}

export async function renameSim(clientId: string, simId: string, label: string) {
  await getOwnedSim(clientId, simId);
  const clean = label.trim().slice(0, 80);
  await prisma.sim.update({ where: { id: simId }, data: { label: clean || null } });
}

export async function suspendSim(clientId: string, simId: string) {
  const sim = await getOwnedSim(clientId, simId);
  if (sim.status !== "ACTIVE") throw new Error("Seule une carte active peut être suspendue");
  await getNetwo().suspendLine(sim.netwoLineId);
  await prisma.sim.update({ where: { id: simId }, data: { status: "SUSPENDED" } });
}

export async function reactivateSim(clientId: string, simId: string) {
  const sim = await getOwnedSim(clientId, simId);
  if (sim.status !== "SUSPENDED") throw new Error("Seule une carte suspendue peut être réactivée");
  await getNetwo().reactivateLine(sim.netwoLineId);
  await prisma.sim.update({ where: { id: simId }, data: { status: "ACTIVE" } });
}

export async function terminateSim(clientId: string, simId: string) {
  const sim = await getOwnedSim(clientId, simId);
  if (sim.status === "TERMINATED") throw new Error("Carte déjà résiliée");
  await getNetwo().terminateLine(sim.netwoLineId);
  await prisma.sim.update({
    where: { id: simId },
    data: { status: "TERMINATED", terminatedAt: new Date() },
  });
}
