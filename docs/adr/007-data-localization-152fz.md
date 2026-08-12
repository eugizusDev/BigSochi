# ADR-007: 152-FZ data localization + cascade anonymization

- Status: Accepted
- Date: 2026-08-01
- Reversibility: irreversible

## Context

152-FZ (as tightened in 2025) requires that personal data of RU citizens be stored
in databases physically located in Russia. Violations carry fines up to 3% of annual
revenue. The platform handles GPS, profiles, and reviews.

## Decision

1. The primary personal-data DB runs on a Russian cloud (Yandex Cloud / Selectel) in
   production.
2. Personal data is isolated to a single table (`user_account`) plus `consent`.
   Content tables (`route`, `review`) reference the author via nullable FK
   `ON DELETE SET NULL` and never copy PII.
3. Account deletion is a domain operation (`anonymizeUser`): detach content
   (owner -> NULL, `is_anonymized=true`), revoke consents, strip PII columns, leave
   an anonymized tombstone. The data graph stays intact; identity is severed.
4. Any foreign LLM call (pSEO) sends only depersonalized POI JSON across the border.

## Consequences

- Compliance is a schema invariant, not a convention - enforced by FK rules and the
  single-PII-table design.
- Getting jurisdiction/localization wrong is legally and financially irreversible.
