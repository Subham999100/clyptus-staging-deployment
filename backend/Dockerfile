# syntax=docker/dockerfile:1
# Clyptus backend (NestJS + Prisma). Targets: runtime (default) and migrate.
# No secrets are baked in: all configuration is injected at run time.
ARG NODE_IMAGE=node:20-bookworm-slim

# ---- full dependencies (incl. dev: nest cli, prisma cli) ----
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci

# ---- build: prisma client + nest build (output: dist/src/main.js) ----
FROM deps AS build
COPY tsconfig.json nest-cli.json ./
COPY prisma ./prisma
COPY src ./src
RUN npx prisma generate && npm run build

# ---- production-only dependencies ----
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
# generated Prisma client (and engines) come from the build stage
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma

# ---- migrate: one-shot `prisma migrate deploy` (never `migrate dev`) ----
FROM deps AS migrate
COPY tsconfig.json ./
COPY prisma ./prisma
COPY src/database/seeding ./src/database/seeding
# client types are needed by `prisma db seed` (ts-node)
RUN npx prisma generate
ENV NODE_ENV=production
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- runtime ----
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /app/storage_vault && chown node:node /app/storage_vault
ENV NODE_ENV=production PORT=3000
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node prisma ./prisma
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-3000}/${HEALTH_PATH:-api/v1/health}" || exit 1
CMD ["node", "dist/src/main"]
