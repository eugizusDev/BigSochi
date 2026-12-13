# Sochi Flight Terrain — Phase 1 (Relief and Light) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Raise the "Крылья Сочи" terrain to Yaraltay quality: 30 m streamed relief on a CDLOD mesh, per-pixel light with mountain shadows and AO from horizon maps, real Sochi sun and sky, detail texturing, a proper sea, and a planner hillshade from the same DEM.

**Architecture:** A Python step turns Copernicus GLO-30 into terrarium PNG tiles (256², 1.5″×1″) plus a coarse 90 m `terrain.i16` from the same DEM. In the browser, pure TS modules (`apps/web/lib/flight`) do the math (height sampling, tile ring, CDLOD selection, sun/sky, detail noise); WebGL2 modules in `prototypes/polet` stream tiles into a toroidal 8×8 ring texture, derive normals and 8-direction horizon maps on the GPU, and shade the CDLOD mesh with a GLSL3 port of Yaraltay's surface, water and atmosphere functions.

**Tech Stack:** three r185 (WebGLRenderer, ShaderMaterial GLSL3), TypeScript 5 + vitest, Python 3.13 (numpy, scipy, Pillow, tifffile, imagecodecs, pytest) in `out/venv`.

**Spec:** `docs/superpowers/specs/2026-12-13-sochi-flight-terrain-design.md`

## Global Constraints

- WebGL2 only; workspace three r185; no new npm dependencies; `prototypes/polet` stays plain ES modules.
- Scene units km; +X east, +Y up, +Z south; `widthKm = 1.4*111.32*cos(43.7°)`, `depthKm = 0.8*111.132` (as in `terrain.js`).
- Region lon 39.0–40.4, lat 43.3–44.1. Fine grid: 2400 samples/deg lon, 3600 samples/deg lat, 3361×2881 samples, tiles 256², 14×12 tiles. Coarse grid: 1200 samples/deg both axes, 1681×961 (`terrain.i16`, unchanged format).
- `map.ground(x, z)` returns unexaggerated km and must match the GPU height function (same per-tap residency rule).
- Release budget: `polet/` total ≤ 34.5 MB (baseline 9.5 MB + 25 MB).
- Credits must include: "Copernicus DEM GLO-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA".
- English identifiers and comments; no lint disables; files < 800 lines, functions < 50 lines.
- Respect the existing `reduced` (prefers-reduced-motion) flag: no animated ripples or foam when set.

## Review Focus

1. Slow or failed tile downloads: the game stays flyable on the coarse level, with no spikes at tile edges (per-tap fallback) — pinned in Task 2 (`heightField` missing-neighbour test).
2. Vertical exaggeration ×1…×5 changed mid-flight: shadows and AO follow the scale, physics clearance matches the drawn ground — pinned in Task 2 (scale-free sampler) and checked visually in Task 8.
3. Phones (coarse pointer / ≤4 GB): ring 4×4, no texture side > 2048, no float-linear requirement — pinned in Task 6 (tier config) and Task 9 (low-tier FPS check).
4. Region edges and open sea (no fine tiles): coarse fallback without NaN, sea shading intact — pinned in Task 2 (`wantedTiles` grid-edge test) and Task 3 (patches outside bounds culled).
5. Night and twilight hours: stars, lamps and exposure stay sane, never a black frame — pinned in Task 4 (`skyState` at 23:00 test).

---

### Task 1: Relief data pipeline (GLO-30 → tiles + coarse grid)

**Files:**
- Create: `scripts/sochi-relief.py`
- Create: `scripts/tests/test_sochi_relief.py`
- Modify: `scripts/prepare-sochi-flight.py` (replace SRTM `read_tiles/build_grid/fill_voids` with a call to `sochi-relief.py`; run it after `landscape()` so `city.bin` exists)

