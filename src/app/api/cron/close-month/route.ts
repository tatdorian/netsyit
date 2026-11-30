import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/cron";
import { currentPeriod, parsePeriod, previousPeriod } from "@/lib/period";
import { closePeriod } from "@/lib/services/invoicing";

export const dynamic = "force-dynamic";

/**
 * POST /api/cron/close-month[?period=YYYY-MM]
 * Authorization: Bearer $CRON_SECRET
 * Par défaut, clôture le mois précédent. À planifier le 1er de chaque mois.
 */
export async function POST(req: NextRequest) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const period = req.nextUrl.searchParams.get("period") ?? previousPeriod(currentPeriod());
  try {
    parsePeriod(period);
  } catch {
    return NextResponse.json({ error: "période invalide" }, { status: 400 });
  }
  const reports = await closePeriod(period);
  const failed = reports.some((r) => r.status === "error");
  return NextResponse.json({ period, reports }, { status: failed ? 207 : 200 });
}
