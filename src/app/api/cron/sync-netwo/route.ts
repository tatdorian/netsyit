import { NextResponse, type NextRequest } from "next/server";
import { isCronAuthorized } from "@/lib/cron";
import { syncNetwo } from "@/lib/services/usage";

export const dynamic = "force-dynamic";

/**
 * POST /api/cron/sync-netwo  (Authorization: Bearer $CRON_SECRET)
 * Statuts des lignes, CDR voix/SMS et consommation data du mois. À planifier toutes les 15 à 30 min
 * pour que les données soient à jour même sans visite sur le portail.
 */
export async function POST(req: NextRequest) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    await syncNetwo({ force: true });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[cron] synchronisation Netwo échouée", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