**Interfaces:**
- Produces (files in the build output): `relief/index.json` = `{"version", "west":39.0, "north":44.1, "east":40.4, "south":43.3, "lonRate":2400, "latRate":3600, "tile":256, "cols":3361, "rows":2881, "tilesX":14, "tilesY":12, "tiles":[[tx,ty],...]}`; `relief/z0/{tx}-{ty}.png` (RGB terrarium, 256×256, edge-padded); `terrain.i16` + `terrain.json` (coarse, same schema as before plus `"source":"Copernicus GLO-30"`).
- Produces (Python functions, pure, in `sochi-relief.py`): `encode_terrarium(h: np.ndarray) -> np.ndarray[uint8 HxWx3]`, `decode_terrarium(rgb) -> np.ndarray[float32]`, `fine_lonlat(cols, rows) -> (lon[cols], lat[rows])`, `coarse_from_fine(fine: np.ndarray) -> np.ndarray[int16 961x1681]`, `debump(h, mask: np.ndarray[bool], size_px: int) -> np.ndarray`, `tile_view(h, tx, ty, tile=256) -> np.ndarray` (edge-padded), `is_sea_tile(t: np.ndarray) -> bool` (all ≤ 0.5 m).

- [ ] **Step 1: Create the venv** — `uv venv out/venv` then `uv pip install --python out/venv numpy scipy pillow tifffile imagecodecs pytest`. Expected: `out/venv/Scripts/python -c "import tifffile, imagecodecs"` exits 0.
- [ ] **Step 2: Write failing tests** in `scripts/tests/test_sochi_relief.py` (import the script via `importlib.util.spec_from_file_location`):
  - `test_terrarium_roundtrip`: heights `[-12.5, 0, 0.00390625, 1234.75, 5642.0]` survive encode→decode within 1/256 m.
  - `test_coarse_aligns_with_fine`: for a smooth synthetic plane `h = 3*x + 2*y`, `coarse_from_fine(fine)[j, i] ≈ fine[3*j, 2*i]` (atol 0.6 m); shape `(961, 1681)`.
  - `test_debump_removes_block_keeps_hill`: flat 100 m ground + 60 m 4×4-px block under mask → max ≤ 101 m; a 40-px-wide Gaussian hill (peak 300 m) outside mask unchanged.
  - `test_tile_view_pads_edge`: last tile of a 300×300 array has shape 256×256 and its padding equals the last row/column.
  - `test_sea_tile_detection`: zeros → True; zeros with one 3 m sample → False.
- [ ] **Step 3: Run** `out/venv/Scripts/python -m pytest scripts/tests -q` → FAIL (module functions missing).
- [ ] **Step 4: Implement the pure functions**; `coarse_from_fine` = Gaussian blur (σ = 0.8 px x, 1.2 px y) then sample `[::3, ::2]`; `debump` = `scipy.ndimage.grey_opening(size_px)` applied only where `mask`.
- [ ] **Step 5: Run tests** → PASS.
- [ ] **Step 6: Implement fetch + build:** `fetch_cog(name, cache) -> Path` (urllib, `Range` resume, 3 retries) for `Copernicus_DSM_COG_10_{N43_00_E039_00,N43_00_E040_00,N44_00_E039_00,N44_00_E040_00}_DEM.tif` from `https://copernicus-dem-30m.s3.amazonaws.com/<name>/<name>.tif`; read with tifffile, use ModelTiepoint/PixelScale for exact sample positions; mosaic only lat 43.3–44.1 × lon 39.0–40.4; resample lon 1″→1.5″ with `map_coordinates(order=1)` after σ=0.5 px lon blur; rasterise `city.bin` rectangles (format in `sochi-buildings.py`: `<iiHHBB` x,z m from (39.7, 43.7), w, d, height, angle·255/π) dilated by 1 px into the mask, `debump(size_px=5)`; write tiles (skip sea tiles), `index.json`, `terrain.i16`/`terrain.json`. CLI: `sochi-relief.py OUTPUT --work WORK`.
- [ ] **Step 7: Wire into `prepare-sochi-flight.py`:** delete the SRTM functions; after `landscape(output, work)` call `sochi-relief.py output --work work`; keep the final summary print (cols×rows, min..max, tiles count).
- [ ] **Step 8: Run the build data step** `out/venv/Scripts/python scripts/sochi-relief.py out/flight --work out/cache` (with `out/flight/city.bin` copied from the release baseline). Expected: `relief/z0` has 100–168 PNGs; `du -sh out/flight/relief` ≤ 16 MB; `terrain.json` cols 1681 rows 961; Fisht area max height 2800–2870 m.
- [ ] **Step 9: Commit** `feat(flight): build 30 m relief tiles and coarse grid from Copernicus GLO-30`.

