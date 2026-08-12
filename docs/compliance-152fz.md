# 152-FZ compliance runbook

Engineering guidance for staying compliant with Federal Law 152-FZ (as amended by
266-FZ 2023, 23-FZ effective 2025-07-01, and 420-FZ/421-FZ 2025). This is not legal
advice. Get independent legal counsel before go-live and after any significant product
change that touches personal data.

---

## 1. What is personal data in BigSochi

Personal data under 152-FZ Article 3: any information relating to an identified or
identifiable natural person.

| Table / field                    | Classification              | Notes                                |
| -------------------------------- | --------------------------- | ------------------------------------ |
| `user_account.email`             | PII                         | Direct identifier                    |
| `user_account.display_name`      | PII                         | Direct identifier                    |
| `user_account.phone`             | PII                         | Direct identifier                    |
| `user_account.created_at`        | PII-adjacent                | Alone not PII; linked to email = PII |
| `consent.*`                      | PII                         | Records of user consent              |
| `route.owner_id` (nullable FK)   | Indirect PII                | Severed on anonymization             |
| `review.author_id` (nullable FK) | Indirect PII                | Severed on anonymization             |
| POI name, coordinates, category  | Not PII                     | Place data, not person data          |
| Route geometry (no owner)        | Not PII after anonymization |                                      |

The schema isolates PII to `user_account` and `consent`. Content tables hold
`ON DELETE SET NULL` FKs so anonymization severs identity without destroying the
data graph.

---

## 2. Data localization

**Rule:** personal data of Russian citizens must be stored, systematized, and
retrieved in databases physically located in Russia.

**Production:** Yandex Cloud Managed PostgreSQL, region ru-central1 (Moscow). See
ADR-011. This is a non-negotiable infrastructure constraint; treat any migration of
the primary DB outside Russia as a compliance incident.

**Backups:** all backup destinations must be Yandex Object Storage, ru-central1
(`storage.yandexcloud.net`). No backup file containing personal data may be stored
in a foreign-region bucket, even temporarily. `infra/scripts/backup.sh` enforces
this in comments; CI should verify `YOS_ENDPOINT` does not contain `amazonaws.com`
or non-RU regions.

**Development:** local Docker Compose (`infra/docker-compose.yml`) uses
`postgis/postgis:16-3.4` on the developer's machine. No production PII goes into
dev databases. Seed data (`pipeline.etl.seed`) uses fictional or anonymized records.

---

## 3. Operator registration

152-FZ Article 22: register as a personal data operator with Roskomnadzor BEFORE
the first user account is created. Submit via pd.rkn.gov.ru.

The notification must include:

- purposes of processing (user account management, route personalization, B2B access)
- categories of personal data (contact identifiers: email, name, phone)
- categories of data subjects (Russian citizens, service users)
- legal basis (consent under Article 9)
- description of IT systems and security measures
- statement that no cross-border transfer of personal data occurs (or a description
  if it does - see section 7)

Roskomnadzor registers within 30 days. Operating without registration is a separate
administrative violation independent of any substantive breach.

**Checklist item:** block production launch until registration is confirmed.

---

## 4. Consent capture

**At registration:** present a consent form that is specific, informed, and
voluntary - not buried in ToS. The form must name:

- who is processing the data (BigSochi / legal entity name)
- what data is collected and why
- how long it is retained
- the right to withdraw consent and request erasure

**Stored in `user_account`:**

- `consent_version` - version string of the consent text shown (e.g. `"v1.0"`)
- `consent_given_at` - UTC timestamp when the user submitted the form
- `consent_ip` - IP address at consent time (stored hashed if possible)

**Stored in `consent` table:** one record per processing purpose, linking
`user_account.id` to a purpose enum and the consent timestamp.

**Consent version drift:** if the privacy policy or consent text changes, all
existing users who consented to an older version must re-consent for the new scope.
The `consent_version` field enables filtering which users need re-consent prompts.

---

## 5. Anonymization flow

Implemented in `packages/db/src/anonymize.ts` as `anonymizeUser(db, userId)`.

The function executes as a single transaction:

1. **Detach content:** set `route.owner_id = NULL`, `route.is_anonymized = true`
   for all routes owned by the user. Same for `review.author_id`. The content
   records survive; identity is severed.

2. **Revoke consents:** delete all rows in `consent` for this user.

3. **Strip PII columns from `user_account`:**
   - `email` -> `NULL` (or a deterministic tombstone like `deleted-{hash}@invalid`)
   - `display_name` -> `NULL`
   - `phone` -> `NULL`
   - `is_deleted` -> `true`
   - `deleted_at` -> `NOW()`
     The `user_account` row itself is retained as a tombstone so that FK references
     in audit logs remain valid; the PII fields are cleared.

4. **Write erasure audit log:** append to an `erasure_audit` table (or a separate
   append-only log) with `user_id`, `requested_at`, `completed_at`, `operator_id`.
   This log must not contain the PII itself - only the identifiers and timestamps.

**Legal note:** the ON DELETE SET NULL pattern satisfies erasure in most 152-FZ
interpretations (identity is severed; data graph preserved). Confirm this with
legal counsel before go-live - some interpretations require complete deletion of
any indirectly-linking field. The tombstone approach is the safer design if re-
identification via indirect fields is provably impossible.

