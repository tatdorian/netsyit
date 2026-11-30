export interface TiimeInvoiceLine {
  description: string;
  quantity: number;
  unitPriceHtCents: number;
  vatRate: number;
}

/**
 * Ce dont le portail a besoin côté Tiime. Les clients existent déjà dans Tiime :
 * on ne fait que créer / compléter / valider leurs factures.
 */
export interface TiimeClient {
  createDraftInvoice(input: { tiimeClientId: string; title: string; date: Date }): Promise<{ id: string }>;
  addInvoiceLine(invoiceId: string, line: TiimeInvoiceLine): Promise<void>;
  finalizeInvoice(invoiceId: string): Promise<void>;
}

export class TiimeError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "TiimeError";
  }
}
