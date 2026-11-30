import { HttpTiimeClient } from "./http";
import { MockTiimeClient } from "./mock";
import type { TiimeClient } from "./types";

export * from "./types";

let instance: TiimeClient | null = null;

export function getTiime(): TiimeClient {
  if (!instance) {
    instance =
      process.env.TIIME_MODE === "http"
        ? new HttpTiimeClient(
            process.env.TIIME_API_URL ?? "",
            process.env.TIIME_API_KEY ?? "",
            process.env.TIIME_COMPANY_ID ?? "",
          )
        : new MockTiimeClient();
  }
  return instance;
}