### Task 2: Height sampling, tile ring, terrarium decode (pure TS)

**Files:**
- Create: `apps/web/lib/flight/grid.ts`, `apps/web/lib/flight/terrarium.ts`, `apps/web/lib/flight/heightField.ts`, `apps/web/lib/flight/ring.ts`
- Test: `apps/web/lib/flight/heightField.test.ts`, `apps/web/lib/flight/ring.test.ts`, `apps/web/lib/flight/terrarium.test.ts`

**Interfaces:**
- Produces `grid.ts`: `REGION`, `FINE = {lonRate:2400, latRate:3600, tile:256, cols:3361, rows:2881, tilesX:14, tilesY:12}`, `COARSE = {cols:1681, rows:961}`, `sceneSize(): {widthKm, depthKm}`, `fineCoord(xKm, zKm): {fx, fy}`, `coarseCoord(xKm, zKm): {cx, cy}`.
- Produces `terrarium.ts`: `decodeTerrarium(rgba: Uint8ClampedArray | Uint8Array, pixels: number): Float32Array` (metres).
- Produces `heightField.ts`: `createHeightField(coarseMetres: Int16Array | Float32Array): HeightField` with `setTile(tx, ty, metres: Float32Array): void`, `setWeight(tx, ty, w: number): void`, `dropTile(tx, ty): void`, `heightKm(xKm, zKm): number`. Rule (mirrored in GLSL, Task 6/7): bilinear over the 4 fine taps; each tap = `resident ? mix(coarseAt(tap), fine(tap), w) : coarseAt(tap)`.
- Produces `ring.ts`: `ringSlot(tx, ty, ring): number`, `wantedTiles(center: {tx, ty}, ring: number, available: ReadonlySet<string>): {tx, ty}[]` (window `center-ring/2 … center+ring/2-1`, key `"tx,ty"`, sorted by distance).

- [ ] **Step 1: Install workspace deps in the worktree** — `pnpm install --frozen-lockfile`. Expected: `apps/web/node_modules/three/package.json` exists.
- [ ] **Step 2: Write failing tests:**
  - `terrarium.test.ts` `decodes known pixels`: RGBA `[128,0,0,255]` → 0 m; `[132,210,192,255]` → 1234.75 m.
  - `heightField.test.ts` `falls back to coarse without tiles` (constant coarse 500 m → 0.5 km anywhere, including region corners); `uses resident fine tile` (fine 800 m tile at (5,5), w=1 → 0.8 km at its centre); `blends by weight` (w=0.5 → 0.65 km); `no spike at a missing neighbour` (tile (5,5) resident, (6,5) absent: sampling on the last fine column of tile 5 returns a value between coarse and fine, never 0 or NaN); `exaggeration-free` (result independent of any scale input).
  - `ring.test.ts` `slot wraps negatives` (`ringSlot(-1,0,8)===7`); `window is centred and filtered` (centre (7,6), ring 8, available all 14×12 → 64 tiles, first is (7,6)); `grid edge` (centre (0,0) → only tx,ty ≥ 0 tiles, none duplicated).
- [ ] **Step 3: Run** `pnpm --filter @bigsochi/web exec vitest run lib/flight` → FAIL.
- [ ] **Step 4: Implement** the four modules (pure, no DOM; cross-imports use `./grid.js`).
- [ ] **Step 5: Run tests** → PASS; `pnpm --filter @bigsochi/web typecheck` → 0 errors.
- [ ] **Step 6: Commit** `feat(flight): pure height sampling, tile ring and terrarium decode`.

