-- 0003_gem_index: spatial index tuned for the gem-near-route query
-- (findGemsNearRoute in packages/db/src/highlights.ts).
--
-- Why a geography GIST instead of relying on the existing geometry GIST
-- (poi_geom_gist from 0000_init.sql):
--   ST_DWithin on ::geography converts the geometry column at query time.
--   PostgreSQL cannot use a plain geometry index for a geography predicate
--   because the casts happen after planning: the planner sees `f(col)` and
--   falls back to a sequential scan. A GIST index built directly on the
--   geography expression lets the planner push the radius filter into the
--   index scan, which is the only way to avoid a full-table read.
--
-- Why a partial index (tier='gem' AND status='published'):
--   Gems are a small minority of POIs (editorial policy keeps them rare so
--   they stay "hidden"). Filtering to only the rows this query ever reads
--   shrinks the index by roughly 95 %, making it fit in shared_buffers and
--   keeping index lookups fast even as the poi table grows.

create index if not exists poi_gem_geog_gist
  on poi using gist (cast(geom as geography))
  where tier = 'gem' and status = 'published';
