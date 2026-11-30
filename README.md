# NetSYIT — portail cartes SIM

Portail client SYIT. Il permet à chaque client de :

- **voir ses cartes SIM** et la consommation de chacune (data, appels émis, SMS envoyés) ;
- **commander de nouvelles lignes**, validées immédiatement et activées par Netwo en quelques minutes :
  - en **eSIM** : le QR code d'installation s'affiche sur la fiche de la carte ;
  - sur **SIM physique** : le client saisit l'ICCID (ou le NSCE) des cartes qu'il a en main ;
- **suivre sa facturation**. La facture du mois est créée dans Tiime et s'enrichit à chaque nouvelle carte ;
- **gérer ses cartes** : renommer, suspendre, réactiver, résilier (effet au 1er du mois suivant) ou annuler une résiliation.

SYIT dispose d'un **espace administration** pour créer les comptes clients (rattachés à leur identifiant Tiime) et clôturer le mois.

## Tarification

| Élément | Règle |
| --- | --- |
| Abonnement | 10 € HT par carte et par mois, sans prorata ni frais de mise en service |
| Data incluse | 1 Go par carte, **mutualisé** entre toutes les cartes du client |
| Surplus | 3 € HT par Go au-delà du total inclus (chaque Go entamé est dû) |

Exemple : avec 10 cartes, le client a 10 Go en commun. Une carte à 10 Go et neuf à 0 Go ne donnent aucun surplus. Avec 13 Go consommés au total, il paie 100 € + 3 × 3 € = 109 € HT.

Tous ces montants se règlent dans `.env` (`SIM_MONTHLY_PRICE_EUR`, `SIM_INCLUDED_DATA_GB`, `OVERAGE_PRICE_PER_GB_EUR`, `OVERAGE_ROUNDING`). Les règles de calcul se trouvent dans `src/lib/billing.ts` et sont testées dans `tests/billing.test.ts`.

## Cycle de facturation

1. **Ouverture du mois** : une facture brouillon est créée dans Tiime avec l'abonnement des cartes déjà en service.
2. **Nouvelle commande** : une ligne « N carte(s) SIM × 10 € » est ajoutée au brouillon du mois.
3. **Clôture**, le 1er du mois suivant :
   - la consommation définitive est récupérée chez Netwo ;
   - le surplus data mutualisé est ajouté ;
   - la facture est validée dans Tiime ;
   - le brouillon du nouveau mois est ouvert.

Chez Netwo, une résiliation prend effet le 1er du mois suivant : le mois en cours reste dû, puis la carte n'est plus facturée. Une carte suspendue reste facturée. Si Netwo annule une commande avant activation, un avoir est ajouté automatiquement à la facture du mois, tant qu'elle n'est pas émise.

Si Tiime ne répond pas au moment d'une commande, la commande n'est pas bloquée. Les lignes en attente sont renvoyées à la prochaine synchronisation, au plus tard à la clôture.

La clôture se lance de trois façons :
- le bouton « Clôturer » dans l'administration ;
- `npm run billing:close` (mois précédent) ou `npm run billing:close -- 2026-10` ;
- `POST /api/cron/close-month` avec l'en-tête `Authorization: Bearer $CRON_SECRET`, à planifier le 1er de chaque mois.

## Démarrage

Prérequis : Node 20 ou plus récent, PostgreSQL.

```bash
npm install
```

```bash
cp .env.example .env
```

Dans `.env`, renseignez `DATABASE_URL` et `SESSION_SECRET`, puis :

```bash
npx prisma migrate dev
```

```bash
npm run db:seed
```

```bash
npm run dev
```

Comptes de démonstration créés par le seed (développement uniquement) :

| Rôle | Email | Mot de passe |
| --- | --- | --- |
| Admin SYIT | admin@syit.fr | admin-syit-2026 |
| Client | demo@client.fr | demo-client-2026 |

Autres commandes : `npm test` (tests unitaires), `npm run typecheck`, `npm run build`.

## Netwo : API Mobile v2-beta

L'intégration suit la documentation Netwo (https://developer.netwo.io/v2.0-beta/docs/souscription-ligne-mobile). Le code se trouve dans `src/lib/netwo/http.ts`.