### Task 3: CDLOD selection and morph (pure TS)

**Files:**
- Create: `apps/web/lib/flight/cdlod.ts`; Test: `apps/web/lib/flight/cdlod.test.ts`

**Interfaces:**
- Produces: `type Patch = {x, z, sizeKm, level}` (min corner, km); `type CdlodConfig = {leafKm, levels, nearKm, maxKm, maxPatches}`; `TIERS = {high: {leafKm:0.5, levels:9, nearKm:1.2, maxKm:150, maxPatches:1200}, low: {leafKm:1, levels:8, nearKm:1.6, maxKm:150, maxPatches:600}}`; `selectPatches(cfg, camera: {x, z, heightKm}, bounds: {minX, minZ, maxX, maxZ}, visible?: (p: Patch) => boolean): Patch[]` (port of Yaraltay `vle`/`ble`: distance = hypot(dx, dz, heightKm) to the patch AABB; split while `level > 0 && d <= nearKm*2^(level-1)`; drop `d > maxKm` or `!visible`; sort by distance; cap); `morphFactor(distanceKm, level, nearKm): number` = clamp((d − s·0.85)/(s·0.15), 0, 1), s = nearKm·2^level.

- [ ] **Step 1: Failing tests:** `covers bounds without overlap` (sum of patch areas within bounds == bounds area ± 1e-6 for camera in centre, high tier); `finest near camera` (patch containing camera has level 0 at heightKm 0.3); `coarse when high` (heightKm 40 → no level-0 patches); `neighbour levels differ by ≤ 1` (for all edge-adjacent pairs); `culls outside region` (camera at bounds corner: every patch intersects bounds); `respects cap` (maxPatches 50 → ≤ 50, nearest kept); `morph endpoints` (`morphFactor(0.85*s,..)=0`, `morphFactor(s,..)=1`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS + typecheck.
- [ ] **Step 5: Commit** `feat(flight): CDLOD patch selection and geomorph factor`.

### Task 4: Sun position and sky palette (pure TS)

**Files:**
- Create: `apps/web/lib/flight/sun.ts`; Test: `apps/web/lib/flight/sun.test.ts`

**Interfaces:**
- Produces: `SOCHI = {latDeg: 43.6, lonDeg: 39.73, utcOffsetH: 3}`; `solarPosition(date: Date, hourLocal: number): {elevationDeg, azimuthRad, direction: {x, y, z}}` (NOAA declination + equation of time; `azimuthRad = atan2(direction.z, direction.x)` in scene axes); `type Rgb = [number, number, number]`; `skyState(date: Date, hourLocal: number): {keyLight: {x,y,z}, sun: Rgb, sky: Rgb, zenith: Rgb, horizon: Rgb, glow: Rgb, stars: number, lamps: number, exposure: number}` — keyframes copied verbatim from Yaraltay `Pn` (at −18/−10/−4/0/5/14/55 with zenith/horizon/glow/sky/exposure) and `Fn` sun tint; intensity `2.9·Wn(14, elev)` with `Wn(e,t)= n − 0.15·sin(2πn)/(2π)`, `n = clamp(t/e)`; stars `1 − smoothstep(−14, −7, elev)`; lamps `1 − smoothstep(−6, 1, elev)`; below the horizon the key light is a dim moon (`[0.34,0.45,0.7]·0.23`, azimuth + π, elevation 40°).

- [ ] **Step 1: Failing tests:** `summer solstice noon` (2026-06-21, hour of max elevation → 69.5°–70.2°, direction.y > 0.93); `winter solstice noon` (2026-12-21 → 22.5°–23.4°); `solar noon near 12:21` (2026-03-20 max elevation between 12:05 and 12:35 local); `sunrise east, sunset west` (direction.x < 0 at 07:00 and > 0 at 18:00 in June); `night is lit softly` (2026-12-13 23:00: stars 1, lamps 1, exposure 2.3, keyLight.y > 0, finite colours); `twilight interpolates` (elevation −4…0 gives glow between keyframes).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS + typecheck.
- [ ] **Step 5: Commit** `feat(flight): Sochi sun position and Yaraltay sky palette`.

### Task 5: Detail texture (pure TS)

**Files:**
- Create: `apps/web/lib/flight/detail.ts`; Test: `apps/web/lib/flight/detail.test.ts`

**Interfaces:**
- Produces: `detailTexture(size: number): Uint8Array` (RGBA, port of Yaraltay `detailWorker`: R = contrast(fbm(24, 4 oct, seed 7)), G = ridged fbm(10, 5 oct, seed 31), B = worley(26 cells, seed 53), A = contrast(fbm(5, 5 oct, seed 91)); hash `imul(x,374761393)+imul(y,668265263)+imul(seed,0x7fffffff)`; quintic fade; lattice wraps mod frequency so the texture tiles).

- [ ] **Step 1: Failing tests:** `deterministic` (two calls equal); `tileable` (for every channel the mean |t(size−1, y) − t(0, y)| ≤ 2 × mean |t(x, y) − t(x+1, y)|); `uses full range` (each channel min < 40, max > 215 for size 256).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS + typecheck.
- [ ] **Step 5: Commit** `feat(flight): tileable terrain detail texture`.

### Task 6: Relief streaming and GPU-derived normals/horizon

**Files:**
- Create: `apps/web/prototypes/polet/relief.js` (tile queue, decode, ring upload, residency fade, CPU sampler feed), `apps/web/prototypes/polet/reliefPasses.js` (GLSL3 passes)
- Modify: `apps/web/prototypes/polet/terrain.js` (`map.ground` = `heightField.heightKm`; expose `map.heights` = heightField; delete `meshTile`/`terrainTiles`), `scripts/prepare-sochi-flight.py` (transpile every `lib/flight/*.ts` without tests next to `airway.js`; add their names to `version_app`), `apps/web/prototypes/polet/flight.js` (debug params + meter)

**Interfaces:**
- Consumes: Task 1 files; Task 2 `createHeightField`, `decodeTerrarium`, `ringSlot`, `wantedTiles`, `fineCoord`, `FINE`, `COARSE`.
- Produces `relief.js`: `createRelief(renderer, map, tier: 'high'|'low')` → `{ring: 8|4, textures: {coarseHeight, coarseNormal, coarseHorizon: [a, b], ringHeight, ringNormal, ringHorizon: [a, b]}, slots: Float32Array /* ring*ring*4: tx, ty, weight, 0 */, update(xKm: number, zKm: number, dt: number): void, stats(): {resident, pending, failed}}`. Ring textures: height R32F (ring·256)², normal RGBA8 linear (ring·256)², horizon 2×RGBA8 linear (ring·128)²; coarse: height R32F 1681×961, normal RGBA8, horizon 2×RGBA8 841×481. Horizon texel = angle/(π/2) per direction i, direction (cos 2πi/8, sin 2πi/8) in (x east, z south); fine rays `1.5·1.16^n` samples (n < 30), coarse rays n < 40; slope uses km distances (anisotropic spacing) at scale 1.
- Produces `reliefPasses.js`: `HEIGHT_GLSL` (shared GLSL `float heightKm(vec2 xz)` implementing the Task 2 rule with `uniform vec4 uSlots[64]`), `createNormalPass(...)`, `createHorizonPass(...)`, `runPass(renderer, material, target, x, y, w, h)`.
- Produces `flight.js` debug: `?at=lng,lat&heading=deg&agl=km&hour=h&meter=1&tier=high|low&wire=1` → start pose / hour / forced quality tier / wireframe terrain; `window.flightLab = {fps, patches, resident, pending}` updated every second; meter overlay text "fps · tiles". Tier default: `low` when `(pointer:coarse)` or `deviceMemory ≤ 4` or `hardwareConcurrency ≤ 4` (same rule as today's `constrained`), else `high`.

- [ ] **Step 1: Implement** the modules; tile requests max 4 in flight, nearest first, retry once, failures counted and left on coarse; weight fades 0→1 over 0.6 s; on each arrival rerun normal + horizon passes for the 3×3 slot block; coarse passes once at start.
- [ ] **Step 2: Build** `out/venv/Scripts/python scripts/prepare-sochi-flight.py out/flight --work out/cache` → exit 0, prints tile count.
- [ ] **Step 3: Verify in browser** (launch config `polet-new`, port 3102, dir `out/flight`): `?trip=ridge&meter=1` → after 8 s `window.flightLab.resident ≥ 40` (high tier), `failed == 0`, no console errors; `?at=40.2065,43.6797&agl=0.3&meter=1` → `map.ground` under the eagle equals the GPU-drawn ground (eagle never clips while flying the `ridge` trip on autopilot for 60 s).
- [ ] **Step 4: Commit** `feat(flight): stream relief tiles into a ring and derive light on the GPU`.

### Task 7: CDLOD terrain mesh and surface shader

**Files:**
- Create: `apps/web/prototypes/polet/cdlodMesh.js`, `apps/web/prototypes/polet/surface.js`
- Modify: `apps/web/prototypes/polet/landscape.js` (replace `terrainTiles` + `terrainShader` with the new mesh/material; keep labels, guidance, city, eagle)

**Interfaces:**
- Consumes: Task 3 `selectPatches`, `TIERS`; Task 5 `detailTexture`; Task 6 `createRelief`, `HEIGHT_GLSL`.
- Produces `cdlodMesh.js`: `createTerrainMesh(relief, material, tier)` → `{mesh, update(camera: THREE.PerspectiveCamera, scale: number): number /* patch count */}` — 33×33 grid, instanced attribute `patch` vec4 (x, z, sizeKm, level), frustum test on patch AABB with height range `[0, 3.2·scale]`.
- Produces `surface.js`: `createSurfaceMaterial(relief, map, shared)` → `THREE.ShaderMaterial` (GLSL3). Vertex: morph (GLSL mirror of `morphFactor`), `heightKm` × `uScale`. Fragment, port of Yaraltay `Nle`/`kle`: normal from ring/coarse normal (weight blend); detail at 0.057/0.228/0.912 km (fine fades 0.25→1.6 km, middle 0.7→5.2 km) → tilt, gravel, shade; classes: forest (photo greenness × darkness), rock (1 − n.y > 0.45 or grey photo above 1.8 km), snow (> 2.4 km, n.y > 0.6, bright photo), alpine meadow (> 1.9 km); roads/rivers from `layers.webp` G/B as today; light = `max(dot(n, sun), 0) · horizonShadow · (1 − reliefOff)` with horizon shadow `smoothstep(h−0.022, h+0.022, sunElev)` where `h = atan(uScale·tan(angle))` interpolated by sun azimuth, AO = mean(1 − sin h); colour = albedo·(sun·light + sky·(0.25 + 0.75·AO)) + lamps glow on roads at night; then aerial perspective/haze from `sky.js` `ATMOSPHERE_GLSL`.
- Sea (inside the same fragment shader when `layers.r > 0.15`), port of Yaraltay `Ale`: ripple normal from detail gradient at 0.048 km moving with `uClock` (frozen when reduced), Fresnel `pow(1 − max(dot(n, v), 0), 5)·0.9 + 0.04` to sky colour, glint `pow(max(dot(reflect(−v, n), sun), 0), 220)·5`, depth colour shallow `vec3(0.05,0.2,0.2)` → deep from `layers.r`, foam band `layers.r ∈ [0.43, 0.52]` with detail noise.

- [ ] **Step 1: Implement**; surface select (`satellite`/`schematic`/`terrain`) keeps today's three looks via the albedo blend weights.
- [ ] **Step 2: Build and verify:** `?trip=ridge&meter=1` and `?trip=shore&meter=1` load with no console errors; `?at=40.2065,43.6797&heading=60&agl=0.35&hour=18.5` shows long east-side shadows; a wireframe debug toggle `?wire=1` shows no cracks between patches while flying 30 s; sea shows glint toward the sun and foam at the shore.
- [ ] **Step 3: Commit** `feat(flight): CDLOD terrain with Yaraltay-style surface and sea shading`.

### Task 8: Sky, sun control and lighting of the rest of the scene

**Files:**
- Create: `apps/web/prototypes/polet/sky.js`
- Modify: `apps/web/prototypes/polet/landscape.js` (sky dome, tone mapping `NeutralToneMapping` with `exposure` from `skyState`, sun/hemisphere lights for buildings and eagle from `skyState`, guidance/beacon materials `toneMapped: false`), `apps/web/prototypes/polet/index.html` (time-of-day slider + "Сейчас" button, credits line for Copernicus DEM), `apps/web/prototypes/polet/flight.js` (`options.hour` = number; "Сейчас" uses current Sochi time), `apps/web/prototypes/polet/flight.css` (slider)

**Interfaces:**
- Consumes: Task 4 `skyState`.
- Produces `sky.js`: `ATMOSPHERE_GLSL` (port of Yaraltay `hK` sky colour, `gK` aerial perspective in km — density `(exp(−h/2.6)·0.75+0.25)/60 · (5·fog + 1)` per km beyond 0.4 km, fade to sky 100→150 km —, `_K` valley haze with ceiling 0.45 km and scale height mix(0.085, 0.33, fog)); `createSky(shared)` → mesh; `applySky(shared, state, weather: 'clear'|'mist'|'fog')` writes uniforms (fog 0 / 0.35 / 1).

- [ ] **Step 1: Implement**; slider range 0–24 step 0.25, default = current Sochi hour; keyboard `[`/`]` ±0.5 h (as in Yaraltay).
- [ ] **Step 2: Verify:** hours 05:30, 12:00, 19:00, 23:00 on `?trip=gardens` — no black frame, stars only at night, lamps on roads at night; exaggeration ×1/×5 on `?trip=ridge` changes shadow length; buildings lit consistently with the terrain.
- [ ] **Step 3: Commit** `feat(flight): real Sochi sun, Yaraltay sky palette and time-of-day control`.

### Task 9: Planner hillshade, docs, budget and final verification

**Files:**
- Modify: `apps/web/public/map/ridge.webp` (regenerated), `infra/shared/README.md` (flight build: venv, Copernicus cache, relief step), `docs/superpowers/specs/2026-12-13-sochi-flight-terrain-design.md` (status: implemented, measured numbers)

- [ ] **Step 1: Regenerate** `out/venv/Scripts/python scripts/sochi-layers.py out/flight` (planner mode) → new `ridge.webp`; open it: ridgelines visibly sharper than the committed version.
- [ ] **Step 2: Budget:** `du -sb out/flight` ≤ 34.5 MB (excluding nothing); list the top 10 files.
- [ ] **Step 3: Performance:** measure `window.flightLab.fps` after 20 s autopilot on `?trip=ridge` at 1280×760 for baseline (port 3101) and new (port 3102, high tier) → new ≥ 50 or ≥ baseline; with `?tier=low` (forces low tier) ≥ baseline.
- [ ] **Step 4: Regression:** all 5 trips (`shore`, `gardens`, `ridge`, `south`, `north`) start, run autopilot to the first beacon, and the editor ("Карта") opens; no console errors.
- [ ] **Step 5: Before/after screenshots** from each trip start (ports 3101 vs 3102) saved to the scratchpad and shown to the owner.
- [ ] **Step 6: Tests:** `pnpm --filter @bigsochi/web test`, `pnpm --filter @bigsochi/web typecheck`, `out/venv/Scripts/python -m pytest scripts/tests -q` → all green.
- [ ] **Step 7: Fresh-context review** of the branch diff (code-reviewer agent); fix CRITICAL/HIGH.
- [ ] **Step 8: Commit** `docs(flight): relief build, planner hillshade and phase-1 measurements`.
