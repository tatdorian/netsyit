# NetSYIT — portail cartes SIM

Portail client SYIT. Il permet à chaque client de :

- **voir ses cartes SIM** et la consommation de chacune (data, appels, SMS) ;
- **commander de nouvelles cartes**. La commande est validée immédiatement et envoyée à Netwo, qui active les lignes et expédie les cartes physiques ;
- **suivre sa facturation**. La facture du mois est créée dans Tiime et s'enrichit à chaque nouvelle carte ;
- **gérer ses cartes** : renommer, suspendre, réactiver, résilier.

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

Une carte résiliée en cours de mois reste due pour ce mois-là, puis n'est plus facturée. Une carte suspendue reste facturée.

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

## Netwo et Tiime : mode simulé et branchement réel

Par défaut, `NETWO_MODE=mock` et `TIIME_MODE=mock` :
- aucune requête ne part vers Netwo ni vers Tiime ;
- la consommation est simulée ;
- les factures sont seulement écrites dans les logs.

Pour brancher les vraies API, passez `NETWO_MODE=http` et `TIIME_MODE=http`, puis renseignez les clés dans `.env`.

> ⚠️ **À faire avant la mise en production** : les endpoints et formats des clients HTTP (`src/lib/netwo/http.ts` et `src/lib/tiime/http.ts`) sont des **hypothèses**. Il faut les aligner sur les documentations officielles. Ils sont marqués `TODO(netwo-doc)` et `TODO(tiime-doc)`. Le reste de l'application dépend seulement des interfaces `NetwoClient` et `TiimeClient` : il n'y a rien d'autre à modifier.

## Architecture

```
prisma/schema.prisma        Modèle de données (clients, utilisateurs, SIM, consommations, commandes, factures)
src/lib/billing.ts          Règles de tarification (fonctions pures)
src/lib/netwo/              Connecteur Netwo : interface, version simulée, version HTTP
src/lib/tiime/              Connecteur Tiime : interface, version simulée, version HTTP
src/lib/services/
  sims.ts                   Commande et actions sur les cartes
  usage.ts                  Synchronisation de la consommation depuis Netwo (cache de 15 min)
  invoicing.ts              Brouillon mensuel, lignes, envoi vers Tiime, clôture
  overview.ts               Données du tableau de bord
src/app/                    Pages (Next.js App Router)
  connexion/                Connexion
  (espace)/tableau-de-bord  Synthèse : cartes, data mutualisée, estimation du mois
  (espace)/sims             Liste des cartes, consommation, actions
  (espace)/commander        Commande de cartes
  (espace)/factures         Factures du client
  (espace)/admin/clients    Administration SYIT
  api/cron/close-month      Clôture mensuelle automatisable
```

Stack : Next.js 15, React 19, TypeScript, Prisma 6, PostgreSQL et Tailwind CSS 4. Les sessions passent par un cookie JWT signé (`jose`) et les mots de passe sont hachés avec bcrypt.
