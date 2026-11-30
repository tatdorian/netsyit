/**
 * Contrat entre le portail et Netwo — API Mobile v2-beta.
 * Doc : https://developer.netwo.io/v2.0-beta/docs/souscription-ligne-mobile
 */

/** Offre Netwo résolue à partir de son SKU (identifiant stable). */
export interface NetwoProductChoice {
  sku: string;
  name: string;
  /** À relire avant chaque commande : change à chaque nouvelle version de l'offre */
  productVersionId: string;
  variantId: string | null;
  quotaLabel: string | null;
  esim: boolean;
  /** Identifiant attendu pour une SIM physique */
  simIdentifierType: "iccid" | "nsce";
  payAsYouGo: boolean;
  voice: boolean;
  sms: boolean;
}

export type NetwoSimCard = { type: "esim" } | { type: "physical"; identifier: string };

export interface NetwoSubscribeInput {
  product: NetwoProductChoice;
  simCard: NetwoSimCard;
  customer: { name: string; companyNumber: string };
  /** Référence SYIT unique par ligne (traçabilité, 409 si réutilisée) */
  externalReference: string;
  /** Requis uniquement pour une offre facturée au consommé */
  mainAreaDataQuotaBytes?: number | null;
}

/** Statut de la souscription (commande) */
export type NetwoSubscriptionStatus =
  | "created"
  | "transmitted"
  | "confirmed"
  | "deploying"
  | "terminated"
  | "cancelled";

/** Statut du service (ligne) */
export type NetwoServiceStatus =
  | "initialized"
  | "active"
  | "cancellation_in_progress"
  | "cancelled"
  | "suspended";

export interface NetwoSubscriptionDetail {
  subscriptionId: string;
  msisdn: string | null;
  iccid: string | null;
  esimActivationCode: string | null;
  suspensionStatus: "enabled" | "suspended" | null;
  terminationDate: string | null;
  activatedAt: string | null;
}

export type NetwoCdrEvent =
  | {
      type: "published";
      eventDate: string;
      cdrId: string;
      msisdn: string;
      direction: "incoming" | "outgoing";
      durationSec: number;
      occurredAt: string;
    }
  | { type: "deleted"; eventDate: string; cdrId: string };

export interface NetwoClient {
  /** GET /mobile/products — retrouve l'offre par son SKU */
  findProduct(sku: string): Promise<NetwoProductChoice | null>;
  /** POST /mobile/subscriptions */
  subscribe(input: NetwoSubscribeInput): Promise<{ subscriptionId: string; status: NetwoSubscriptionStatus }>;
  /** GET /mobile/subscriptions/{id}/status */
  getSubscriptionStatus(subscriptionId: string): Promise<NetwoSubscriptionStatus>;
  /** GET /mobile/subscriptions/{id}?legacy=false */
  getSubscription(subscriptionId: string): Promise<NetwoSubscriptionDetail>;
  /** GET /mobile/services — statut des lignes qui ont déjà un service */
  getServiceStatuses(subscriptionIds: string[]): Promise<Map<string, NetwoServiceStatus>>;
  /** PUT /mobile/subscriptions/{id}/update-suspension-status */
  setSuspension(subscriptionId: string, status: "suspended" | "enabled"): Promise<void>;
  /** PATCH /mobile/subscriptions/{id} — date au format YYYY-MM-DD (1er du mois), null pour annuler */
  setTerminationDate(subscriptionId: string, date: string | null): Promise<void>;
  /** GET /mobile/subscriptions/consumption-history (mensuel) — octets consommés par souscription */
  getMonthlyDataBytes(
    period: string,
    subscriptionIds: string[],
  ): Promise<Map<string, number>>;
  /** GET /mobile/cdr/{voice|sms} — flux d'événements à partir d'une date (incluse) */
  getCdrEvents(kind: "voice" | "sms", since: Date, limit: number): Promise<NetwoCdrEvent[]>;
}

export class NetwoError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: string,
  ) {
    super(message);
    this.name = "NetwoError";
  }
}

/** Message lisible pour l'utilisateur à partir d'une erreur Netwo. */
export function describeNetwoError(e: unknown): string {
  if (!(e instanceof NetwoError)) return e instanceof Error ? e.message : String(e);
  switch (e.status) {
    case 409:
      return "SIM déjà engagée sur une autre ligne, ou référence déjà utilisée";
    case 422:
      return "Refusé par Netwo (SIM introuvable, SIRET inexistant ou offre obsolète)";
    case 400:
      return "Requête refusée par Netwo (donnée invalide ou opération hors horaires autorisés)";
    case 401:
    case 403:
      return "Accès Netwo refusé : vérifiez la clé d'API et le slug acteur";
    default:
      return "Netwo est indisponible pour le moment, réessayez plus tard";
  }
}
