# BigSochi on REG.RU

The public site at `https://sochi.domavoice.ru` serves Next.js HTML and RSC
snapshots through `index.php`. PHP 8.4 with `mbstring` handles search, routing,
reachability and suggestions. The flight game runs entirely in the browser,
using the same routing endpoint for road trips. Editorial changes require a
fresh snapshot. Keep the workstation, database, admin cabinet and build cache
outside the public directory.

## Flight build

Run from the repository root with `pnpm install` completed, Python 3.13,
`infra/data/osm/sochi.osm.pbf` and the provided Yaraltay export in a sibling
`Yaraltay` directory (also discovered
above Git worktrees), or pass `--engine PATH_TO_YARALTAY`. The importer checks
the SHA-256 of `flight/assets/main-ClFzOMvC.js` and `models/eagle.glb` before
use. The game loads the procedural eagle by default. Credits and the licence
of the fallback model are in the in-game help.

```powershell
python -m pip install numpy scipy Pillow osmium tifffile imagecodecs pyproj
python scripts/prepare-sochi-flight.py out/flight --work out/cache
python -m http.server 3001 --bind 127.0.0.1 --directory out/flight
```

Use localhost or HTTPS for WebGPU. On unsupported devices Three.js falls back
to WebGL 2. Open `http://127.0.0.1:3001/` for eight routes, six trials and
the air editor. To start anywhere, choose **Карта → 400 км → Очистить**,
pick a point and press **Взлететь здесь**. The built-in place list works in
the static build. Other searches, road routing and the planner require the
full site at the same origin. Regional routes use air travel.

| URL query | Preview |
| --- | --- |
| `?trip=caucasus&hour=13` | Fly via Elbrus to Mozdok. `G` twice selects ×32; Shift controls boost. |
| `?trip=ridge&hour=17&cycle=1&weather=auto` | Start at 17:00 with changing light and weather. Open **Карта → Атлас** to explore. |
| `?trip=free&at=39.955,43.3945&heading=7&agl=.125&hour=13` | Olympic Park, longitude then latitude, heading in degrees and clearance in km. |
| `?at=39.7144,43.5793&heading=61&agl=.12&scale=1&camera=eye&tier=high&hour=13` | Marina, terminal and city skyline. |
| `?at=39.95274,43.39819&heading=38&agl=.12&scale=1&camera=eye&tier=high&hour=13` | Fisht Stadium and the paved precinct. |
| `?at=39.97460,43.39308&heading=37&agl=.055&scale=1&camera=eye&tier=high&hour=13` | 55 m low pass over the coastal plantings. |
| `?at=42.448,43.285&heading=352&agl=.45&hour=15` | Approach Elbrus in free flight. |
| `?at=40.19,43.67&heading=86&agl=.29&hour=13` | Fly over Krasnaya Polyana, hold `Q` for 1.2 s, and inspect the district journal (`J`). |
| `?at=40.110036,43.734284&heading=125&agl=.15&hour=13` | Start near a rocky ledge, land (`E`), then orbit with `A/D` and tilt with `W/S`. |
| `?trial=dance` | Manual aerobatics; other trials: `dive`, `low`, `soar`. |
| `?trial=photo&hour=9` | Open the viewfinder (`P`) and photograph the sea terminal within 1.5 km. |
| `?trial=round&hour=13` | Circle Fisht Stadium in the marked zone (hold `Z`). |
| `?trip=ridge&tier=low&backend=webgl&meter=1` | Force the economical WebGL 2 path and expose `window.flightLab`. |

Use an empty output directory for a fresh data build. The first run downloads
Copernicus DEM, WorldCover and Sentinel-2 source rasters. Reuse the private
`--work` cache (about 3.73 GB); only the output directory is public. A full
build is about 223 MB on disk, including the compressed startup downloads.
The flight and map editor share a limit of
four simultaneous tile requests. For a smaller distribution or code-only iteration:

```powershell
python scripts/prepare-sochi-flight.py out/flight-compact --work out/cache --compact
python scripts/prepare-sochi-flight.py out/flight --work out/cache --app-only
```

