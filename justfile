# Optional convenience wrapper (requires `just`; pnpm scripts are the primary runner).
# Install just: https://github.com/casey/just  (or use the equivalent pnpm/docker commands directly)

set shell := ["pwsh", "-NoProfile", "-Command"]

# Install all deps (TS + Python)
setup:
    pnpm install
    uv sync --directory services/pipeline

# Bring local infra up / down
up:
    docker compose -f infra/docker-compose.yml up -d
down:
    docker compose -f infra/docker-compose.yml down

# Low-memory dev server (Turbopack, no webpack cache to OOM on).
# See docs/operations/local-memory.md.
dev:
    pnpm --filter @bigsochi/web dev:turbo

# Install the recommended WSL2 memory cap (global; restarts the WSL VM).
# Biggest single lever for the "Array buffer allocation failed" dev-server OOM.
wsl-cap:
    Copy-Item infra/wsl/.wslconfig.example $env:USERPROFILE/.wslconfig -Force
    docker compose -f infra/docker-compose.yml down
    wsl --shutdown
    Write-Host "WSL cap applied. Run 'just up' to restart the stack."

# Seed ~10 real Sochi POIs into Postgres
seed:
    uv run --directory services/pipeline python -m pipeline.etl.seed

# Quality gates
check:
    pnpm typecheck
    pnpm lint
    pnpm test
    uv run --directory services/pipeline pytest

# End-to-end smoke test against running infra
smoke:
    node scripts/smoke.mjs
