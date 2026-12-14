# Wings of Sochi: flight data and verification

The [build guide](../infra/shared/README.md#flight-build) describes how to
produce a static directory. The standalone preview, not `next dev`, serves
the game. Use `?hour=13&tier=high&meter=1` to compare daytime flights.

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
  views; the elevation profile follows the entire draft route. Air links
  can cross the planner boundary. A free start uses `at=longitude,latitude`,
  while the planner's `wp` remains `latitude,longitude` pairs.
- `A/D` turn, `Z/X` make gentle turns, `W/S` climb and dive. Mouse or touch drag also steers. Turning
  leaves the autopilot; `T` returns to the current leg. The one-shot heading
  button aims at the next beacon or Sochi. Shift or **Ускорение** increases
  airspeed; sustained boost also compresses long crossings. The HUD shows
  speed in m/s, not the accelerated map speed.
- `V` cycles the chase, first-person and panoramic cameras. `R` rolls;
  `F` chooses a manoeuvre from direction, boost and lift. `E` lands near a
  suitable summit or takes off. Look around with the steering controls.
  `J` shows local records, discoveries, panoramas and trial feathers.
  Select a discovered place to inspect it on the map.
- Hold `Q` or **Взор** to highlight updrafts, nearby places and named rivers.
  `N` toggles the radar. `[` and `]` step the local clock by half an hour.
- Space pauses, `P` saves a frame. **Слои** controls time, relief exaggeration,
  weather, visibility and quality. Changing quality restarts the same course.
  Use **Сейчас** for current Sochi time; a new flight opened after dark starts
  in daylight unless the URL specifies an hour.

## Trials and invitations

| `?trial=` | Task |
| --- | --- |
| `dance` | Chain different manoeuvres over Sirius within 4 km of the start. |
| `low` | Stay below 240 m over Dagomys for 15, 30 or 50 seconds. |
| `dive` | Dive over the sea (`S`), then pull up (`W`) below 260 m. |
| `soar` | Ride slope lift and thermals at Achishkho without flapping or boosting. |
| `round` | Hold `Z` to circle Fisht Stadium. Stay in the gold annulus (250–2600 m) below 500 m above the stadium. |
| `photo` | Approach the sea terminal and press `P` within 1.5 km, with its tower visible. Clear weather and 08:00–11:00 earn all three feathers. |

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

Building heights can be inferred from floors or type. Fisht Stadium, the
Bolshoy arena, the Olympic cauldron, the sea terminal and the Akhun tower use
custom geometry. Nearby roofs have parapets and roof equipment, limited to
one batch of 5,200 instances within 1.12 km. Regional blocks represent land use, not individual surveyed
buildings. Missing satellite pixels use land-cover and height colours.

## Runtime

- `scripts/prepare-sochi-flight.py` imports a hash-pinned local Yaraltay
  export. `sochiAir.js`, `chase.js` and `expeditions.js` connect its physics,
  rig, manoeuvres, landing, camera and trial rules to the Sochi projection.
  Altai bootstrap code and remote tile services are not used in flight.
- `relief.js` streams ring atlases. A late response cannot overwrite a reused
  slot. Failed tiles retry once, then fall back to the overview. `heightField.ts`
  and `reliefPasses.js` use matching weights, including a 2 km transition
  at the local survey boundary and a gradual fade beside missing regional tiles.
- `cdlodMesh.js` morphs a quadtree mesh. The high tier computes slope,
  eight skyline angles and lighting in moving 32 km and 224 km windows.
  `surface.js` reconstructs edges from signed distances in lossless RGBA
  `streets/` tiles: red is coast (−32 to 96 m); green and blue are roads
  and waterways (−8 to 8 m). Alpha encodes soft building contact shadows.
  At close range `streets/ways.bin` adds 45,516 OSM ways, including footpaths
  and bridges. The high tier rasterizes their 315,719 segments by neighbourhood
  into a 3,072 m moving window at 1.5 m per texel. The editor uses the same
  centre lines. Both use the signed-distance masks beyond their detail range.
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
  is composited separately. In motion, GPU load can reduce terrain resolution
  to 86%, 74% or 64% while retaining the output grid and full-size history.
  Only the viewport changes; textures and history remain allocated. Photos
  accumulate eight full-output samples at a fixed simulation time. High quality
  uses 32 × 32 live quads and 64 × 64 for photos on the same vertex grid. High-quality
  WebGL 2 uses 4× MSAA instead.
- WebGPU high uses compute culling and indirect draws for trees. WebGL 2
  and the economical tier use CPU instancing. Both tiers support the
  complete flight radius. The compact distribution has no fine regional
  elevations or regional buildings; it retains local fine elevations. The
  economical tier on a full build can still load local imagery and street
  masks in the map editor without keeping both atlases in GPU memory.
- The full build precompresses the initial binary downloads with DEFLATE,
  applying a reversible signed 16-bit delta to the DEM. Browsers without
  `DecompressionStream` use the originals. The economical tier fetches two
  half-resolution WebP overviews directly. Before code and streamed tiles,
  initial geography totals about 12.0 MB on high and 8.1 MB on low.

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
```

`--cases summit low` also works against a compact build. `--cases crossing`
flies all six beacons to Mozdok with boost, sampling peak height, clearance,
request concurrency and failed tiles. `outage` deliberately replaces one
DEM tile and initial satellite responses with HTML. `touch` emulates two
simultaneous touches on a 390 × 844 viewport using WebGL 2.
`postcard` simulates the Web Share recipient and an unavailable clipboard,
then opens the resulting URL in a fresh Chrome context. `circuit` switches
from pointer to keyboard mid-turn. Use `--shots out/checks` to save each result.

With `meter=1`, `window.flightLab` exposes the backend, current terrain,
resident and pending tiles, model, layer visibility and flight state.
Measure frame rate **during motion**: ready and paused scenes stop drawing
after streaming and lighting have settled.
