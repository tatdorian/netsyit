#!/bin/sh
# Point d'entrée de l'image NetSYIT : applique les migrations Prisma puis lance la commande.
# RUN_MIGRATIONS=false pour ne pas migrer (ex. service « scheduler »).
set -e

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[entrypoint] prisma migrate deploy…"
  node /opt/prisma-cli/node_modules/prisma/build/index.js migrate deploy --schema=/app/prisma/schema.prisma
fi

exec "$@"
