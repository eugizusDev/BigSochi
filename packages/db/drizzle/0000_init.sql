-- 0000_init: BigSochi Phase-0 schema (traveler core + forward-compat).
-- Assumes the PostGIS extension already exists (created by infra/db/init).
-- FKs use ON DELETE SET NULL so content survives 152-FZ account anonymization.

create table if not exists user_account (
  id uuid primary key default gen_random_uuid(),
  auth_provider text not null default 'anonymous',
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  is_anonymized boolean not null default false
);
create unique index if not exists user_email_uq on user_account (email) where email is not null;

create table if not exists poi (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  category text not null check (category in
    ('waterfall','viewpoint','trail','beach','park','museum','restaurant','cave','glamping','resort','other')),
  geom geometry(Point, 4326) not null,
  elevation_m double precision,
  description text,
  factual_attrs jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  source text,
  created_at timestamptz not null default now()
);
create unique index if not exists poi_slug_uq on poi (slug);
create index if not exists poi_category_idx on poi (category);
create index if not exists poi_geom_gist on poi using gist (geom);

create table if not exists route (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references user_account(id) on delete set null,
  title text not null,
  mode text not null check (mode in ('foot','bike','car')),
  geom geometry(LineString, 4326) not null,
  distance_m double precision not null,
  ascent_m double precision not null default 0,
  descent_m double precision not null default 0,
  is_public boolean not null default true,
  is_anonymized boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists route_owner_idx on route (owner_user_id);
create index if not exists route_geom_gist on route using gist (geom);

create table if not exists route_poi (
  route_id uuid not null references route(id) on delete cascade,
  poi_id uuid not null references poi(id) on delete cascade,
  ord integer not null,
  primary key (route_id, poi_id)
);
create index if not exists route_poi_route_idx on route_poi (route_id);

create table if not exists consent (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references user_account(id) on delete cascade,
  purpose text not null check (purpose in ('data_processing','marketing','location')),
  policy_version text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  ip_at_grant text
);
create index if not exists consent_user_idx on consent (user_id);

create table if not exists review (
  id uuid primary key default gen_random_uuid(),
  poi_id uuid not null references poi(id) on delete cascade,
  author_user_id uuid references user_account(id) on delete set null,
  rating integer not null check (rating between 1 and 5),
  body text,
  gps_verified boolean not null default false,
  verification_geom geometry(Point, 4326),
  is_anonymized boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists review_poi_idx on review (poi_id);
create index if not exists review_author_idx on review (author_user_id);
