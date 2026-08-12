-- POI photos: each poi row can now carry a gallery of {url, caption?, credit?}
-- objects. Stored as JSONB (single column) rather than a normalised child table
-- because photos are read as a whole with their poi and never queried by field.
-- If per-photo revisions or per-photo metadata become important, split then.
--
-- The check constraint guards only the coarse shape (JSON array). Item-level
-- validation is enforced at write time by zod in the admin action - the DB
-- must not accept anything less structured than "an array", but it also does
-- not need to know what a photo looks like.

begin;

alter table poi
  add column if not exists photos jsonb not null default '[]'::jsonb;

alter table poi
  add constraint poi_photos_is_array check (jsonb_typeof(photos) = 'array');

-- Curated linkage from a POI to zero-or-more starter_route rows. Stored as a
-- JSONB array of uuid strings rather than a FK-enforced join table because:
--   (a) it is a one-shot admin selection, not a hot-path relation;
--   (b) starter_route ids may disappear when a route is deleted - the app
--       resolves ids to routes at read time and drops missing ones, treating
--       a stale id as a soft link rather than a hard integrity violation.
-- The `route_poi` table (schema/route-poi.ts) exists for a separate feature
-- (user-built routes on /route) and is intentionally NOT reused here.
alter table poi
  add column if not exists related_route_ids jsonb not null default '[]'::jsonb;

alter table poi
  add constraint poi_related_route_ids_is_array check (jsonb_typeof(related_route_ids) = 'array');

commit;
