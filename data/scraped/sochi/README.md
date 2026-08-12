# Scraped Sochi tourism data

Structured extract of Sochi hiking routes, track geometry and points of interest,
prepared for ingestion into the BigSochi catalogue and route planner.

**Headline numbers:** 104 routes · 36 365 3D track points · 75 POIs with
coordinates · 38 trailheads · 1052 km of trail · 51 664 m of cumulative ascent.

## How this was collected

Three passes, each cheaper and more reliable than the last:

1. **Outdooractive** listing pages render server-side, so a plain fetch returns
   complete markup. Gave 32 tour records across 5 activity categories.
2. **Komoot discover** is a client-rendered SPA whose router blocks direct
   `?pageNumber=N` navigation, so only page 1 (12 of 104) was reachable by
   scraping. The user supplied the full 104-row export as CSV, which replaced
   that dead end entirely.
3. **Komoot public HAL API** — discovered by reading the hydration payload
   embedded in a tour page, which contains its own API href. This is the source
   of everything valuable: full geometry, surfaces, difficulty and POI
   coordinates. `Accept: application/hal+json` is mandatory; the default Accept
   header returns HTTP 406.

```
GET /v007/discover_tours/{id}?_embedded=coordinates,way_types,surfaces,directions
GET /v007/smart_tours/{id}
GET /v007/highlights/{id}
     host: api.komoot.de
```

## Folder layout

```
raw/                                  Provenance - unmodified captures
  sochi_hikes_104.csv                 Source CSV export (104 routes)
  komoot-api/                         179 cached API responses (tour-*.json, highlight-*.json)
  outdooractive-travelguide.md        Prose + POI list + category link table
  komoot-page-01.txt                  Raw body text of the discover SPA page

parsed/                               Structured, ready to consume
  komoot-routes.json                  104 routes, straight from the CSV
  komoot-routes-enriched.json         104 routes + API data (see schema below)
  komoot-tracks.geojson               104 LineStrings with elevation, 36 365 points
  komoot-highlights.geojson           75 POI Points with coordinates + categories
  komoot-pois.json                    143 POI names with route frequency
  komoot-trailheads.json              38 start points with centroid coordinates
  komoot-stats.json                   Aggregate statistics
  outdooractive-hikes.json            10 hikes
  outdooractive-mountain-hikes.json   6 mountain hikes
  outdooractive-mountain-biking.json  10 MTB trails
  outdooractive-backcountry-skiing.json 6 ski routes
  outdooractive-crags.json            Adler Rocks (26 climbing routes)
  pois-index.json                     Cross-source named POI index
  graphhopper-coverage.json           Per-track verdict from the GraphHopper cross-check

parsed/ru/                            Russian-language view (see "Russification")
  komoot-routes.ru.json               104 routes, Russian titles + labels
  komoot-highlights.ru.geojson        75 POIs, Russian names
  komoot-tracks.ru.geojson            104 tracks, Russian titles
  komoot-trailheads.ru.json           38 trailheads, Russian names

screenshots/
  komoot-01-initial.png               Render verification
```

## Schemas

### komoot-tracks.geojson
`FeatureCollection` of `LineString`. Positions are `[lng, lat, elevation_m]` -
GeoJSON order, so this drops straight into MapLibre, PostGIS or GraphHopper
without a transform. Properties: `id`, `name`, `sport`, `distance_m`,
`duration_s`, `elevation_up_m`, `elevation_down_m`, `difficulty`, `rating`, `url`.

Track density ranges 41 to 896 points per route (mean ~350).

### komoot-highlights.geojson
`FeatureCollection` of `Point`, sorted by how many routes use each POI.

A highlight is either a **point** (a spot) or a **segment** (a stretch of trail
carrying `distance_m` and its own ascent). For a segment the geometry is the
midpoint and the full extent is kept under `properties.segment`. Keying only on
the point form would silently drop 8 of the 75.

Categories present: waterfall (20), viewpoint (9), historical_site (5),
natural_monument (5), bridge (5), river (4), trail (3), forest (3),
other_man_made (3), cave (2), beach (2), canyon (2), lake (2), facilities (2),
man_made_monument (2), plus single summit / gorge / mountain_pass / hut /
settlement / unknown.

Only 6 of 75 carry a Russian name in `name_ru`; komoot auto-translates most
labels and the original is not always retained. The CSV's POI column preserves
more Russian forms - cross-reference `komoot-pois.json` when a Russian label
matters.

### komoot-routes-enriched.json
CSV fields plus, per route:

