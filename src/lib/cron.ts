import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

/** Vérifie l'en-tête `Authorization: Bearer $CRON_SECRET` en temps constant. */
export function isCronAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret === "change-me") return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  return expected.length === given.length && timingSafeEqual(expected, given);
}