`--compact` (about 31 MB) retains the Sochi DEM tiles and regional overview,
omitting streamed satellite detail, street masks and regional DEM tiles.
`--app-only` works on either existing build. It refreshes the versioned app,
engine modules and startup variants without reprocessing terrain. See [flight data and
verification](../../docs/flight.md) for coverage, controls and tests.
When changing local data, regenerate the planner layers and editorial covers
with `scripts/sochi-layers.py` and `scripts/sochi-covers.py`, each taking the
flight output directory as argument.

### Rebuilding scenery

The game build copies the checked-in `scenery.bin` and three `material-*.webp`
files. Only regenerate them when changing the models, the OSM arena plans
or the material recipes. From the repository root, with the flight dependencies
above and a local Sochi PBF:

```powershell
npm install --prefix out/sculta --ignore-scripts --no-audit --no-fund --save-exact sculta-3d@0.4.6
python -X utf8 scripts/flight-sculpt.py
python -m pip install requests
python -X utf8 scripts/flight-materials.py
python scripts/prepare-sochi-flight.py out/flight --app-only
```

`flight-sculpt.py` writes editable Sculta-Pipe sources, preview PNGs and
GLBs under `out/sculta/`. It flattens glTF transforms, quantises positions
to centimetres, removes collapsed triangles and packs the nine indexed
meshes into a DEFLATE-compressed `SC01` library. The generator and its npm
dependencies stay outside the release. `flight-materials.py` caches the 1k
CC0 diffuse and normal maps for `marble_cliff_01`, `rock_face_03`,
`aerial_rocks_01` and `grass_ground` from [Poly Haven](https://polyhaven.com/)
in `out/cache/materials/` and bakes the seeded crown atlas locally.

`--app-only` does not re-extract OSM. For a new OSM extract, regenerate the
arena meshes and use a fresh full build: `city.bin`, `footprints.bin`,
`district.bin`, the DEM footprint mask and `streets/` must agree. For
style-only changes against the same extract use
`python scripts/sochi-buildings.py out/flight` before `--app-only`; for
street profile changes run `python scripts/sochi-layers.py out/flight --detail`
with the existing relief index. The startup versions and compressed copies
are made last.

### Refreshing the atlas

Both distributions ship `apps/web/prototypes/polet/atlas.json` and a compressed
`survey.bin` from the neighbouring `survey.json`. Regular builds include both
in the app version. To update the gazetteer, download the three Geofabrik
extracts into `out/cache/atlas/`,
keeping their filenames, and run:

```powershell
python -m pip install osmium numpy scipy shapely
python -X utf8 scripts/flight-atlas.py out/cache/atlas
python -X utf8 scripts/flight-survey.py out/cache/atlas
python scripts/prepare-sochi-flight.py out/flight --work out/cache --app-only
```

Sources: [South](https://download.geofabrik.de/russia/south-fed-district-latest.osm.pbf),
[North Caucasus](https://download.geofabrik.de/russia/north-caucasus-fed-district-latest.osm.pbf)
and [Georgia](https://download.geofabrik.de/europe/georgia-latest.osm.pbf).
The source extracts for the checked-in JSON share the OSM replication timestamp
`2026-12-13T21:20:59Z`. Only the derived database is distributed:
© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The atlas
credits link directly to both files. Atlas rows are `[OSM node/way ID, kind, longitude,
latitude, name]`; `name:ru` takes precedence. The extractor clips to the
400 km circle, uses the centre of closed features, and merges nearby repeats
of the same kind and name. Runtime discoveries are keyed by ID.

`flight-survey.py` associates a centre with the smallest available level-6
boundary, falling back to level 4 or an unknown district. Each `villages`
row is `[atlas ID, district index, radius in metres, services]`. A service
row is `[OSM ID, kind, longitude delta, latitude delta, name]` with integer
deltas in 1/100000° relative to that centre. `rivers` contains named samples
for sight labels, not continuous lines. Rebuild both datasets together.
To inspect the distributed survey, use `json.loads(zlib.decompress(path.read_bytes()))`.

## Game-only release

Use this path to update the game independently of the Next.js snapshot. The
target directory must be new. `--brand` uses the existing `/brand/v1` and
`/hero/flight-v1` resources on the production site. `--cover` takes an
optional JPEG saved from the game with `P` for link previews.

```powershell
python infra/shared/flight_release.py out/polet-release --prepare out/flight --brand --cover out/sochi.jpg
```

**One-time Apache setup.** The game directory needs `flight.htaccess` as
`polet/.htaccess` (`cache-policy.zip` relative to the site root). Check for
existing rules before installing it; merge them if necessary. This sets
`Cache-Control: no-cache, must-revalidate` on `index.html` so the browser
revalidates the release pointer even on repeat visits to a deep link.
Versioned JS, maps and textures retain their normal cache lifetimes. If the
host serves HTML directly from nginx, set the equivalent policy there.
`--live` checks the header on the production origin. A previously cached
page without the header can require one reload when first installing it.

1. Back up the current `polet/index.html` outside the web root. Keep the
   previous release's assets in place for open tabs and rollback.
2. Upload **only** the ZIPs from `out/polet-release/assets` to a private
   directory. Extract all of them into `www/sochi.domavoice.ru`. They create
   a new content-addressed `polet/v-…/` directory, including a preview page.
3. Check all staged file hashes and run flight checks at the printed preview
   URL. Then extract `switch.zip` into the same site root. Its only entry is
   `polet/index.html`. The game URL and deep links remain `/polet/?…`.
4. Verify the active page, fly from `/plan`, and check the map, sharing
   and WebGL fallback. Restore the backed-up index to roll back.

```powershell
python infra/shared/flight_release.py out/polet-release --verify https://sochi.domavoice.ru
# After switching:
python infra/shared/flight_release.py out/polet-release --live https://sochi.domavoice.ru
python -X utf8 scripts/flight-smoke.py https://sochi.domavoice.ru/polet/ --cases atlas photograph postcard touch
```

## Public release

Use the local `bigsochi-postgres-1` and `bigsochi-graphhopper-1` containers.
Set `DATABASE_URL` to that same Postgres instance in the shell. After restoring
the bundled dump, run `pnpm db:migrate` and
`pnpm --filter @bigsochi/db exec tsx ../../scripts/seedArticles.ts --guides-only`.
The migration corrects two car journeys only if they still match the old seed.
The seed command upserts the ten field guides by slug.

```powershell
$env:BIGSOCHI_SNAPSHOT='1'
$env:SITE_URL='https://sochi.domavoice.ru'
$env:NEXT_PUBLIC_TILES_URL="$env:SITE_URL/sochi.pmtiles"
$env:NEXT_PUBLIC_MAP_STYLE_URL="$env:SITE_URL/map/style.json"
$env:GRAPHHOPPER_URL='http://127.0.0.1:8989'
pnpm --filter @bigsochi/web build
pnpm --filter @bigsochi/web start -H 127.0.0.1 -p 39185
```

In a second terminal at the root, run
`python infra/shared/build.py out/release --local-port 39185` with a JDK 17+
on `PATH` or `--java` pointing to its Java executable. Only use `--skip graph`
when reusing an existing `sochi-web/atlas` built from the current road data.
The exporter rejects unavailable starter routes and signs each connectivity
mask with its graph's SHA-256 digest.

Use a dedicated release directory. `sochi-staging/` contains transfer archives
under 5 MiB. For the game, upload `sochi-polet.zip`, `sochi-survey.zip`, `sochi-satellite.zip`
and **all** `sochi-relief-*.zip` parts from the same build. These parts contain
`relief/`, `region/`, `detail/`, `satellite/`, `startup/` and `streets/` under `polet/`.
Extract assets, game and atlas data first, then PHP and finally
the matched HTML/RSC pages into `www/sochi.domavoice.ru`. The first page
request assembles `sochi.pmtiles` from its parts after verifying SHA-256.
Move transfer archives outside `www`: nginx can serve static ZIP files directly.
Check `/api/health`, a `206` range response from `/sochi.pmtiles`, and
`/blog/sochi-s-vysoty-berkuta` → `/plan` → `/polet/` (44.0 km, three beacons).