| Field | Meaning |
|---|---|
| `distance_m`, `duration_s`, `elevation_up_m`, `elevation_down_m` | Full-precision API values; supersede the rounded CSV figures |
| `start_point` | `{lat, lng, alt}` - includes altitude, which the CSV lacks |
| `elevation_profile` | `{min_m, max_m, range_m}` derived from the track |
| `difficulty_detail` | `{grade, technical, fitness}` - komoot's t1..t5 / c1..c5 scales |
| `surfaces[]` | `{type, fraction, metres}` - asphalt / gravel / paved / unpaved / concrete / unknown |
| `way_types[]` | `{type, fraction, metres}` - hiking_path / way / footway / street / minor_road |
| `restrictions[]` | `{from_index, to_index, reason}` access limits along the track |
| `highlight_refs[]` | `{id, kind, index}` linking into the highlights layer |
| `track_point_count`, `visitors`, `rating_score`, `verified`, `map_image` | |

**`restrictions` is worth calling out for the planner:** 8 of the 104 routes
cross ground marked `CUSTOMERS` (customers-only). A route can be legal end to
end and still pass through somewhere a stranger cannot walk.

## Catalogue ingestion

`scripts/ingest-komoot-pois.mjs` loads the highlights into the `poi` table.
Dry run by default; `--apply` writes.

Result: **49 of 75 inserted** (33 published, 16 draft), 19 skipped as already in
the catalogue, 2 as duplicates within the batch, 5 blocked by an existing slug.

The hard part is not insertion - the catalogue already held 2 563 OSM POIs, so
most of these places were already known. Three rules do the work:

- **Proximity plus category.** An existing POI within 150 m whose category is
  compatible is the same place. Category is not optional: the OSM node nearest
  to "Prometheus Statue" is a restaurant 4 m away, and nearest to "Fisht
  Shelter" is a climbers' memorial. Distance alone says duplicate; it is wrong.
- **Generic labels are stored as `draft`.** "Родник", "Водопад в Сочинском
  нацпарке" and friends are real geography but not catalogue-grade - published,
  they put a dozen identically labelled pins on the public map. Draft keeps them
  available to editors and to route enrichment without polluting the map.
- **`tier` stays `standard`.** Deriving `gem` from route frequency is backwards:
  a waypoint on thirteen routes is popular, and `gem` means the deliberately
  promoted lesser-known place. Promotion stays an editorial decision.

Everything written carries `source = 'komoot'`, so the whole batch is one
`delete from poi where source = 'komoot'` away from being reverted.

**Known false skip:** "Дача Успенского (1884)" was dropped as a duplicate of the
OSM node "Конь в пальто" 20 m away, which OSM files under `museum`. It is a
genuine historical dacha and can be added by hand.

## GraphHopper coverage cross-check

`scripts/verify-tracks-graphhopper.mjs` asks our own routing engine to reproduce
each of the 104 recorded tracks, then compares length and shape. Every track is
a path that demonstrably exists on the ground, so a failure is a statement about
OUR graph, not about the data.

| Verdict | Count | Meaning |
|---|---|---|
| `match` | 40 | GraphHopper reproduces the trail |
| `near` | 40 | Finds a path, deviates locally |
| `detour` | 20 | Trail effectively missing from the graph |
| `unroutable` | 4 | No route at all |

Median length error 19.3 %, median offset 40 m.

Two findings worth acting on:

1. **Fisht (updated 2026-08-11).** Originally all four Fisht tracks failed with
   "Cannot find point" - the trails were absent from the graph. The diagnosis
   went three layers deep: the extract already CONTAINED the trails (60k nodes
   in the probe window); the real killer was GraphHopper's subnetwork removal -
   the ~330-edge Fisht trail cluster has no continuous OSM link to the coastal
   network, and `prepare.min_network_size: 200` deleted it as an island. Fixes
   applied: extract widened north to 44.35 (Adygea approaches), and
   `prepare.min_network_size: 10` in services/graphhopper/config.yml. Points at
   Fisht now snap and route locally; the four LONG loops still fail, now with
   "Connection between locations not found" - their via-points land in OSM
   components that are genuinely not connected by mapped trails. That is an
   OpenStreetMap data gap, not a config problem; the counter stays 4 but the
   failure is honest now.
2. **The high alpine terrain above Красная Поляна is the weakest coverage.**
   The worst offsets - 1 000 to 1 600 m - cluster on Аибга, Чара and Цирк 1/2.
   That is the product's flagship region, and it is where the planner will most
   often route a user around a trail that exists.

## Product integration (starter routes)

`scripts/ingest-komoot-starter-routes.mjs` (dry run by default, `--apply`
writes) turns the dataset into product content:

