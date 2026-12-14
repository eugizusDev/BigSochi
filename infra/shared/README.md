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
| `?trip=caucasus&hour=13` | Fly from Krasnaya Polyana via Elbrus to Mozdok. Hold Shift to speed up. |
| `?trip=free&at=39.955,43.3945&heading=7&agl=.125&hour=13` | Olympic Park, longitude then latitude, heading in degrees and clearance in km. |
| `?at=42.448,43.285&heading=352&agl=.45&hour=15` | Approach Elbrus in free flight. |
| `?trial=dance` | Manual aerobatics; other trials: `dive`, `low`, `soar`. |
| `?trial=photo&hour=9` | Photograph the sea terminal within 1.5 km (`P`). |
| `?trial=round&hour=13` | Circle Fisht Stadium in the marked zone (hold `Z`). |
| `?trip=ridge&tier=low&backend=webgl&meter=1` | Force the economical WebGL 2 path and expose `window.flightLab`. |

Use an empty output directory for a fresh data build. The first run downloads
Copernicus DEM, WorldCover and Sentinel-2 source rasters. Reuse the private
`--work` cache (about 3.73 GB); only the output directory is public. A full
build is about 217 MB on disk, including the compressed startup downloads.
The flight and map editor share a limit of
four simultaneous tile requests. For a smaller distribution or code-only iteration:

```powershell
python scripts/prepare-sochi-flight.py out/flight-compact --work out/cache --compact
python scripts/prepare-sochi-flight.py out/flight --work out/cache --app-only
```

`--compact` (about 25.4 MB) retains the Sochi DEM tiles and regional overview,
omitting streamed satellite detail, street masks and regional DEM tiles.
`--app-only` works on either existing build. It refreshes the versioned app,
engine modules and startup variants without reprocessing terrain. See [flight data and
verification](../../docs/flight.md) for coverage, controls and tests.
When changing local data, regenerate the planner layers and editorial covers
with `scripts/sochi-layers.py` and `scripts/sochi-covers.py`, each taking the
flight output directory as argument.

## Game-only release

Use this path to update the game independently of the Next.js snapshot. The
target directory must be new. `--brand` uses the existing `/brand/v1` and
`/hero/flight-v1` resources on the production site. `--cover` takes an
optional JPEG saved from the game with `P` for link previews.

```powershell
python infra/shared/flight_release.py out/polet-release --prepare out/flight --brand --cover out/sochi.jpg
```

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
under 5 MiB. For the game, upload `sochi-polet.zip`, `sochi-satellite.zip`
and **all** `sochi-relief-*.zip` parts from the same build. These parts contain
`relief/`, `region/`, `detail/`, `satellite/`, `startup/` and `streets/` under `polet/`.
Extract assets, game and atlas data first, then PHP and finally
the matched HTML/RSC pages into `www/sochi.domavoice.ru`. The first page
request assembles `sochi.pmtiles` from its parts after verifying SHA-256.
Move transfer archives outside `www`: nginx can serve static ZIP files directly.
Check `/api/health`, a `206` range response from `/sochi.pmtiles`, and
`/blog/sochi-s-vysoty-berkuta` → `/plan` → `/polet/` (44.0 km, three beacons).
