import { HttpNetwoClient } from "./http";
import { MockNetwoClient } from "./mock";
import type { NetwoClient } from "./types";

export * from "./types";

let instance: NetwoClient | null = null;

export function isNetwoMock(): boolean {
  return process.env.NETWO_MODE !== "http";
}

export function getNetwo(): NetwoClient {
  if (!instance) {
    instance = isNetwoMock()
      ? new MockNetwoClient()
      : new HttpNetwoClient({
          baseUrl: process.env.NETWO_API_URL || "https://api.netwo.io",
          apiKey: process.env.NETWO_API_KEY ?? "",
          actorSlug: process.env.NETWO_ACTOR_SLUG ?? "",
          realm: process.env.NETWO_REALM || undefined,
        });
  }
  return instance;
}

/** Offre Netwo vendue par SYIT, identifiée par son SKU (stable). */
export function getNetwoProductSku(): string {
  return process.env.NETWO_PRODUCT_SKU || "SYIT_MOCK_SKU";
}

/** Plafond data par ligne, requis par Netwo uniquement pour les offres au consommé. */
export function getNetwoDataQuotaBytes(): number | null {
  const raw = process.env.NETWO_MAIN_AREA_DATA_QUOTA_BYTES;
  return raw ? Number(raw) : null;
}
