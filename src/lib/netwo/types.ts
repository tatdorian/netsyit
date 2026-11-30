export type NetwoLineStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "TERMINATED";

export interface NetwoShipping {
  name: string;
  address: string;
  zip: string;
  city: string;
}

export interface NetwoLine {
  lineId: string;
  iccid: string | null;
  msisdn: string | null;
  status: NetwoLineStatus;
}

export interface NetwoUsage {
  dataMb: number;
  voiceMinutes: number;
  smsCount: number;
}

export interface NetwoOrderResult {
  orderId: string;
  lines: NetwoLine[];
}

/**
 * Tout ce dont le portail a besoin côté Netwo. Netwo se charge de la création
 * des lignes, de l'activation et de l'envoi des cartes SIM physiques au client.
 */
export interface NetwoClient {
  orderSims(input: {
    accountId: string | null;
    quantity: number;
    shipping: NetwoShipping;
    reference: string;
  }): Promise<NetwoOrderResult>;
  getLine(lineId: string): Promise<NetwoLine>;
  /** Consommation d'une ligne sur un mois ("YYYY-MM") */
  getUsage(lineId: string, period: string): Promise<NetwoUsage>;
  suspendLine(lineId: string): Promise<void>;
  reactivateLine(lineId: string): Promise<void>;
  terminateLine(lineId: string): Promise<void>;
}

export class NetwoError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = "NetwoError";
  }
}
