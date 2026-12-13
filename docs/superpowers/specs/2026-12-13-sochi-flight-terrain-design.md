# Sochi flight terrain upgrade — design (phase 1: relief and light)

Status: approved in chat on 2026-12-13 (scope "Рельеф и свет", budget "до +25 МБ",
work on top of the `release/2026-12-13` snapshot).

## Intent

"Крылья Сочи" (`apps/web/prototypes/polet`, published at sochi.domavoice.ru/polet/)
already flies the golden eagle over Greater Sochi, but the terrain reads as smooth
plastic up close: one 90 m SRTM grid with two detail steps, per-vertex light, a single
28 m photo, no shadows from mountains, a noisy sea and four fixed sky presets. The
owner wants the terrain map raised to the level of the new Yaraltay flight engine
(`C:/ProjectAI/Yaraltay`, minified build `main-ClFzOMvC.js`), reusing its proven
techniques on Sochi data.

## Goals (phase 1)

1. Relief at ~30 m: Copernicus GLO-30 DEM, streamed as tiles around the eagle, with a
   coarse whole-region level for the horizon and for the first frame.
2. CDLOD terrain mesh with geomorphing (Yaraltay `iQ`: leaf patch, levels, near range).
3. Light like Yaraltay: per-pixel normals, ambient occlusion and mountain shadows from
   8-direction horizon maps (algorithm of Yaraltay `paintWorker`), real sun position for
   Sochi by date and hour, sky palette by sun altitude (Yaraltay `Pn`/`Fn` keyframes),
   aerial perspective and valley haze (Yaraltay `hK`/`gK`/`_K`).
4. Surface detail: tileable detail texture (Yaraltay `detailWorker`) at 57/228/912 m,
   surface classes (forest, rock, snow, alpine meadow, town) from photo, height, slope.
5. Sea: ripples, Fresnel sky reflection, sun glint, shore foam, depth colour.
6. Planner hillshade (`apps/web/public/map/ridge.webp`) rebuilt from the same DEM.

## Non-goals (later phases)

Forests and palms, 10 m imagery and tiled photo, roofs and night windows, cable cars,
landmarks, cloud shadows from weather, WebGPU. Flight physics, missions, routes,
planner behaviour and the published site pipeline stay as they are.

## Anti-goals

- The game must not get heavier to start: first frame from data already shipped today.
- No visible cracks, spikes or popping when tiles stream in or the network is slow.
- No regression on phones: if the high tier cannot hold frame rate, the low tier must
  look at least as good as today.
- No dependency on third-party servers at runtime (tiles are self-hosted).

## Constraints

- WebGL2 + GLSL3 on the workspace three r185; no new npm dependencies; plain ES modules
  in `prototypes/polet` (no bundler). Pure logic lives in `apps/web/lib/flight/*.ts`,
  unit-tested with vitest and transpiled into the game like `lib/airway.ts`.
- Scene units are kilometres; +X east, +Y up, +Z south; `map.ground(x, z)` returns
  unexaggerated km and must equal what the GPU draws at that point.
- Region lon 39.0–40.4, lat 43.3–44.1 (same as `airway.ts`).
- Added release bytes ≤ 25 MB over the 9.5 MB baseline `polet/`.
- Copernicus DEM attribution in the in-game credits; Sentinel-2 attribution kept.
- Build stays one command: `scripts/prepare-sochi-flight.py OUTPUT --work CACHE`.

## Decisions (owner's and mine)

- Owner: phase scope, data budget, snapshot branch.
- Mine: stay on WebGL2 (porting Yaraltay algorithms and parameters, not its minified
  TSL code); GLO-30 grid at 1.5″ lon × 1″ lat (33.5 × 30.9 m), 256² tiles, terrarium PNG;
  the coarse 90 m `terrain.i16` regenerated from GLO-30 so both levels share one source;
  normals and horizon maps derived on the GPU from heights (no extra downloads); urban
  building bumps of the DSM flattened under OSM footprints; imagery tiling moved to
  phase 2 to keep phase 1 focused.

## Left to the builder

Exact shader constants beyond those ported from Yaraltay, tile request ordering details,
UI copy for the time-of-day control, quality-tier thresholds within the frame budget.
