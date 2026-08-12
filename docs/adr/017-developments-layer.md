# ADR-017: Developments ("застройщики") as a separate map layer, not a POI category

- Status: Accepted
- Date: 2026-08-11
- Reversibility: costly (schema + seeded data), easy (visual treatment)

## Context

Market research on Greater Sochi new-build development
(`data/developments.source.json`, extracted from a 2026-08 report) covers 16
developers and 27 projects with addresses, price floors, unit-area bands,
delivery dates, 214-ФЗ escrow status and hotel operators.

The map already renders one kind of point: a POI (waterfall, restaurant,
viewpoint). The obvious cheap move was to add a `newbuild` POI category and push
everything else into `poi.factual_attrs`.

Two problems with that:

1. **It answers a different question.** A POI answers "where should I go". A
   development answers "where is capital being built, by whom, at what entry
   price, under which buyer protections". Users triage them on disjoint fields.
2. **`factual_attrs` is a JSONB bag.** Price, class, escrow status and the
   developer relation would lose every type and constraint the catalogue relies
   on. Sorting by price would become JSONB probing; a typo in a class name would
   never be caught.

The research also ships **addresses, not coordinates** - so a geocoding step was
unavoidable regardless of the modelling choice.

## Decision

### 1. Two new tables, real columns

`developer` and `development` (migration `0006_developments.sql`), with CHECK
constraints on class, type, district, status and price ordering. `development`
references `developer` with `ON DELETE RESTRICT`: deleting a company that still
has live projects should fail loudly, not cascade them away.

Money is `bigint` in whole rubles. Never float - 6,6 млн must be exactly
`6600000`. `int8` rather than `int4` so a lot priced past 2,1 млрд does not
silently overflow.

### 2. Coordinates are geocoded, and their precision is recorded

`scripts/geocode-developments.mjs` resolves every address through Nominatim,
bounded to the Greater Sochi envelope (`bounded=1` - without it "улица Ленина"
resolves to whichever Lenin street OSM ranks highest worldwide). Results are
written to a generated sidecar, `data/developments.geocoded.json`, keyed by slug
and cached so a re-run does not replay ~43 requests against a rate-limited public
service.

Current run: **42 of 43 exact (building-level), 6 street-level, 0 failed.**

Every record carries `geo_precision` (`exact` | `street`), NOT NULL. This is the
core honesty guarantee of the layer: a street-level pin is a weaker claim than a
building hit, and it is drawn at 72% opacity, badged `~ координата` on its card,
and captioned in its popup. A nullable column would let an unrecorded precision
render as confidence.

Hand-placing coordinates in the source file was rejected outright: it bakes in
invented precision nobody can audit later. The sidecar is generated and
traceable to OSM object ids; the source file stays human-auditable.

### 3. Source conflicts are surfaced, not silently resolved

`data_note` carries contradictions from the research to the user. Example:
Alean Resort Montvert is listed under Дагомыс in the report's summary table,
under Лазаревский район in its prose, while the developer's legal name (АО СЗ
Якорная Щель) points at Якорная Щель. The pin uses Якорная Щель and says so.
A caveat the reader can see beats a coordinate that is quietly wrong.

### 4. A visually disjoint layer

| | POI | Development |
| --- | --- | --- |
| Shape | rounded square | circular pin with a tail |
| Palette | cool (teal / sky / slate) | warm value ramp (violet -> bronze) |
| Colour encodes | category | price class |
| Glyph encodes | category | property type |
| Cluster breakpoint | z10 | z12 |

The silhouettes differ at every zoom, including sizes where the glyph is no
longer legible. The warm ramp appears nowhere else in the product. A user
glancing at the map can tell "place to visit" from "building under construction"
without a legend.

Developments cluster at z12 rather than z10 because they concentrate on a few
streets - Курортный проспект alone carries several - so they must separate while
the user is still looking at the whole city.

### 5. Opt-in on the planner, default on its own page

`/developments` is the layer's home: map plus filters (class, district, escrow)
plus card dossiers, with hover linking card to pin both ways.

On `/plan` the layer is **off by default** behind a toggle. The planner's job is
routing between places; new-build projects are a separate concern the user opts
into and must never compete with POIs for attention unasked.

## Consequences

- Adding a development field is a migration, not a JSON key. That is the point.
- The 20 class x type icons are rasterized per style (~0,7 MB of texture), paid
  once and re-registered after a basemap switch, since `setStyle` wipes images.
- Filtering is in-memory in the API handler. The published set is ~30 rows and
  the map reads it whole anyway. Revisit past a few hundred rows.
- Refreshing the catalogue is: edit the source JSON ->
  `node scripts/geocode-developments.mjs` ->
  `pnpm --filter @bigsochi/db exec tsx scripts/seed-developments.ts`. The seed
  upserts on slug, so it is idempotent.
- Two write paths now exist and must not fight: the seed (bulk, idempotent,
  `source = 'research:…'`) and the admin cabinet (`/admin/developments`,
  `/admin/developers`, `source = 'admin'` on insert). `updateDevelopment` does
  NOT touch `source`, so editing a research row keeps its provenance. Re-running
  the seed WILL overwrite admin edits to a row whose slug it owns - the seed is
  a catalogue reload, not a merge.
- The admin edits money in **millions** (`6.6`) while the column stores whole
  rubles. Both directions round-trip losslessly, verified against a saved row;
  the conversion is `Math.round(mln * 1e6)` on the way in for the IEEE-754
  reason above.
- Deleting a developer is blocked while it has projects (FK RESTRICT). The
  editor counts them up front and disables the button, so the block is visible
  before the click rather than surfacing as a Postgres constraint name.

## Traps worth remembering

### React 19 resets an uncontrolled form after its action settles

`<form action={fn}>` with `useActionState` resets every uncontrolled field once
the action returns - **including when it returns a validation error**. On a
thirty-field editor that means the user's entire input vanishes behind the error
message they were meant to act on.

The fix, applied in both editors here: the action echoes the submitted `FormData`
back in its state, and every `defaultValue` reads that echo before falling back
to the stored row.

`<select>` needs one extra step. React applies `defaultValue` to a select by
setting the `selected` attribute at MOUNT; changing `defaultValue` on a later
render does not move an uncontrolled select. So each select carries
`key={\`field-${resolvedDefault}\`}`, which remounts it exactly when its default
changes. Without the key, text fields survive a failed save but every dropdown
silently snaps back to its default - the worst kind of half-fix, because it
looks like it works.

The same pattern exists in `PoiEditor`, `ArticleEditor` and `RouteEditor`; they
have fewer fields, so the loss is smaller, but it is the same bug.

### MapLibre silently drops a symbol layer with a bad icon-size

`icon-size` expressions MUST have the zoom `interpolate` as the **outermost**
function. MapLibre silently drops a symbol layer whose size nests a zoom
expression inside a data `case` - `addLayer` neither throws nor logs, and no
icons ever render. The hover bump therefore lives inside each zoom stop, in both
`poiLayers.ts` and `developmentLayers.ts`. Verified live via
`queryRenderedFeatures` rather than by eye, because "layer present" and "layer
painting" are different things.
