-- 0002_place_search: trigram search over POIs and OSM-derived named places.
-- pg_trgm is already installed (infra/db/init/01-postgis.sql). The GIN index
-- lets Postgres evaluate the % operator and similarity() without a seq scan,
-- which matters once the places table grows to tens of thousands of rows.

-- OSM-derived named places extracted via osmium-tool (see docs/adr for the
-- in-house geocoding decision; Photon requires 64 GB RAM, Nominatim adds a
-- dedicated container - both rejected for this 3.8 GB host).
create table if not exists place (
  id bigserial primary key,
  -- Display name (from OSM 'name' tag). Never null: unnamed nodes are excluded
  -- during ETL (osmium tags-filter n/name=*).
  name text not null,
  -- Russian name kept separately so we can query each column with its own index
  -- and avoid cross-language similarity noise.
  name_ru text,
  -- OSM feature type: the value of the first matched tag (place, amenity,
  -- tourism, natural, leisure) - used by the UI to show a category badge.
  kind text,
  -- PostGIS point (WGS84). GIST index below handles any spatial join the
  -- RouteExplorer might add later (e.g. "find places near my waypoint").
  geom geometry(Point, 4326) not null
);

-- GIST for spatial queries (distance sort, bbox filter).
create index if not exists place_geom_gist on place using gist (geom);

-- GIN trigram indexes: one per name column so Postgres can choose the cheapest
-- plan for queries that only bind one language.
-- lower() is applied at query time (not index time) because Postgres's GIN
-- trgm index already normalises case internally for the % operator.
create index if not exists place_name_trgm  on place using gin (name  gin_trgm_ops);
create index if not exists place_name_ru_trgm on place using gin (name_ru gin_trgm_ops);

-- Trigram index on the poi.name column so POI search goes through the same
-- fast path without a seq scan over the (eventually large) poi table.
create index if not exists poi_name_trgm on poi using gin (name gin_trgm_ops);
