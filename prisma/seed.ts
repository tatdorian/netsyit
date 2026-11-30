/**
 * Données de démonstration — uniquement avec NETWO_MODE=mock et TIIME_MODE=mock.
 *   Admin  : admin@syit.fr  / admin-syit-2026
 *   Client : demo@client.fr / demo-client-2026
 */
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/db";
import { getNetwo } from "../src/lib/netwo";
import { seedMockSubscription } from "../src/lib/netwo/mock";
import { currentPeriod, periodStart, previousPeriod } from "../src/lib/period";
import { addNewSimsToInvoice, closePeriod, openPeriodInvoice, syncInvoiceToTiime } from "../src/lib/services/invoicing";
import { syncNetwo } from "../src/lib/services/usage";

const LABELS = [
  "Camion 01", "Camion 02", "Camion 03", "Utilitaire 04", "Terminal dépôt",
  "Routeur agence Lyon", "Routeur agence Nantes", "Tablette chef d'équipe",
];

async function createSim(clientId: string, label: string, createdAt: Date, esim: boolean, n: number) {
  const id = `mock-${createdAt.getTime()}-${String(10_000_000 + n)}`;
  seedMockSubscription(id, createdAt, esim);
  return prisma.sim.create({
    data: { clientId, netwoSubscriptionId: id, type: esim ? "ESIM" : "PHYSICAL", label, createdAt, status: "PENDING" },
  });
}

async function main() {
  if (process.env.NETWO_MODE === "http" || process.env.TIIME_MODE === "http") {
    throw new Error("Le seed ne doit pas tourner contre les vraies API Netwo/Tiime");
  }

  await prisma.user.upsert({
    where: { email: "admin@syit.fr" },
    update: {},
    create: {
      email: "admin@syit.fr",
      name: "Admin SYIT",
      role: "ADMIN",
      passwordHash: await bcrypt.hash("admin-syit-2026", 12),
    },
  });

  if (await prisma.client.findFirst({ where: { name: "Transports Démo" } })) {
    console.log("Données de démo déjà présentes.");
    return;
  }

  const client = await prisma.client.create({
    data: {
      name: "Transports Démo",
      tiimeClientId: "TIIME-DEMO-001",
      siret: "12345678900012",
      users: {
        create: {
          email: "demo@client.fr",
          name: "Camille Martin",
          role: "CLIENT",
          passwordHash: await bcrypt.hash("demo-client-2026", 12),
        },
      },
    },
  });

  const current = currentPeriod();
  const prev = previousPeriod(current);
  const old = new Date(periodStart(prev).getTime() - 10 * 86_400_000);

  // 8 lignes en service depuis avant le mois dernier
  const oldSims = [];
  for (let i = 0; i < LABELS.length; i++) {
    oldSims.push(await createSim(client.id, LABELS[i], new Date(old.getTime() + i * 1000), i >= 5, i));
  }
  await getNetwo().setSuspension(oldSims[7].netwoSubscriptionId, "suspended");
  await syncNetwo({ periods: [prev, current], force: true });

  // Mois dernier : facture ouverte puis clôturée (surplus + validation Tiime simulée)
  const prevInvoice = await openPeriodInvoice(client.id, prev);
  await syncInvoiceToTiime(prevInvoice.id);
  await closePeriod(prev);

  // 3 lignes commandées ce mois-ci
  const recent = new Date(Math.max(Date.now() - 5 * 86_400_000, periodStart(current).getTime()));
  for (let i = 0; i < 3; i++) {
    await createSim(client.id, `Nouveau véhicule ${i + 1}`, new Date(recent.getTime() + i * 1000), i === 2, 100 + i);
  }
  const invoiceId = await addNewSimsToInvoice(client.id, 3, current);
  await syncInvoiceToTiime(invoiceId);
  // Lignes antidatées pour la démo : on réimporte les CDR depuis le début
  await prisma.syncState.deleteMany({ where: { key: { startsWith: "cdr:" } } });
  await syncNetwo({ periods: [current], force: true });

  console.log("Données de démo créées.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
