# Migration runner for @bigsochi/db.
# Build context: monorepo root (so pnpm-lock.yaml and workspace manifests are reachable).
# Usage: docker compose -f infra/docker-compose.prod.yml run --rm migrate
#
# Layering order: manifests first, then source, so that a source-only change
# does not invalidate the pnpm install layer (the slowest step).

FROM node:22-slim AS base

# corepack ships with Node 22; enable it and pin pnpm to the workspace version.
RUN corepack enable pnpm && corepack prepare pnpm@9.15.9 --activate

WORKDIR /app

# ---- dependency layer -------------------------------------------------------
# Copy only the files that affect the install graph. A change to src/ will not
# bust this layer.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/domain/package.json ./packages/domain/package.json
COPY packages/db/package.json     ./packages/db/package.json

# --filter installs only @bigsochi/db and its workspace dep (@bigsochi/domain).
# --frozen-lockfile ensures reproducible builds; fails fast on lockfile drift.
RUN pnpm install --frozen-lockfile --filter @bigsochi/db...

# ---- source layer -----------------------------------------------------------
COPY packages/domain/src ./packages/domain/src
COPY packages/db/src     ./packages/db/src
COPY packages/db/drizzle ./packages/db/drizzle

# ---- runtime ----------------------------------------------------------------
# Non-root user: node (uid 1000) is provided by node:slim out of the box.
USER node

WORKDIR /app/packages/db

# tsx is a devDependency of @bigsochi/db; pnpm install above pulls it in.
# DATABASE_URL is injected at runtime via env_file in docker-compose.prod.yml.
# Invoke tsx directly (same as `pnpm db:migrate`), NOT through pnpm: corepack
# prepared pnpm into /root/.cache at build time, so as USER node it re-downloads
# pnpm from registry.npmjs.org on every start - which fails on the prod
# `internal: true` network (no egress) and makes migrate exit 1.
CMD ["node_modules/.bin/tsx", "src/migrate.ts"]
