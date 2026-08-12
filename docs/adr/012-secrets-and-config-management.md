# ADR-012: Secrets and configuration management

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

The codebase has seven secret-class variables (DB password, LLM keys, ACME email,
backup encryption passphrase) and several non-secret runtime configs. These must
reach the running process on the production VM without being committed to the
repository and without drifting silently between environments.

`packages/config` already validates all env vars with zod and throws at startup if
any required value is missing or malformed. This is the enforcement point.

Two approaches were compared:

- **env_file on the VM**: a `.env.production` file, mode 600, owned by the deploy
  user, mounted into containers via Docker Compose `env_file`.
- **Cloud secret manager** (Yandex Lockbox or HashiCorp Vault): secrets stored
  externally, injected at container start via an entrypoint script or sidecar.

## Decision

**Phase 0-1: env_file on the VM, mode 600, owner deploy-user.**

Rationale: a cloud secret manager adds a runtime dependency (network call, IAM role,
SDK version) that can silently fail and is harder to debug under load. At one-developer
scale the operational simplicity of a locked-down flat file outweighs the UX benefit
of centralized rotation. The security properties are equivalent if the VM is hardened
and the file is not world-readable.

File lives at `/opt/bigsochi/.env.production` on the VM. Permissions enforced during
deploy:

```
install -m 600 -o deploy -g deploy /opt/bigsochi/.env.production
```

Docker Compose references it via `env_file: ../.env.production` (relative to the
compose file at `infra/docker-compose.prod.yml`; resolves to the repo root). The file
is NEVER committed; `.env.production` is in `.gitignore`. The committed template is
`.env.production.example` (all placeholders).

**Startup validation is mandatory and non-negotiable.**
`packages/config` (`src/env.ts`) validates every required variable at process start
via zod. If a variable is absent or malformed the process refuses to start. This
catches mis-deployments at boot rather than at runtime under user traffic.

**Rotation procedure:**

1. Generate new secret value (e.g., `openssl rand -base64 48` for DB password).
2. Update the secret in the external system (DB, API provider).
3. Edit `/opt/bigsochi/.env.production` on the VM with correct permissions.
4. `docker compose down && docker compose up -d` - zod validates on restart.
5. Verify health endpoint responds (`pnpm smoke` or `curl /api/health`).
6. Record rotation date in the ops log (not the secret value itself).

**LLM API keys** (OPENAI_API_KEY, ANTHROPIC_API_KEY): scope to the minimum required
by the provider. If the provider supports IP allowlisting, pin to the VM's egress IP.
Rotate after any team member departure.

**Backup encryption passphrase** (BACKUP_CIPHER_PASS): AES-256-CBC passphrase consumed
by `openssl enc -aes-256-cbc` inside `infra/scripts/backup.sh`. This is NOT a
pgBackRest passphrase; the project uses pg_dump + openssl, not pgBackRest.
Stored in the env_file AND in a separate offline location (password manager + printed
copy in a physical safe). Loss of this value makes encrypted backup files unrecoverable.
It is the single most critical secret in the system.

**Phase 2 upgrade path: Yandex Lockbox.**
When a second operator or CI/CD pipeline needs access to secrets, migrate to Yandex
Lockbox with IAM service-account bindings. The env_file pattern stays as a fallback.
The migration is non-breaking because `packages/config` reads `process.env` regardless
of how values arrive.

## Consequences

- `packages/config` throws at startup if any required var is missing - deploy failures
  surface immediately, not under traffic.
- The `.env.production.example` in the repo is the canonical list of required variables
  for production; it must be kept in sync with `src/env.ts`.
- Every secret must appear in the env_file; no fallback defaults for secret-class
  variables in code.
- Rotation is a manual two-step (provider + VM file). Acceptable at MVP scale; revisit
  at Phase 2.