| Besoin | Route Netwo |
| --- | --- |
| Offre à commander | `GET /mobile/products`, offre retrouvée par son **SKU** (`NETWO_PRODUCT_SKU`) et relue avant chaque commande, comme Netwo l'exige depuis le 31/10/2026 |
| Commande d'une ligne | `POST /mobile/subscriptions` (une souscription par carte, `sim_card` vaut `"esim"` ou `{regular: {iccid\|nsce}}`, client final = raison sociale + SIRET) |
| Statut des lignes | `GET /mobile/services` (+ `GET /mobile/subscriptions/{id}/status` avant activation) |
| Numéro, ICCID, QR eSIM | `GET /mobile/subscriptions/{id}?legacy=false` |
| Suspendre / réactiver | `PUT /mobile/subscriptions/{id}/update-suspension-status` |
| Résilier / annuler la résiliation | `PATCH /mobile/subscriptions/{id}` avec `termination_date` (1er du mois suivant, ou `null`) |
| Data du mois | `GET /mobile/subscriptions/consumption-history?step=monthly` (parc entier, en octets) |
| Appels et SMS | `GET /mobile/cdr/voice` et `GET /mobile/cdr/sms`, importés au fil de l'eau avec un curseur (table `Cdr`) |

Authentification : en-têtes `x-api-key` et `x-actor-slug`, plus `x-realm: test` pour le bac à sable.

La synchronisation est faite **pour tout le parc d'un coup**, au plus toutes les 10 minutes. Elle se déclenche :
- à l'ouverture du portail ;
- par le cron `POST /api/cron/sync-netwo` (Bearer `$CRON_SECRET`), à planifier toutes les 15 à 30 minutes ;
- à la clôture mensuelle.

Configurez le serveur en `TZ=Europe/Paris` : les mois de facturation sont calculés à l'heure locale.

**Mode simulé** (par défaut, `NETWO_MODE=mock`) : aucun appel à Netwo. Les lignes, les consommations et les CDR sont générés localement (état dans `.netwo-mock-state.json`). Pour passer en réel :

```bash
NETWO_MODE="http"
NETWO_API_KEY="…"          # fournie par Netwo
NETWO_ACTOR_SLUG="…"       # slug de l'acteur SYIT
NETWO_PRODUCT_SKU="…"      # SKU de l'offre mobile revendue
NETWO_REALM="test"         # bac à sable ; à vider en production
```

## Tiime

`TIIME_MODE=mock` par défaut : les factures sont seulement écrites dans les logs. ⚠️ Le client HTTP `src/lib/tiime/http.ts` repose encore sur des **hypothèses** (marquées `TODO(tiime-doc)`) : il reste à l'aligner sur la documentation de l'API Tiime.

## Architecture

```
prisma/schema.prisma        Modèle de données (clients, utilisateurs, SIM, consommations, commandes, factures)
src/lib/billing.ts          Règles de tarification (fonctions pures)
src/lib/netwo/              Connecteur Netwo (API Mobile v2-beta) : interface, version simulée, version HTTP
src/lib/tiime/              Connecteur Tiime : interface, version simulée, version HTTP
src/lib/services/
  sims.ts                   Commande et actions sur les cartes
  usage.ts                  Synchronisation Netwo : statuts, data mensuelle, CDR voix/SMS
  invoicing.ts              Brouillon mensuel, lignes, envoi vers Tiime, clôture
  overview.ts               Données du tableau de bord
src/app/                    Pages (Next.js App Router)
  connexion/                Connexion
  (espace)/tableau-de-bord  Synthèse : cartes, data mutualisée, estimation du mois
  (espace)/sims             Liste des cartes, consommation, actions
  (espace)/sims/[id]        Fiche d'une carte et QR code d'installation eSIM
  (espace)/commander        Commande de cartes
  (espace)/factures         Factures du client
  (espace)/admin/clients    Administration SYIT
  api/cron/close-month      Clôture mensuelle automatisable
  api/cron/sync-netwo       Synchronisation Netwo automatisable
```

Stack : Next.js 15, React 19, TypeScript, Prisma 6, PostgreSQL et Tailwind CSS 4. Les sessions passent par un cookie JWT signé (`jose`) et les mots de passe sont hachés avec bcrypt.
