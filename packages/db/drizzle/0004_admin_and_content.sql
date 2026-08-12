-- Admin cabinet + editorial content moved from TS modules to DB.
--
-- WHY THIS MIGRATION EXISTS
-- Until now, `apps/web/content/articles.ts` and `apps/web/lib/starterRoutes.ts`
-- held the blog articles and curated starter routes as static TypeScript
-- literals. That made them uneditable without a code deploy. The admin cabinet
-- (docs: TBD) needs CRUD on both, so they move to DB tables with the same
-- shape as the TS types they replace.
--
-- DESIGN CHOICES
-- 1. Sections and waypoints stored as JSONB single columns rather than
--    normalised child tables. Justification: they are read as a whole (one
--    article renders all its sections together, one route sends its whole
--    waypoint list to the router), never queried by field. Normalising would
--    add N+1 risk and buy us nothing. When we need per-section revisions or
--    per-waypoint metadata, split then.
-- 2. `status` is TEXT with a CHECK constraint, not an ENUM type. Matches the
--    existing `poi.status` convention (0000_init.sql) and avoids the ALTER
--    TYPE dance PG enums require when we add 'archived' later.
-- 3. `admin_user`, not env-based password only. An env password is a single
--    shared credential with no audit trail; a table lets us add a second admin
--    or rotate one without redeploying. V1 seeds ONE admin from env if the
--    table is empty (handled in application code, not here).
-- 4. `updated_at` triggers rather than app-level bookkeeping so the timestamp
--    is honest even if a manual SQL UPDATE happens (which will).

begin;

-- ---------------------------------------------------------------------------
-- Reusable trigger: keeps updated_at honest across all editable tables.
-- ---------------------------------------------------------------------------
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ---------------------------------------------------------------------------
-- admin_user
-- ---------------------------------------------------------------------------
-- bcrypt hashes only. NEVER store plaintext, NEVER a reversible cipher.
-- username is lowercase-only to avoid case-collision auth bugs.
create table if not exists admin_user (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  constraint admin_user_username_lower check (username = lower(username)),
  constraint admin_user_username_not_empty check (length(username) > 0)
);

-- ---------------------------------------------------------------------------
-- article - editorial blog posts (was apps/web/content/articles.ts)
-- ---------------------------------------------------------------------------
-- `sections` is a JSONB array of the discriminated union defined in
-- packages/domain (Section). Validated at write time by zod; the DB constraint
-- only guarantees it is a JSON array, not the union shape.
--
-- `published_at` is a DATE (not timestamp): the site prints "2 августа 2026",
-- not a time. Storing time-of-day would be a lie precision.
create table if not exists article (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  excerpt text not null,
  status text not null default 'draft',
  published_at date,
  reading_minutes integer not null default 1,
  sections jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint article_status_valid check (status in ('draft', 'published')),
  constraint article_slug_shape check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  constraint article_sections_is_array check (jsonb_typeof(sections) = 'array'),
  constraint article_reading_positive check (reading_minutes > 0),
  -- A published article must have a publish date; drafts must not.
  -- Editors set the date in the same submit that flips status.
  constraint article_published_has_date check (
    (status = 'published' and published_at is not null) or
    (status = 'draft' and published_at is null)
  )
);

create trigger article_set_updated_at
  before update on article
  for each row execute function set_updated_at();

-- Query pattern: index lists sorted by publish date desc, so materialise that.
create index if not exists article_published_at_desc_idx
  on article (published_at desc)
  where status = 'published';

-- ---------------------------------------------------------------------------
-- starter_route - curated routes shown on /routes (was starterRoutes.ts)
-- ---------------------------------------------------------------------------
-- `waypoints` is a JSONB array of {lng: number, lat: number}. The router will
-- reject anything malformed; the DB check only guards the coarse shape.
-- `mode` is one of foot/bike/car (matches TravelMode in @bigsochi/domain).
-- `position` orders the list in /routes; lower first.
create table if not exists starter_route (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  summary text not null,
  mode text not null,
  status text not null default 'draft',
  position integer not null default 0,
  waypoints jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint starter_route_status_valid check (status in ('draft', 'published')),
  constraint starter_route_mode_valid check (mode in ('foot', 'bike', 'car')),
  constraint starter_route_slug_shape check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  constraint starter_route_waypoints_is_array check (jsonb_typeof(waypoints) = 'array'),
  -- A route with one or zero waypoints is not a route. Anything less than two
  -- points cannot go through the router; catch it here so the admin form
  -- cannot save an unusable row.
  constraint starter_route_min_waypoints check (jsonb_array_length(waypoints) >= 2)
);

create trigger starter_route_set_updated_at
  before update on starter_route
  for each row execute function set_updated_at();

create index if not exists starter_route_position_idx
  on starter_route (position asc, slug asc)
  where status = 'published';

-- ---------------------------------------------------------------------------
-- poi.updated_at - the admin edits POIs too, and it needs the same honesty.
-- ---------------------------------------------------------------------------
alter table poi add column if not exists updated_at timestamptz not null default now();

drop trigger if exists poi_set_updated_at on poi;
create trigger poi_set_updated_at
  before update on poi
  for each row execute function set_updated_at();

commit;
