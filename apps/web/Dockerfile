# syntax=docker/dockerfile:1.7
#
# Multi-stage build for @bigsochi/web (Next.js 15, pnpm monorepo).
#
# Stage order:
#   pruner  - turbo prune produces a minimal monorepo subset
#   deps    - install node_modules from lockfile only (cached layer)
#   builder - copy source, run next build with standalone output
#   runner  - slim runtime image, non-root, no build tooling
#
# Why node:22-slim (not alpine):
#   sharp (Next.js image optimization) ships glibc prebuilts.
#   alpine musl breaks them. slim adds ~80 MB but avoids the
#   fragile source-compile workaround.

# -- STAGE 1: pruner ---------------------------------------------------------
FROM node:22-slim AS pruner

# COREPACK_ENABLE_DOWNLOAD_FALLBACK=0: fail loud if the pinned pnpm version
# is not available rather than silently pulling an unexpected version.
ENV COREPACK_ENABLE_DOWNLOAD_FALLBACK=0

RUN corepack enable pnpm

WORKDIR /app

# Copy the WHOLE workspace (minus .dockerignore: node_modules, .next, .git,
# data, tiles). turbo prune's `full/` output is a COPY of the source subset for
# the target package - it can only copy files that are actually present here, so
# a manifests-only copy produces a `full/` with no `app/` directory and the
# build later dies with "Couldn't find any pages or app directory". `.git` is
# excluded by .dockerignore, so prune reads the filesystem, not git history
# (this repo may be uncommitted - that is fine for the Docker build).
COPY . .

# --docker produces json/ (manifests+lockfile) and full/ (source).
# Separating them is what enables Docker layer caching in the deps stage: the
# deps stage copies json/ only, so it re-installs only when a manifest or the
# lockfile changes, not on every source edit.
# Pin turbo: `@latest` would make the image non-reproducible and could break
# the build on any upstream release.
#
# Network resilience mirrors the deps stage: `pnpm dlx` fetches turbo from the
# registry, and on a flaky link a single CONNECT timeout kills the whole build
# before it even starts pruning. The shared pnpm-store cache mount lets a partial
# download resume across attempts, the fetch-retry config stops pnpm giving up
# fast, and the loop re-tries the dlx up to six times. `test -d out` fails the
# layer loudly if every attempt still failed, rather than proceeding with no
# pruned output.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store --global && \
    pnpm config set fetch-retries 6 --global && \
    pnpm config set fetch-retry-mintimeout 5000 --global && \
    pnpm config set fetch-retry-maxtimeout 120000 --global && \
    for i in 1 2 3 4 5 6; do \
      pnpm dlx turbo@2.10.8 prune --scope=@bigsochi/web --docker && break; \
      echo "turbo prune attempt $i failed; retrying in 10s..."; sleep 10; \
    done && test -d out

# -- STAGE 2: deps ------------------------------------------------------------
FROM node:22-slim AS deps

ENV COREPACK_ENABLE_DOWNLOAD_FALLBACK=0

RUN corepack enable pnpm

WORKDIR /app

# Copy pruned manifests+lockfile only - this layer is cached until
# any dependency version changes.
COPY --from=pruner /app/out/json/ ./
COPY --from=pruner /app/out/pnpm-lock.yaml ./pnpm-lock.yaml

# A BuildKit cache mount for the pnpm store, plus generous fetch retries.
#
# Without the mount every attempt starts from an empty store, so a single
# ECONNRESET partway through ~290 packages discards all prior downloads and the
# next attempt re-fetches everything - on a flaky link the build can never
# converge. With it, each retry resumes against what already landed, and an
# unchanged lockfile installs from disk with no network at all.
#
# The retry settings matter for the same reason: pnpm's defaults give up fast,
# which turns one transient reset into a failed build.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store --global && \
    pnpm config set fetch-retries 6 --global && \
    pnpm config set fetch-retry-mintimeout 5000 --global && \
    pnpm config set fetch-retry-maxtimeout 120000 --global && \
    pnpm config set network-concurrency 8 --global && \
    pnpm install --frozen-lockfile

