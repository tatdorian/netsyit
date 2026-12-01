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

Pour tout lancer avec Docker, voir la section [Docker](#docker).

## Docker

Prérequis : Docker avec Compose v2.24 ou plus récent. Node et PostgreSQL ne sont pas nécessaires.

```bash
docker compose up -d --build
```

Le portail répond sur http://localhost:3000. Les migrations Prisma sont appliquées à chaque démarrage du conteneur `app`. Pour charger les comptes de démonstration (Netwo et Tiime simulés uniquement) :

```bash
docker compose run --rm seed
```

| Service | Rôle |
| --- | --- |
| `db` | PostgreSQL 16 (volume `db-data`) |
| `app` | Portail Next.js (image `runner` du `Dockerfile`), migrations au démarrage |
| `scheduler` | Appelle `/api/cron/sync-netwo` toutes les 15 min et `/api/cron/close-month` le 1er du mois à 00:05 (heure de Paris) |
| `seed` | Données de démo, à lancer à la main (profil `tools`) |

Sans fichier `.env`, des secrets de développement sont utilisés. Avec un `.env`, toutes ses variables sont transmises au portail. `DATABASE_URL` pointe toujours vers le conteneur `db`. Variables propres à Docker : `POSTGRES_PASSWORD`, `APP_PORT` (3000 par défaut). L'état du Netwo simulé est gardé dans le volume `app-data`. Le planificateur s'arrête en erreur si `CRON_SECRET` vaut `change-me` : changez-le dans `.env`.

Autres commandes utiles :

```bash
docker compose logs -f app scheduler
```

```bash
docker compose exec db psql -U netsyit
```

```bash
docker compose down
```

`docker compose down -v` supprime aussi les données.

## CI/CD

Le workflow `.github/workflows/ci-cd.yml` tourne à chaque push :

1. **checks** : `prisma validate`, typecheck, tests unitaires, build Next.js ;
2. **database** : migrations sur un PostgreSQL de test, contrôle que les migrations couvrent tout le schéma, seed lancé deux fois pour vérifier qu'il est idempotent ;
3. **docker** : build de l'image puis test de fumée avec `docker compose` (page de connexion, redirection sans session, cron refusé sans secret puis accepté, planificateur actif) ;
4. **publication** sur `main` et sur les tags `v*` : image poussée sur `ghcr.io/tatdorian/netsyit`, avec les tags `sha-<commit>`, `latest` (main) et `X.Y.Z` (tag `vX.Y.Z`) ;
5. **deploy** : déploiement SSH sur un serveur, actif seulement si la variable de dépôt `DEPLOY_HOST` est définie.

### Mettre en place le déploiement

Sur le serveur (Docker installé, utilisateur de déploiement membre du groupe `docker`) :

```bash
sudo mkdir -p /opt/netsyit && sudo chown deploy: /opt/netsyit
```

Créez `/opt/netsyit/.env` à partir de `.env.example`, avec en plus `POSTGRES_PASSWORD`. Prenez des valeurs fortes pour `SESSION_SECRET`, `CRON_SECRET` et `POSTGRES_PASSWORD`, en caractères alphanumériques pour ce dernier (il est inséré dans l'URL de connexion), par exemple :

```bash
openssl rand -hex 32
```

Dans GitHub (Settings → Secrets and variables → Actions) :

| Type | Nom | Valeur |
| --- | --- | --- |
| Variable | `DEPLOY_HOST` | Adresse du serveur (active le déploiement) |
| Variable | `DEPLOY_USER` | Utilisateur SSH (`deploy` par défaut) |
| Variable | `DEPLOY_PATH` | Dossier sur le serveur (`/opt/netsyit` par défaut) |
| Variable | `DEPLOY_PORT` | Port SSH (22 par défaut) |
| Secret | `DEPLOY_SSH_KEY` | Clé privée SSH autorisée sur le serveur |
| Secret | `DEPLOY_KNOWN_HOSTS` | Sortie de `ssh-keyscan <serveur>` (recommandé) |

Le job utilise l'environnement GitHub `production` : vous pouvez y exiger une validation manuelle avant chaque déploiement. À chaque déploiement, `docker-compose.prod.yml` est copié sur le serveur, `NETSYIT_IMAGE` est fixé dans `.env` sur l'image du commit, puis les conteneurs sont mis à jour (migrations au démarrage). Pour revenir en arrière, remettez un ancien tag `sha-…` dans `NETSYIT_IMAGE`, puis :

```bash
docker compose -f docker-compose.prod.yml up -d
```

Le portail écoute sur `127.0.0.1:3000`. Placez-le derrière un reverse proxy HTTPS (Caddy, Nginx…) : en production, le cookie de session est `Secure` et n'est envoyé qu'en HTTPS.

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
