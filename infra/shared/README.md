# BigSochi on REG.RU

The public site at `https://sochi.domavoice.ru` serves Next.js HTML and RSC
snapshots through `index.php`. PHP 8.4 with `mbstring` handles search, routing,
reachability and suggestions. The flight game runs entirely in the browser,
using the same routing endpoint for road trips. Editorial changes require a
fresh snapshot. Keep the workstation, database, admin cabinet and build cache
outside the public directory.

## Flight build

Run from the repository root with `pnpm install` completed, Python 3.13 and the
provided Yaraltay export in `../Yaraltay` (or pass `--engine`). The importer
checks the hashes of the exported flight module and GLB before extracting them.
Attribution and the model licence are in the in-game help.

```powershell
python -m pip install numpy scipy Pillow osmium tifffile pyproj
python scripts/prepare-sochi-flight.py out/flight --work out/cache
python -m http.server 3001 --bind 127.0.0.1 --directory out/flight
```

Open `http://127.0.0.1:3001/` for the five flights and air editor. Search,
road routing and the return link require the full site at the same origin.
The first build fetches the two Sentinel-2 scenes. Use an empty target to
regenerate the satellite texture, OSM masks and buildings; keep the private
`sentinel/` cache for repeat builds. The SRTM grid and versioned JS modules are
regenerated on every run. When replacing the region data, regenerate the
planner layers and editorial covers with `scripts/sochi-layers.py` and
`scripts/sochi-covers.py`, each taking the flight output directory as argument.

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
under 5 MiB. Extract assets, game and atlas data first, then PHP and finally
the matched HTML/RSC pages into `www/sochi.domavoice.ru`. The first page
request assembles `sochi.pmtiles` from its parts after verifying SHA-256.
Move transfer archives outside `www`: nginx can serve static ZIP files directly.
Check `/api/health`, a `206` range response from `/sochi.pmtiles`, and
`/blog/sochi-s-vysoty-berkuta` → `/plan` → `/polet/` (44.0 km, three beacons).
