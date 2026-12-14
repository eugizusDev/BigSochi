# Wings of Sochi: flight data and verification

The [build guide](../infra/shared/README.md#flight-build) describes how to
produce a static directory. The standalone preview, not `next dev`, serves
the game. Use `?hour=13&weather=clear&tier=high&meter=1` to compare daytime flights.

## Flying

- **Вылеты** contains eight routes, free flight from the current position
  and six manual trials. `?trip=caucasus`, `?trip=strait` and `?trip=pontus`
  reach Mozdok, Kerch and Trabzon respectively. After passing a beacon on
  a preset route, resume that leg from **Журнал** or **Вылеты**. The browser
  saves the checkpoint, elapsed time and score locally.
- **Карта** (`M`): click or search to add up to ten points. A single point
  starts a free flight. Drag the letter badges to move points. Zoom with
  the wheel, two fingers or the buttons below the map. **Где беркут**
  centres the map on the bird. **Рельеф** shows height contours on close
  views. One pin reports terrain height above sea level and the minimum
  start above ground. On a route the blue profile follows the DEM and the
  ochre line shows the minimum flight height, not the autopilot path. Air links
  can cross the planner boundary. A free start uses `at=longitude,latitude`,
  while the planner's `wp` remains `latitude,longitude` pairs.
- In free flight, `agl` is requested clearance in km. The floor is 55 m over
  the local survey, rising smoothly to 85 m through its outer 2 km. Routes
  and trials keep a 120 m minimum. Buildings and rising ground can push the
  bird higher. A summit approach and takeoff use the landing rig.
- `A/D` turn, `Z/X` make gentle turns, `W/S` climb and dive. Mouse or touch
  drag also steers. Turning or changing height takes over from the autopilot
  and resets travel to ×1. `T` returns to the current leg. The one-shot heading
  button aims at the next beacon or Sochi.
- `Shift` or **Быстрее** changes airspeed. `G` or **≫ ×1** cycles travel
  time through ×8, ×32 and ×1. It eases back to normal on approach and
  accelerates again after the ring. The stopwatch and route records count
  simulated flight seconds. Estimates
  use 140 m/s cruise speed and allow for both ramps around each ring,
  before boost, manoeuvres and repeat approaches. Trials always run at ×1.
- Enter a ring from the gold line side. Passing through the opening scores
  100 points, or 150 within half the radius. A reverse pass, flying above the
  rim or merely getting close earns nothing. The autopilot turns back for
  another approach after a miss.
- `V` cycles the chase, first-person and panoramic cameras. `R` rolls;
  `F` chooses a manoeuvre from direction, boost and lift. `E` lands near a
  suitable summit or takes off. Look around with the steering controls.
  `J` shows local records, discoveries, panoramas and trial feathers.
  Select a discovered place to inspect it on the map.
- Hold `Q` or **Зрение** to highlight updrafts, services, places and named rivers.
  `N` toggles the radar. `[` and `]` step the local clock by half an hour.
- Space pauses; `P` opens the viewfinder. The flight freezes while you drag
  the camera, zoom with two fingers or buttons, and optionally hide the bird.
  The shutter creates a JPEG locally; a download link remains available when
  a WebView blocks automatic downloads. The photo trial scores the actual
  framed view, not the original flight camera. Closing resumes only a flight
  that was running before the viewfinder opened.
  Click the clock for time, relief exaggeration, weather, visibility and quality.
  Changing quality restarts the same course.
  Use **Сейчас** for current Sochi time; a new flight opened after dark starts
  in daylight unless the URL specifies an hour.
- On desktop, the compass, gauges and route controls are at the top. Photos,
  journal and map are under the radar at bottom right. On touch screens the
  radar moves to the upper left. Drag the left joystick or the sky to steer;
  its named direction buttons also support keyboard and switch access. Use
  the right thumb for **Зрение**, **Быстрее** or **Фигура** (hold for the
  boosted variant). The clock is next to the help button. The landing prompt
  appears in range. The game prevents document overscroll on the flight and
  photo surfaces while allowing map and dialog scrolling. A browser page
  cannot disable a messenger or operating system's native sheet gestures.

## Weather and exploration

The sky advances one local hour per minute of active play, even during fast
travel. Pausing freezes both daylight and weather. Moving the slider, pressing
`[` / `]`, choosing **Сейчас** or specifying `?hour=13` fixes the hour. Use
`?hour=17&cycle=1` to start the cycle at a given time. `weather=auto` blends
between clear, overcast, rain, haze and fog. Each front holds for 35 seconds
and blends for 40. `clear`, `clouds`, `rain`, `mist` and `fog` select fixed
conditions. Wind changes ridge lift and the direction of rain in the view;
cloud cover and rain attenuate thermals. Trials start in fixed clear weather
by default.

Open **Карта → Атлас** or **Журнал → Атлас Кавказа**. The bright parts of the
map show explored territory. The regular editor remains fully visible when
you switch back. Search by name, category or discovery status. Selecting a
label or list entry centres the map; only **Маршрут сюда** replaces the
draft with a flight from the bird to that place. For a place already within
120 m, **Взлететь здесь** prepares a free start.

| Action | Territory radius | Place discovery radius |
| --- | ---: | ---: |
| Fly past | 3 km | 820 m |
| Hold **Зрение** (`Q`) | 6 km | 1.8 km |
| Survey all 12 sectors from a summit | 12 km | 3 km |

`bigsochi:flight:caucasus:1` stores visited IDs and a bit per projected 1 km²
cell in an 864 × 864 grid. Repeated visits count once. Discoveries from the
existing landmark journal are recognised. If the regional list fails to load,
the bundled landmarks still work and previously visited IDs are retained.

### Eagle sight

Sight blends in or out over 0.35 s of active play (instant with reduced motion).
The terrain cools and distant haze decreases. White lights give distances to
unvisited features within 10 km. Gold lights identify known ones within 15 km.
Named rivers appear within 5 km and 20° of the heading. Up to five thermals
within 4 km get rings; the nearest one is labelled. The geographic lookup
runs four times a second and the camera projects the marks every frame.

Fly over a settlement and hold sight for 1.2 s, without fast-travel credit.
Releasing pauses the scan; leaving its radius plus 600 m or entering another
settlement resets it. A completed scan records the settlement and all its
mapped services. Individual services can also be spotted in flight: up to eight
labels from the nearest 60 in the field of view within 3.5 km, after terrain checks.
`surveyed` and `noticed` are independent of simple visits and stored alongside
the exploration grid. **Журнал → Атлас районов** groups counts by district
and opens surveyed places on the map. **Карта → Атлас → Обследованные**
filters the list. An absent map feature does not imply an absent service.

## Trials and invitations

| `?trial=` | Task |
| --- | --- |
| `dance` | Chain different manoeuvres over Sirius within 4 km of the start. |
| `low` | Stay below 240 m over Dagomys for 15, 30 or 50 seconds. |
| `dive` | Dive over the sea (`S`), then pull up (`W`) below 260 m. |
| `soar` | Ride slope lift and thermals at Achishkho without flapping or boosting. |
| `round` | Hold `Z` to circle Fisht Stadium. Stay in the gold annulus (250–2600 m) below 500 m above the stadium. |
| `photo` | Approach the sea terminal, open `P` and press the shutter within 1.5 km, with its tower visible in the framed view. Clear weather and 08:00–11:00 earn all three feathers. |

**Вылет дня** rotates at midnight in Sochi (UTC+3) regardless of the simulated
sky. A successful flight counts once per day; retries can improve the score.
**Поделиться** on pause or **Бросить вызов** at the finish creates a local
JPEG for Web Share, download or copying the flight link. In free flight the
link carries the current position, heading and clearance; routes and trials
restart from their own start. `beat=1..3` is a target, never an award. The
recipient's device selects its own renderer and quality.

## Coverage

The flight boundary is a 400 km great-circle radius about 39.73° E, 43.6° N.
The map uses a local east/south projection in kilometres. Display exaggeration
does not change physical heights. The surrounding overview extends past the
boundary so the horizon stays visible during the automatic turn home.

| Layer | Greater Sochi (39–40.4° E, 43.3–44.1° N) | Regional flight |
| --- | --- | --- |
| Ground | Copernicus GLO-30, 108 land tiles, ~34 × 31 m; planner grid 1681 × 961 | GLO-90, 1122 land tiles, ~67 × 93 m at Sochi; overview 1800 × 1650 |
| Colour | 2025 Sentinel-2 L2A, 10 m source, 108 detail tiles | 2021 WorldCover Sentinel-2 RGBNIR composites, ~27 × 37 m, 1122 tiles |
| Features | OSM coastline, roads, 191 named rivers, 1,291 water polygons and 520 distinct piers and breakwaters in the extract; 115,164 building proxies, with 9,584 detailed outlines in high quality | WorldCover vegetation and water; representative buildings generated in confirmed built-up pixels |

Building heights use `height`, then `building:levels` × 3.2 m, then a type
estimate. Of the 115,164 local records, 27,488 have a classified facade,
3,927 have an explicit or inferred roof type, 680 have a roof colour and 237
have a facade colour. Unknown finishes are generated. Regional blocks
represent land use, not individual surveyed buildings. Missing satellite
pixels use land-cover and height colours.

The high tier adds 18,445 OSM parcels, including 1,742 surface lots, 1,839
outdoor pools, 151 tennis courts and 148 football pitches. The outer Olympic
Park boundary describes a paved precinct; lawns and groves inside it override
that default. The editor and flight share the polygons and 5,460 planting
sites: 1,728 individual trees and 3,732 stems spaced about 7.5 m along 312
tree rows. Mapped stems have priority. Most heights and species are estimates;
unlabelled palm rows are confined to the coastal lowlands. Forest outside
the surveyed plantings is inferred from land cover, imagery, height and slope.

The sea terminal, Sochi railway station, MoreMall, Akhun tower, Sirius Arena,
Iceberg and Shayba are modelled in [Sculta](https://github.com/wrong-nebula/sculta).
MoreMall and the three rink outlines and heights come from OSM; the station
uses mapped component footprints, a 55 m spire and photographic architectural
references. These are game-optimised interpretations, not photogrammetry.
Fisht Stadium, the Bolshoy dome and the cauldron and fountain use dedicated
procedural meshes. Small craft, cars, balconies and palms use four more
Sculta meshes with instancing. The positions of boats and cars are
illustrative, fitted to mapped piers and parking areas. The checked-in
`scenery.bin` is 287,884 bytes and requires no generator at runtime. If it
cannot be decoded, the game retains procedural landmarks and ordinary rink
extrusions. Station wings and spire have separate flight-clearance envelopes.

The local railway layer uses 1,012 OSM `railway=rail` ways in the approximate
Greater Sochi corridor. Three illustrative train patterns call at 38 distinct
named stops (40 stop entries, counting Adler in each pattern):
Magri–Psou, Adler–Rosa Khutor, and Adler–the airport. Trains dwell for
25 seconds and depart at roughly 1.5–3 minute intervals on the simulation
clock. This separate clock starts at the selected sky hour, advances in real
flight time and pauses with the game; it does not follow the accelerated
24-minute day/night cycle. It can be reset by changing the sky hour. None of
these timings represents real railway operations.

**Железная дорога** in the clock settings controls rails and trains independently
of ordinary roads, and the same setting is available as **Ж/д слой** on the
map. The map shows stations and moving train markers from the same route
positions as the 3D scene; broken outlines indicate tunnels. Opening the map
starts a separate ×20 preview from the current train time (paused by default
when reduced motion is requested). **Пауза поездов** freezes this preview;
it never advances the paused flight's clock. In active flight, the mini-map
and 3D scene use the flight clock instead. Electrification and service-track
tags affect the presentation; catenary supports are illustrative, not mapped
pole locations.

This is an initial visual simulation, not a signalling or dispatch system:
service is currently in the listed directions only, and shared track conflicts
are not modelled. Tunnels hide tracks and trains in the 3D view; on the map
they use dashed outlines. Bridge heights are approximated over the DEM. The
geometry and schedule are optional: if
`railways.json` cannot be read, the rest of the flight remains usable. Rebuild
the data from the same local OSM extract with `scripts/sochi-railways.py`.

The [regional gazetteer](../apps/web/prototypes/polet/atlas.json) contains
15,549 named OpenStreetMap features from the southern and North Caucasus
federal districts and Georgia. Together with 24 additional flight landmarks
the atlas lists 4,876 settlements, 8,831 sights and 1,866 infrastructure
features. Coverage elsewhere in the 400 km disc is limited to the built-in
landmarks. The [build guide](../infra/shared/README.md#flight-build) explains
how to refresh the ODbL extract.

The [survey layer](../apps/web/prototypes/polet/survey.json) covers 4,871 of the
settlements and coastal neighbourhoods with 51,237 nearby OSM features in 17
categories and samples for 1,451 river names. Six centres with no boundary in
the extracts are explicitly grouped under **Район не указан**. Counts reflect
the nearest settlement's search radius, not municipal inventories.

## Runtime

- `scripts/prepare-sochi-flight.py` imports a hash-pinned local Yaraltay
  export. `sochiAir.js`, `chase.js` and `expeditions.js` connect its physics,
  rig, manoeuvres, landing, camera and trial rules to the Sochi projection.
  Altai bootstrap code and remote tile services are not used in flight.
- `navigation.ts` steers through the same aerodynamic integrator as manual
  flight, sampling terrain 350, 800, 1,400 and 2,400 m ahead. Fast travel
  subdivides elapsed time into steps of at most 25 ms. Each step intersects
  the fixed inbound plane of the next ring and interpolates both lateral
  and vertical offsets. The mesh and collision test share an 80–150 m
  opening radius. Regional routes cap gate clearance at 800 m to leave
  room for Elbrus under the flight ceiling. The chase camera limits how
  far the terrain beyond a valley gate can raise it on final approach.
  When the rim fills the frame, both guided views track the opening.
- `clearance.ts` indexes oriented envelopes in 128 m cells, tests the entire
  substep with 6 m of lateral margin and looks 220 m ahead for roofs. It
  reserves 14 m above the envelope and samples rising terrain 16–170 m
  ahead in free flight. Scale affects the rendered foundation, never the
  height of a building or the DEM used by thermals. The terminal has separate
  wings, a tower and a 71.1 m spire: `agl=.055` at its centre results in
  85.1 m clearance above ground. Cold starts, terrain updates, the editor,
  camera and landing-site checks share the obstacle index.
- `relief.js` streams ring atlases. A late response cannot overwrite a reused
  slot. Failed tiles retry once, then fall back to the overview. `heightField.ts`
  and `reliefPasses.js` use matching weights, including a 2 km transition
  at the local survey boundary and a gradual fade beside missing regional tiles.
  Empty GPU tile atlases have no full-sized CPU mirror. Three colour-ring
  slot tables use uniform arrays, leaving room under the 16 sampled-texture
  limit. The two ground materials share a texture array with separate mipmaps.
  For four samples inside the same fully resident tile, the CPU interpolates
  the fine grid directly; partially faded tiles, missing neighbours and seams
  still use the per-tap coarse fallback. Building-neighbourhood radii use
  squared distance comparisons instead of square roots.
- `cdlodMesh.js` morphs a quadtree mesh. The high tier computes slope,
  eight skyline angles and lighting in moving 32 km and 224 km windows.
  `surface.js` reconstructs edges from signed distances in lossless RGBA
  `streets/` tiles: red is coast (−32 to 96 m); green and blue are roads
  and waterways (−8 to 8 m). Alpha encodes soft building contact shadows.
  At close range `streets/ways.bin` adds 45,526 OSM ways, including 1,448
  marked as bridges and 10 motor or karting track ways. The high tier
  rasterizes their 316,346 segments into a 3,072 m moving window at 1 m
  per texel. `width`, `lanes` and `oneway` guide road widths and markings.
  Bridge decks, railings and supports interpolate the bank elevations; spans
  are approximate. The editor uses the same centre lines. Both use the
  signed-distance masks beyond their detail range.
  Offshore DSM artefacts are removed before both DEM levels are derived.
  Each regional `satellite/` pixel also carries fractional water coverage
  from four land-cover samples. Rebuild each set with its manifest.
- The radar reuses the loaded terrain, imagery and masks. The editor uses
  a worker to load tiles under its own viewport, sharing the four-request
  budget. Contours follow the source DEM across tile edges at 500 m and,
  at closer zoom, 100 m intervals. The chart and the 3D route share label
  collision checks. The current leg ends at the centre of its ring.
- High-quality WebGPU reprojects eight jitter positions using camera and
  depth history, with local contrast bounds and contact shading. The eagle
  is composited separately in flight. During landing `perch.js` moves the rig
  into the terrain scene. The orbit, rock and mid-point of the two foot bones
  share a world-space anchor; the same depth buffer handles terrain occlusion.
  In motion, GPU load can reduce terrain resolution
  to 86%, 74% or 64% while retaining the output grid and full-size history.
  Only the viewport changes; textures and history remain allocated. Photos
  accumulate eight full-output samples at a fixed simulation time. High quality
  uses 32 × 32 live quads and 64 × 64 for photos on the same vertex grid. High-quality
  WebGL 2 uses 4× MSAA instead. Both high-quality paths use a hardware
  2×2 depth comparison for the city shadow map, without a second set of
  shadow samples for each terrain fragment.
- `district.bin` (`BS02`) keys building finishes to the **row order** of
  `city.bin`, followed by plantings and quarter-metre parcel polygons. It is
  optional and only fetched on high. A second 3,072 m window at 1.5 m per
  texel carries land uses and root clearance. Nearby parapets and equipment
  use at most 5,200 instances within 1.12 km. Balconies have a separate
  budget of 1,152 within 620 m of the camera.
- WebGPU high uses compute culling and indirect draws for 7.5 m near and
  18 m distant forest cells. Terrain and canopy share a height-dependent
  scattering model, with denser mist near the valley floor. Night road
  lighting samples world-locked patches within the road mask, fading
  to their average in the distance. WebGL 2
  and the economical tier use CPU instancing. Both tiers support the
  complete flight radius. The compact distribution has no fine regional
  elevations or regional buildings; it retains local fine elevations. The
  economical tier on a full build can still load local imagery and street
  masks in the map editor without keeping both atlases in GPU memory.
- The full build precompresses the initial binary downloads with DEFLATE,
  applying a reversible signed 16-bit delta to the DEM. Browsers without
  `DecompressionStream` use the originals. The economical tier fetches two
  half-resolution WebP overviews directly. Before code and streamed tiles,
  initial geography and scenery total about 13.9 MB on high and 9.1 MB on low, plus
  the parallel atlas request (1.14 MB JSON, about 356 kB with gzip).
  The independently versioned `survey.bin` (1.35 MB, DEFLATE) loads at low
  priority. Flight and basic sight work if this optional request fails.

## Checks

Run from the root with build dependencies installed. The browser tests need
Playwright for Python, installed Chrome and a running **full** static build.

```powershell
pnpm --filter @bigsochi/web test
pnpm --filter @bigsochi/web typecheck
pnpm exec eslint apps/web/lib/flight apps/web/lib/airway.ts apps/web/prototypes/polet
python -m pip install pytest playwright
python -m pytest scripts/tests -q
python -X utf8 scripts/flight-smoke.py http://127.0.0.1:3001/ --shots out/checks
python -X utf8 scripts/flight-mobile-smoke.py http://127.0.0.1:3001/ --shots out/checks/mobile
python -X utf8 scripts/flight-mobile-bench.py http://127.0.0.1:3001/ out/checks/mobile-bench
node --experimental-default-type=module scripts/flight-landmarks-smoke.mjs out/flight-landmarks
node --experimental-default-type=module scripts/flight-railway-smoke.mjs out/flight-landmarks
python -X utf8 scripts/flight-railway-browser-smoke.py http://127.0.0.1:3001/
python -X utf8 scripts/flight-railway-browser-smoke.py http://127.0.0.1:3001/ --backend webgpu
python -X utf8 scripts/flight-railway-mobile-smoke.py http://127.0.0.1:3001/
```

The full suite has 24 scenarios, using a fresh context per case and restarting
Chrome after six cases to bound GPU retention. `--cases lowpass highrise avenues`
checks a low start at the spire at four relief scales, a forced dive towards a
96 m apartment block and the WebGL 2 planting layer and map.
The separate mobile check exercises five viewport sizes, two-finger boost,
joystick cancellation and keyboard access, dialog scrolling, and photo drag,
pinch, pause and JPEG export. The mobile benchmark runs one emulated viewport
at a time on the host hardware; it is not a physical-phone measurement.
The landmark check uses a built standalone directory and tests loaded and
missing meshes, the station and mall envelopes, OSM proxy replacement and
atlas categories.
The railway checks exercise mapped routes, station dwell and departure,
bridge/tunnel/electrification tags, independently controlled roads and rails,
map-to-scene synchronization, preview pause, five emulated map sizes, reduced
motion, and graceful operation when the optional data is absent.
`--cases summit low` also works against a compact build. `--cases crossing`
flies all six beacons to Mozdok at ×32 with boost, sampling peak height,
clearance, daylight, weather, explored area, request concurrency and failed
tiles. `approach` checks visibility on the descent into Krasnaya Polyana,
the departure speed and four central hits with boost held. `navigation`
checks a missed gate, a repeat approach, manual takeover and boost
distance. `discovery` reloads the survey, searches all
categories and launches a route from the atlas. `ledge` turns through 360°,
changes pitch, relief scale and camera, and saves a photo. `sight` checks
partial scans, labels, persistence and the district-to-map link. `climate` checks the pause
and manual-time controls. `outage` deliberately replaces one
DEM tile, the survey, Sculta library and initial satellite responses with HTML. `touch` emulates two
simultaneous touches on a 390 × 844 viewport using WebGL 2.
`postcard` simulates the Web Share recipient and an unavailable clipboard,
then opens the resulting URL in a fresh Chrome context. `circuit` switches
from pointer to keyboard mid-turn. Use `--shots out/checks` to save each result.

With `meter=1`, `window.flightLab` exposes the backend, current terrain,
resident and pending tiles, model, layer visibility and flight state.
`roofMarginM` is null outside an indexed obstacle; `ground` and `agl` are in
km. `sculptures` lists decoded assemblies, while `streetTrees`, `palms`,
`cars`, `boats`, `balconies` and `bridgeSpans` count the active batches.
Measure frame rate **during motion**: ready and paused scenes stop drawing
after streaming and lighting have settled.
