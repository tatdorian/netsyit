import { HttpNetwoClient } from "./http";
import { MockNetwoClient } from "./mock";
import type { NetwoClient } from "./types";

export * from "./types";

let instance: NetwoClient | null = null;

export function getNetwo(): NetwoClient {
  if (!instance) {
    instance =
      process.env.NETWO_MODE === "http"
        ? new HttpNetwoClient(process.env.NETWO_API_URL ?? "", process.env.NETWO_API_KEY ?? "")
        : new MockNetwoClient();
  }
  return instance;
}