# -- STAGE 3: builder ---------------------------------------------------------
FROM node:22-slim AS builder

ENV COREPACK_ENABLE_DOWNLOAD_FALLBACK=0
# Disable Next.js telemetry in CI/build environments.
ENV NEXT_TELEMETRY_DISABLED=1

RUN corepack enable pnpm

WORKDIR /app

# Bring in installed node_modules from deps stage.
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/web/node_modules ./apps/web/node_modules

# Copy full pruned source (includes all workspace packages the app needs).
COPY --from=pruner /app/out/full/ ./

# turbo prune's full/ output does NOT include root config files that live
# outside any workspace package. Every package's tsconfig.json does
# `extends: "../../tsconfig.base.json"`, so without this the build dies with
# `error TS5083: Cannot read file '/app/tsconfig.base.json'`. Copy it explicitly
# from the pruner stage (which has the whole tree via COPY . .).
COPY --from=pruner /app/tsconfig.base.json ./tsconfig.base.json

# NEXT_PUBLIC_* values are baked into the JS bundle by Next.js at BUILD time.
# Setting them at container runtime (env_file / -e) has NO effect.
# They MUST be passed as --build-arg from the compose file (see contract D in
# infra/docker-compose.prod.yml). The defaults below are safe for local dev
# only and will produce a broken CSP if a production image is built without
# the real values.
ARG NEXT_PUBLIC_TILES_URL=http://localhost:8080/sochi.pmtiles
ARG NEXT_PUBLIC_MAP_STYLE_URL=http://localhost:3000/map/style.json
ENV NEXT_PUBLIC_TILES_URL=${NEXT_PUBLIC_TILES_URL}
ENV NEXT_PUBLIC_MAP_STYLE_URL=${NEXT_PUBLIC_MAP_STYLE_URL}
ENV FLAG_PSEO_PIPELINE=false
ENV FLAG_B2B_CABINET=false
ENV FLAG_MULTIMODAL_ROUTING=false
ENV FLAG_ROUTING_CACHE=false

# Bound the build's V8 heap on memory-constrained hosts. Empty by default (no
# change for CI / a big builder); on a small Docker host, pass e.g.
#   --build-arg NODE_OPTIONS=--max-old-space-size=3072
# so `next build` forces GC instead of growing until it triggers host swap
# thrash inside the WSL VM. See docs/operations/local-memory.md.
ARG NODE_OPTIONS=""
ENV NODE_OPTIONS=${NODE_OPTIONS}

RUN pnpm --filter @bigsochi/web build

# -- STAGE 4: runner ----------------------------------------------------------
FROM node:22-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# Standalone server.js listens on 127.0.0.1 by default, unreachable from host.
# 0.0.0.0 makes it accessible inside the container network.
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

# Non-root user for least-privilege runtime. uid 1001 avoids collision with
# the node user (uid 1000) shipped in the base image.
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs nextjs

# standalone/ contains server.js + a pre-traced node_modules subset.
# Never run pnpm install here - standalone already has what it needs.
#
# Next.js 15.5.0+ with pnpm workspaces may emit server.js at
# .next/standalone/<package-name>/server.js instead of .next/standalone/server.js
# (upstream issue #84257). Verify this path after upgrading past 15.4.x.
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./

# public/ and .next/static/ are intentionally excluded from standalone output
# (Next.js expects a CDN). Since BigSochi ships on a single VPS without a CDN,
# copy them alongside server.js so the static handler works.
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static

USER nextjs

EXPOSE 3000

# /api/health is a zero-dependency JSON endpoint (no DB, no external calls).
# interval 30s / timeout 5s / retries 3 gives ~95s before unhealthy status,
# enough to absorb a slow cold start without false positives.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "apps/web/server.js"]
