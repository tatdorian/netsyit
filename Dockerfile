# syntax=docker/dockerfile:1

# Image de production NetSYIT (Next.js standalone + migrations Prisma au démarrage).
#   docker build -t netsyit .                    → image « runner » (par défaut)
#   docker build --target builder -t netsyit:tools .  → outils (seed, clôture en CLI)

ARG NODE_VERSION=22

# --- Base commune : Node + OpenSSL (requis par les moteurs Prisma) ---
FROM node:${NODE_VERSION}-bookworm-slim AS base
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    CHECKPOINT_DISABLE=1 \
    TZ=Europe/Paris

# --- Dépendances (toutes, pour le build) ---
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# --- Build Next.js (sortie standalone) ---
# Sert aussi d'image « outils » : sources + node_modules complets (seed, billing:close).
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_OUTPUT=standalone
RUN npm run build \
 && mkdir -p /app/data && chown node:node /app/data
ENV NETWO_MOCK_STATE_FILE=/app/data/.netwo-mock-state.json

# --- CLI Prisma seule, pour « migrate deploy » dans l'image finale ---
FROM base AS prisma-cli
WORKDIR /opt/prisma-cli
COPY package.json /tmp/package.json
RUN --mount=type=cache,target=/root/.npm \
    PRISMA_VERSION="$(node -p "require('/tmp/package.json').devDependencies.prisma")" \
 && npm init -y >/dev/null \
 && npm install --no-audit --no-fund --omit=dev "prisma@${PRISMA_VERSION}"

# --- Image finale ---
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NETWO_MOCK_STATE_FILE=/app/data/.netwo-mock-state.json \
    RUN_MIGRATIONS=true

COPY --from=prisma-cli /opt/prisma-cli/node_modules /opt/prisma-cli/node_modules
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --chown=node:node docker/scheduler.mjs ./scheduler.mjs
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN mkdir -p /app/data && chown node:node /app/data

USER node
EXPOSE 3000
VOLUME ["/app/data"]

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/connexion').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]
