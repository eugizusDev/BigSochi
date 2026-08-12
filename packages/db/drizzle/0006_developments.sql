-- Developers and developments: the "застройщики" map layer.
--
-- WHY THIS MIGRATION EXISTS
-- The map so far carries one kind of point: a POI (waterfall, restaurant,
-- viewpoint). Market research on Greater Sochi development
-- (data/developments.source.json) introduces a second kind that answers a
-- different question - where capital is being built, by whom, at what price
-- floor, under which buyer protections.
--
-- DESIGN CHOICES
-- 1. NOT a POI category. A development carries price bands, a delivery date,
--    214-ФЗ escrow status, a hotel operator and a developer relation. Pushing
--    those into poi.factual_attrs would drop every type and constraint, and
--    every query would degrade to JSONB probing. Two tables, real columns.
-- 2. Two tables, not one. Developer contacts, track record and office location
--    are shared by all of that company's projects and change independently of
--    them; denormalising would rewrite N project rows to correct one phone.
-- 3. geo_precision is NOT NULL on development. Coordinates come from Nominatim
--    (scripts/geocode-developments.mjs), and a street-level hit is a weaker
--    claim than a building hit. Recording which one it was lets the UI say so.
--    A nullable column would let an unrecorded precision render as confidence.
-- 4. Money as bigint in whole rubles. Never float: 6,6 млн must be exactly
--    6600000. int8 rather than int4 so a lot priced past 2,1 млрд does not
--    silently overflow the column.
-- 5. status TEXT + CHECK, matching poi.status (0000_init.sql) rather than a PG
--    enum, so adding a state later is an ALTER of the constraint, not of a type.
-- 6. ON DELETE RESTRICT from development to developer. Deleting a company that
--    still has live projects should fail loudly, not cascade them away.

begin;

-- ---------------------------------------------------------------------------
-- developer
-- ---------------------------------------------------------------------------
create table if not exists developer (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  legal_name text,
  scale text not null default 'local',
  office_address text,
  office_geom geometry(Point, 4326),
  geo_precision text,
  phones jsonb not null default '[]'::jsonb,
  email text,
  website text,
  projects_delivered integer,
  built_area_m2 double precision,
  experience_years integer,
  founded_year integer,
  erz_rating double precision,
  description text,
  status text not null default 'draft',
  source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint developer_scale_valid check (scale in ('federal', 'local', 'boutique')),
  constraint developer_status_valid check (status in ('draft', 'published', 'archived')),
  constraint developer_geo_precision_valid
    check (geo_precision is null or geo_precision in ('exact', 'street')),
  constraint developer_phones_is_array check (jsonb_typeof(phones) = 'array'),
  constraint developer_erz_rating_range
    check (erz_rating is null or (erz_rating >= 0 and erz_rating <= 5))
);

create unique index if not exists developer_slug_key on developer (slug);
create index if not exists developer_status_idx on developer (status);
-- Partial: rows without an office coordinate are common and must not bloat the
-- spatial index or be visited by a bbox scan.
create index if not exists developer_office_geom_idx
  on developer using gist (office_geom)
  where office_geom is not null;

drop trigger if exists developer_set_updated_at on developer;
create trigger developer_set_updated_at
  before update on developer
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- development
-- ---------------------------------------------------------------------------
create table if not exists development (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  developer_id uuid not null references developer (id) on delete restrict,
  property_class text not null,
  property_type text not null,
  district text not null,
  locality text,
  address text not null,
  geom geometry(Point, 4326) not null,
  geo_precision text not null default 'street',
  price_from_rub bigint,
  price_to_rub bigint,
  price_per_m2_from_rub bigint,
  area_min_m2 double precision,
  area_max_m2 double precision,
  buildings_count integer,
  floors_max integer,
  units_count integer,
  readiness_percent integer,
  deadline text,
  is_completed boolean not null default false,
  escrow_214 boolean not null default false,
  star_rating integer,
  hotel_operator text,
  expected_yield_percent double precision,
  amenities jsonb not null default '[]'::jsonb,
  description text,
  photos jsonb not null default '[]'::jsonb,
  website text,
  sales_phone text,
  sales_address text,
  data_note text,
  status text not null default 'draft',
  source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint development_class_valid
    check (property_class in ('comfort', 'business', 'premium', 'elite', 'luxury')),
  constraint development_type_valid
    check (property_type in ('apartment', 'apart_hotel', 'hotel', 'townhouse')),
  constraint development_district_valid
    check (district in ('Центральный', 'Хостинский', 'Адлерский', 'Лазаревский', 'Сириус')),
  constraint development_status_valid check (status in ('draft', 'published', 'archived')),
  constraint development_geo_precision_valid check (geo_precision in ('exact', 'street')),
  constraint development_amenities_is_array check (jsonb_typeof(amenities) = 'array'),
  constraint development_photos_is_array check (jsonb_typeof(photos) = 'array'),
  constraint development_star_rating_range
    check (star_rating is null or (star_rating >= 1 and star_rating <= 5)),
  constraint development_readiness_range
    check (readiness_percent is null or (readiness_percent >= 0 and readiness_percent <= 100)),
  -- Prices are non-negative and ordered. A "from" above a "to" is a data-entry
  -- error that would otherwise render as an empty or inverted price band.
  constraint development_price_from_nonneg
    check (price_from_rub is null or price_from_rub >= 0),
  constraint development_price_to_nonneg
    check (price_to_rub is null or price_to_rub >= 0),
  constraint development_price_band_ordered
    check (price_from_rub is null or price_to_rub is null or price_from_rub <= price_to_rub),
  constraint development_area_band_ordered
    check (area_min_m2 is null or area_max_m2 is null or area_min_m2 <= area_max_m2)
);

create unique index if not exists development_slug_key on development (slug);
create index if not exists development_developer_idx on development (developer_id);
create index if not exists development_class_idx on development (property_class);
create index if not exists development_district_idx on development (district);
create index if not exists development_status_idx on development (status);
create index if not exists development_geom_idx on development using gist (geom);
-- Covers the catalogue's default ordering (cheapest first among published rows)
-- without a sort step.
create index if not exists development_published_price_idx
  on development (price_from_rub)
  where status = 'published';

drop trigger if exists development_set_updated_at on development;
create trigger development_set_updated_at
  before update on development
  for each row execute function set_updated_at();

commit;
