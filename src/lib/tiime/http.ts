import type { TiimeClient, TiimeInvoiceLine } from "./types";
import { TiimeError } from "./types";

/**
 * Client HTTP de l'API Tiime.
 *
 * ⚠️ Les chemins et formats ci-dessous sont des HYPOTHÈSES à aligner sur la
 * documentation / l'accès API fourni par Tiime. Le reste de l'application ne
 * dépend que de l'interface TiimeClient.
 */
export class HttpTiimeClient implements TiimeClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly companyId: string,
  ) {
    if (!apiKey || !companyId) {
      throw new Error("TIIME_API_KEY / TIIME_COMPANY_ID manquants (ou passez TIIME_MODE=mock)");
    }
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = new URL(`/v1/companies/${encodeURIComponent(this.companyId)}${path}`, this.baseUrl);
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new TiimeError(`Tiime ${method} ${path} → ${res.status} ${text.slice(0, 300)}`, res.status);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async createDraftInvoice(input: { tiimeClientId: string; title: string; date: Date }) {
    // TODO(tiime-doc)
    const res = await this.request<{ id: string | number }>("POST", "/invoices", {
      client: { id: input.tiimeClientId },
      title: input.title,
      emission_date: input.date.toISOString().slice(0, 10),
      status: "draft",
    });
    return { id: String(res.id) };
  }

  async addInvoiceLine(invoiceId: string, line: TiimeInvoiceLine): Promise<void> {
    // TODO(tiime-doc)
    await this.request("POST", `/invoices/${encodeURIComponent(invoiceId)}/lines`, {
      description: line.description,
      quantity: line.quantity,
      unit_amount: line.unitPriceHtCents / 100,
      vat_rate: line.vatRate,
    });
  }

  async finalizeInvoice(invoiceId: string): Promise<void> {
    // TODO(tiime-doc)
    await this.request("POST", `/invoices/${encodeURIComponent(invoiceId)}/validate`);
  }
}