**Trigger:** anonymization runs when:

- A user submits an account deletion request (right of erasure, 152-FZ Article 21).
- Roskomnadzor orders deletion (regulatory enforcement).
- Consent is withdrawn and no other legal basis exists for processing.

**Response deadline:** the platform must acknowledge a data-subject erasure request
within 10 business days. Build a queue or admin action for this; do not rely on
manual email.

---

## 6. Data subject rights

| Right                                    | Deadline               | Implementation                                                         |
| ---------------------------------------- | ---------------------- | ---------------------------------------------------------------------- |
| Right of access (what data do you hold?) | 10 business days       | Admin endpoint that dumps `user_account` + `consent` for a given email |
| Right to rectification                   | 7 business days        | Self-service profile edit; admin override                              |
| Right to erasure                         | 10 business days       | `anonymizeUser` triggered via admin action or self-service             |
| Right to withdraw consent                | Immediate effect       | Consent revocation endpoint; triggers erasure if no other legal basis  |
| Right to object to processing            | Respond within 10 days | Escalate to legal; may require anonymization                           |

Log all data subject requests in the erasure audit table with timestamps. This log
is your evidence of compliance.

---

## 7. Depersonalization rule for foreign LLM calls

152-FZ Article 3 exempts genuinely depersonalized data from the personal data regime.
Roskomnadzor Order No. 996 (2013) defines the technical standard: re-identification
must be impossible without additional information stored separately.

**What may cross the border (to OpenAI / Anthropic APIs):**

- POI names, coordinates, category tags, editorial descriptions
- Route geometry without owner attribution
- Aggregated statistics with no individual linkage

**What must never cross the border:**

- `user_account` fields (email, name, phone, `user_id`)
- Session identifiers or cookies
- User-written text fields verbatim if they could identify the author
  (a free-text review containing "Ivanov Ivan from Sochi" is personal data)
- Any combination of fields that could re-identify a specific person

**Implementation checkpoint before enabling `FLAG_PSEO_PIPELINE`:**

1. Audit the LLM prompt builder: assert no `user_id`, email, or session token
   appears in any prompt or message.
2. If a user-authored text field is included (e.g. a review excerpt), run it
   through a stripping function that removes named entities and contact strings
   before the API call.
3. Log the stripped payload (not the original) for debugging.

**[consider likely but not confirmed]:** Roskomnadzor has not issued a formal ruling
on LLM API inference calls specifically. The depersonalization exclusion is
well-established in the statute but its application to AI inference has not been
tested in court. Get a written legal opinion before passing any borderline content
to these APIs.

If any genuine personal data must be sent cross-border (even with user consent),
file a cross-border transfer notification with Roskomnadzor before the first transfer.
For countries without an adequacy decision (USA), Roskomnadzor approval is required
and takes up to 10 business days.

---

## 8. Breach notification

Federal law 266-FZ (March 2023) mandates a two-stage notification.

**Stage 1 - within 24 hours of detection:**
Notify Roskomnadzor (gosuslugi.ru or direct portal) with:

- nature and date of the incident
- suspected cause
- categories of personal data affected
- approximate number of affected individuals
- security measures that were in place
- name and contact of the incident coordinator

**Stage 2 - within 72 hours:**
Full supplementary report:

- specific records or fields compromised
- investigation findings
- corrective actions taken and timeline

This is stricter than GDPR (single 72-hour window). The 24-hour clock starts from
the moment any team member has credible evidence of a breach - not when investigation
is complete.

**Before launch:** write and rehearse an incident response runbook. Identify who is
the designated incident coordinator. Confirm the Roskomnadzor portal login exists and
works before you need it under pressure.

**Criminal liability (421-FZ, 2025):** illegal collection or transfer of personal
data carries up to 4 years imprisonment. A data breach that exposes Russian user
accounts can trigger both administrative and criminal proceedings. Get legal counsel
before launch.

---

## 9. Backup localization checklist

Run before every infrastructure change and quarterly thereafter.

- [ ] `DATABASE_URL` host resolves to a Yandex Cloud ru-central1 address
- [ ] `YOS_BUCKET` endpoint in `backup.sh` is `storage.yandexcloud.net`
- [ ] No backup cron job or pgBackRest repo targets `amazonaws.com` or non-RU URLs
- [ ] Managed backup retention window confirmed in Yandex Cloud console (7 days min)
- [ ] pg_dump supplementary backup retention set to 30+ days in `RETENTION_DAYS`
- [ ] Backup encryption passphrase (`BACKUP_CIPHER_PASS`) stored in at least two
      offline locations (password manager AND physical safe)
- [ ] Last restore test date recorded in ops log (must be within 30 days)

---

## 10. Pre-launch compliance gate

Do not open user registration until all of the following are true:

1. Roskomnadzor operator notification submitted and registration number received
2. Production DB confirmed in Yandex Cloud ru-central1
3. Consent form implemented and `consent_version` stored on registration
4. `anonymizeUser` function deployed and smoke-tested in staging
5. Data subject request handling process documented and assigned to an owner
6. Breach notification runbook written, rehearsed, and stored offline
7. Legal counsel reviewed the consent text and privacy policy
8. Backup localization checklist passed
9. Restore test completed successfully on the production backup
10. LLM prompt builder audited: zero PII fields in any API payload
