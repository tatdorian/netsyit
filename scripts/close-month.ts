/**
 * Clôture mensuelle en ligne de commande :
 *   npm run billing:close            → mois précédent
 *   npm run billing:close -- 2026-10 → mois donné
 */
import { prisma } from "../src/lib/db";
import { currentPeriod, parsePeriod, previousPeriod } from "../src/lib/period";
import { closePeriod } from "../src/lib/services/invoicing";

async function main() {
  const period = process.argv[2] ?? previousPeriod(currentPeriod());
  parsePeriod(period);
  console.log(`Clôture de ${period}…`);
  const reports = await closePeriod(period);
  console.table(reports);
  if (reports.some((r) => r.status === "error")) process.exitCode = 1;
}

main().finally(() => prisma.$disconnect());
