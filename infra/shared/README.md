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
Refresh the four home page elevation profiles with
`node --experimental-strip-types scripts/sochi-story.mjs out/flight` before
building Next.js if the terrain, stop locations or `airPath` changes.
The photo credits and the flight art direction are in `MASTER.md`. Use a new
versioned hero directory for replacement media on the caching shared host.

## Regional schematic

The planner and route cards draw the same 400 km overview, centred on Sochi
(39.723109 E, 43.5854823 N). The 200 km radius refers to the basemap; the
routing graph and the flight terrain have independent extents. Regenerate
the three versioned assets from the repository root with the pnpm workspace
installed and Python packages `osmium`, `numpy`, `opencv-python`, `scipy`, `Pillow`.
Use an empty work directory for a new set of extracts:

```powershell
python scripts/sochi-regional-relief.py out/region
python scripts/sochi-regional-osm.py out/region south-fed-district.osm.pbf north-caucasus-fed-district.osm.pbf georgia.osm.pbf
python scripts/sochi-regional-sea.py out/region ne_10m_ocean.zip
node scripts/sochi-regional-tiles.mjs out/region
```

Inputs: [Mapzen Terrarium](https://registry.opendata.aws/terrain-tiles/)
z10 (downloaded by the relief script), [Natural Earth 1:10m oceans](https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_ocean.zip)
and [Geofabrik](https://download.geofabrik.de/) extracts for Southern Russia,
the North Caucasus and Georgia (© OpenStreetMap contributors, ODbL). The
coastline builder checks continuity by node id, and the tile builder reads
each encoded tile back through PMTiles before writing the archive.

Publish `map/region-v1` before the new client and `sw.js`. Check a `206` range
response from `map/region-v1/context.pmtiles`, the 400 km view and return
button, then download the map and reopen `/plan` in an offline tab. Bump
the asset directory and its references together on replacement. Deploy the
site separately from the independently versioned `/polet/` on shared hosting.

## Heights

`map/relief-v1/dem.pmtiles` (25 MB) feeds shaded relief, 3D, contours and
sections. Bake it from Copernicus GLO-30 with `scripts/sochi-map-relief.py`
(options in its `--help`); `python -m pytest scripts/tests` checks the encoding,
tile seams and the split for upload. The host caches static files for weeks:
new heights need a new directory, `DEM_URL` in `packages/ui/src/relief/demSource.ts`,
and the names in `ARCHIVES` (`build.py`) and `index.php`.

Contains modified Copernicus data. Produced using Copernicus WorldDEM-30
© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under
COPERNICUS by the European Union and ESA; all rights reserved.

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

The pages bundle includes `atlas/starters.tsv`. Publish it together with
`pages/routes.html` and `pages/routes.rsc`. The exporter checks the route
vertices against GraphHopper's `leg_distance` intervals (set `--graphhopper-url`
if the engine is not at `127.0.0.1:8989`). The planner and road flight can then
reuse each card's exact track, elevation samples and stop indices. The lookup
uses the travel mode and ordered waypoints at the shared URL's five-decimal
precision. Edited itineraries use the shared road network.

Use a dedicated release directory. `sochi-staging/` contains transfer archives
under 5 MiB. Extract assets, game and atlas data first, then PHP and finally
the matched HTML/RSC pages into `www/sochi.domavoice.ru`. The first page
request assembles `sochi.pmtiles` and `map/relief-v1/dem.pmtiles` from their
parts after verifying SHA-256. Without the base map pages answer 503; without
the heights only 3D, contours and sections are missing. Upload each
`.sha256` file (in the `web` bundle) after the parts it describes.
Move transfer archives outside `www`: nginx can serve static ZIP files directly.
Check `/api/health`, a `206` range response from `/sochi.pmtiles` and
`/map/relief-v1/dem.pmtiles`, and
`/blog/sochi-s-vysoty-berkuta` → `/plan` → `/polet/` (44.0 km, three beacons).
