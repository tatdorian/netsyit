import type { TiimeClient, TiimeInvoiceLine } from "./types";

/** Tiime simulé : journalise les appels au lieu de créer de vraies factures. */
export class MockTiimeClient implements TiimeClient {
  async createDraftInvoice(input: { tiimeClientId: string; title: string }): Promise<{ id: string }> {
    const id = `mock-inv-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    console.info(`[tiime:mock] brouillon ${id} pour le client ${input.tiimeClientId} : ${input.title}`);
    return { id };
  }

  async addInvoiceLine(invoiceId: string, line: TiimeInvoiceLine): Promise<void> {
    console.info(
      `[tiime:mock] ${invoiceId} + ${line.quantity} × ${line.unitPriceHtCents / 100} € HT — ${line.description}`,
    );
  }

  async finalizeInvoice(invoiceId: string): Promise<void> {
    console.info(`[tiime:mock] ${invoiceId} validée`);
  }
}
