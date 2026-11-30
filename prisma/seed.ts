/**
 * Données de démonstration (à n'utiliser qu'en développement, avec NETWO_MODE=mock et TIIME_MODE=mock).
 *   Admin  : admin@syit.fr  / admin-syit-2026
 *   Client : demo@client.fr / demo-client-2026
 */
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/db";
import { currentPeriod, periodStart, previousPeriod } from "../src/lib/period";
import { addNewSimsToInvoice, closePeriod, openPeriodInvoice, syncInvoiceToTiime } from "../src/lib/services/invoicing";

const LABELS = [
  "Camion 01", "Camion 02", "Camion 03", "Utilitaire 04", "Terminal dépôt",
  "Routeur agence Lyon", "Routeur agence Nantes", "Tablette chef d'équipe",
];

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
      netwoAccountId: "NETWO-DEMO-001",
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
  const twoMonthsAgo = new Date(periodStart(prev).getTime() - 10 * 86_400_000);

  // 8 cartes en service depuis avant le mois dernier
  for (let i = 0; i < LABELS.length; i++) {
    const ts = twoMonthsAgo.getTime() + i * 1000;
    await prisma.sim.create({
      data: {
        clientId: client.id,
        netwoLineId: `mock-${ts}-${String(100000 + i)}`,
        iccid: `89332000000000${String(10000 + i)}`,
        msisdn: `+3361234${String(5600 + i)}`,
        label: LABELS[i],
        status: i === 7 ? "SUSPENDED" : "ACTIVE",
        activatedAt: new Date(ts),
        createdAt: new Date(ts),
      },
    });
  }

  // Facture du mois dernier, clôturée (surplus + validation Tiime simulée)
  const prevInvoice = await openPeriodInvoice(client.id, prev);
  await syncInvoiceToTiime(prevInvoice.id);
  await closePeriod(prev);

  // 3 cartes commandées ce mois-ci
  const now = Date.now();
  for (let i = 0; i < 3; i++) {
    const ts = now - 5 * 86_400_000 + i * 1000;
    await prisma.sim.create({
      data: {
        clientId: client.id,
        netwoLineId: `mock-${ts}-${String(200000 + i)}`,
        iccid: `89332000000000${String(20000 + i)}`,
        msisdn: `+3361234${String(5700 + i)}`,
        label: `Nouveau véhicule ${i + 1}`,
        status: "ACTIVE",
        activatedAt: new Date(ts),
        createdAt: new Date(Math.max(ts, periodStart(current).getTime())),
      },
    });
  }
  const invoiceId = await addNewSimsToInvoice(client.id, 3, current);
  await syncInvoiceToTiime(invoiceId);

  console.log("Données de démo créées.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
