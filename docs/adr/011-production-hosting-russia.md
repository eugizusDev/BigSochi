# ADR-011: Production hosting on Yandex Cloud (Russia)

- Status: Accepted
- Date: 2026-08-01
- Reversibility: costly

## Context

152-FZ requires personal data of Russian citizens to reside in databases physically
located in Russia (ADR-007). We need a provider, a Postgres deployment model, and a
backup location that satisfy this constraint while keeping operational cost low for a
one-developer MVP.

Three managed-Postgres options were evaluated: Yandex Cloud, Selectel, VK Cloud.
GraphHopper and tiles services run on the same VM to minimize egress cost.

## Decision

**Provider: Yandex Cloud, region ru-central1 (Moscow).**
Yandex Cloud is chosen over Selectel and VK Cloud because:

- PostGIS 3.4.x is documented and available on their managed Postgres clusters
  (PostgreSQL 15/16). Selectel's extension catalog did not clearly list PostGIS in
  accessible documentation at decision time; this must be validated before switching.
- Yandex Cloud holds FSTEC certifications and explicitly documents 152-FZ / UZ-1
  compliance, which simplifies auditor conversations.
- Yandex Object Storage (YOS) in ru-central1 provides an S3-compatible backup
  destination that never crosses Russian jurisdiction.

**Managed PostgreSQL, not self-hosted on a VM.**
At MVP scale the operational savings outweigh cost premium:

- No manual OS patching, TLS rotation, or Postgres minor-version upgrades.
- Automated daily backups with 7-day PITR window built in.
- Metrics and alerting available without extra setup.
  Self-hosted becomes worth reconsidering above ~$150-200/month database cost AND when
  a second operator is available. We re-evaluate at Phase 2.

**PostGIS extension must be explicitly enabled** per-database via
`CREATE EXTENSION postgis` after cluster provisioning - it is not on by default.
Confirm the extension is available on the chosen cluster tier before provisioning
production. The cluster runs PostgreSQL 16 to match the dev stack (ADR-003).

**Single VM for application services** (Next.js, GraphHopper, tiles, pipeline).
No Kubernetes or service mesh at MVP. One developer cannot operate multi-node without
automation that does not exist yet. Design must not block later scale-out: services
are already containerized and the compose file is the deployment unit.

**Backup strategy: Yandex Cloud managed backup + supplementary pg_dump.**
Primary: managed PITR backup (7-day window) to YOS ru-central1 - handled by the
platform. Supplementary: daily pg_dump, gzip-compressed, encrypted, uploaded to YOS
(`infra/scripts/backup.sh`). All backup destinations must be `storage.yandexcloud.net`
in ru-central1. No backup bucket may be located outside Russia (152-FZ, amended by
23-FZ effective 2025-07-01).

## Consequences

- Hosting jurisdiction is a 152-FZ invariant. Migrating the production DB to a foreign
  provider (even temporarily) is a statutory violation and treated as irreversible
  risk.
- PostGIS availability on the managed tier must be re-confirmed before provisioning;
  if unavailable, Selectel or a self-hosted fallback on a Yandex Cloud VM is the
  contingency (validate PostGIS first).
- The 7-day managed PITR window means corruption discovered after 7 days requires
  falling back to pg_dump exports; retain those for 30+ days.
- pgBackRest with AES-256 encryption is the recommended upgrade path if WAL-level PITR
  granularity beyond the managed window is ever required.
