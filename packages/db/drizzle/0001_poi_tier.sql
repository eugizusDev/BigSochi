-- 0001_poi_tier: marker hierarchy for the map (docs/design/02 section 4).
-- Which places survive zooming out is an editorial call about the destination,
-- so it is stored with the POI rather than derived in the client.
alter table poi
  add column if not exists tier text not null default 'standard';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'poi_tier_check'
  ) then
    alter table poi
      add constraint poi_tier_check check (tier in ('anchor', 'standard', 'gem'));
  end if;
end $$;

-- Partial index: anchor and gem tiers are queried on their own for the
-- always-visible and pulsing marker layers; 'standard' is the bulk default.
create index if not exists poi_tier_idx on poi (tier) where tier <> 'standard';