- **104 rows in `starter_route`**, slugs `komoot-<id>`, Russian titles, Russian
  data-derived summaries, waypoints resampled from the real GPS track to <= 10
  points (the `/api/routing` request cap).
- **Publish/draft follows the coverage verdict**: `match`/`near` publish (80),
  `detour`/`unroutable` stay draft (24) - the planner never advertises a route
  it would visibly reroute. Re-running the verifier and then this script
  promotes routes automatically as graph coverage improves.
- **Positions start at 100** so the 15 hand-curated starter routes keep the top
  of /routes.
- **42 komoot POIs got `related_route_ids` backfilled** from each route's
  highlight refs, so POI pages cross-link the published routes through them.

## Brightdata capture (outdooractive deep pages)

`raw/brightdata/` holds Bright Data `scrape_as_markdown` captures (2026-08-11):
the travel guide, the map URL (confirmed: 5 KB WebGL shell, nothing to parse),
the category listings, and 10 POI detail pages. Derived:

- `parsed/outdooractive-pois.geojson` - 10 named POIs WITH coordinates (read
  from each page's explicit "Coordinates:" block) and restored Russian names.
- `parsed/outdooractive-tour-links.json` - 33 unique tour ids (17 hiking,
  10 MTB, 6 mountain-hike), 7 more than the earlier WebFetch pass saw.
- "Show all" links on category pages lead to NEIGHBOURING regions
  (Апшеронский, Мостовской, ...), not to hidden Sochi pagination - the Sochi
  catalogue on outdooractive is fully harvested.

## Russification

`scripts/russify-sochi-data.mjs` writes `parsed/ru/`, and
`scripts/lib/sochi-ru.mjs` holds the name tables.

These are **restorations, not translations**: komoot machine-translates
user-submitted Russian labels for its international UI, so "Agura Waterfalls" is
a round trip of "Агурские водопады" and the English is the derived form.

Name priority:

1. A toponym already verified in the catalogue, found by spatial proximity -
   komoot's "Efremov's Viewpoint" sits 16 m from the OSM node "Кругозор
   Ефремова", and OSM wins because that is what the signage says.
2. The established Russian name where unambiguous (Тисо-самшитовая роща,
   Сочинский дендрарий, Фишт-Оштеновский перевал).
3. A descriptive Russian rendering for genuinely generic labels.

Anything unmapped falls through to the English original rather than to a
machine transliteration - a wrong Russian name is worse than a visibly foreign
one, because it looks authoritative.

Coverage: **104/104 route titles and 75/75 POI names** contain no latin text.
English is kept alongside as `title_en` / `name_en`; it is the join key back to
the source. Difficulty grades, surfaces, way types and durations are localised
too ("2 ч 33 мин", "горная тропа", "гравий").

## Reproducing

```bash
# 1. CSV -> routes / POIs / trailheads / stats
node scripts/parse-sochi-hikes.mjs [csv-path] [out-dir]

# 2. API enrichment: geometry, surfaces, difficulty, POI coordinates
node scripts/fetch-komoot-tours.mjs

# 3. Russian layers -> parsed/ru/
node scripts/russify-sochi-data.mjs

# 4. Load POIs into the catalogue (dry run first - it prints the full plan)
node scripts/ingest-komoot-pois.mjs
node scripts/ingest-komoot-pois.mjs --apply

# 5. Cross-check tracks against the local GraphHopper
node scripts/verify-tracks-graphhopper.mjs
```

The second script caches every response under `raw/komoot-api/` and skips what
it already has, so a re-run costs nothing and a partial run resumes cleanly.
It throttles to 4 concurrent requests with a 120 ms gap and retries with
exponential backoff.

## Known gaps

- **Outdooractive category pages show only their top 10.** The full catalogue
  sits behind a "show all" link that was not followed. Outdooractive tour IDs
  are recorded, so per-tour detail can be fetched later the same way.
- **Outdooractive POIs have no coordinates.** Only the Komoot layer is geocoded.
  Names overlap heavily (Agura Waterfalls, Akhun Tower, Orekhovsky Waterfall),
  so most could be matched against the Komoot highlights by name.
- **The `#area=` outdooractive map URL was not scraped** - it is a client-only
  WebGL viewer with no server-rendered content to read.
- **Komoot ratings skew high** (52 of 104 rated, mostly 4.5-5.0). Discover
  surfaces popular tours first; this is a curation artefact, not the true
  distribution.

## Licensing

Komoot and Outdooractive tour and highlight content is **user-generated** and
subject to each platform's terms. Collected here for internal analysis and
route-network research. Do not redistribute verbatim, and do not present
scraped descriptions as BigSochi's own editorial content. Coordinates and
elevation derive from OpenStreetMap and public DEM data.
