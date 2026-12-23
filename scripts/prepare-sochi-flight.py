"""Build the standalone flight game from SRTM, OSM, Sentinel-2 and Yaraltay.

    python -m pip install numpy scipy Pillow osmium tifffile pyproj
    python scripts/prepare-sochi-flight.py PATH_TO_PREVIEW
    python -m http.server 3001 --bind 127.0.0.1 --directory PATH_TO_PREVIEW

Requires the workspace's installed three package. The first run downloads
Sentinel imagery into the private work directory; subsequent runs reuse it.
"""

import argparse
import hashlib
import io
import json
import shutil
import struct
import subprocess
import sys
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps/web"
SAMPLES_PER_DEGREE = 1200
VOID = -32768
# Whole HGT cells available locally cover the coast from Lazarevskoye to Adler.
WEST, SOUTH, EAST, NORTH = 39.0, 43.3, 40.4, 44.1
STRIDE = 1


def read_tiles() -> dict[tuple[int, int], bytes]:
    result = {}
    with tarfile.open(ROOT / "infra/data/graphhopper/gh-cache.tar.gz") as archive:
        for lat in range(int(SOUTH), int(NORTH) + 1):
            for lon in range(int(WEST), int(EAST) + 1):
                name = f"N{lat:02}E{lon:03}.hgt"
                member = archive.extractfile(f"./elevation-cache/{name}.zip")
                if member is None:
                    raise ValueError(f"Missing SRTM tile: {name}")
                with zipfile.ZipFile(io.BytesIO(member.read())) as tile:
                    data = tile.read(name)
                if len(data) != 2 * (SAMPLES_PER_DEGREE + 1) ** 2:
                    raise ValueError(f"Unexpected SRTM dimensions: {name}")
                result[lat, lon] = data
    return result


def build_grid() -> tuple[list[int], int, int]:
    tiles = read_tiles()
    west, north = round(WEST * SAMPLES_PER_DEGREE), round(NORTH * SAMPLES_PER_DEGREE)
    cols = round((EAST - WEST) * SAMPLES_PER_DEGREE / STRIDE) + 1
    rows = round((NORTH - SOUTH) * SAMPLES_PER_DEGREE / STRIDE) + 1
    grid = []
    for row in range(rows):
        lat, sub_lat = divmod(north - row * STRIDE, SAMPLES_PER_DEGREE)
        for col in range(cols):
            lon, sub_lon = divmod(west + col * STRIDE, SAMPLES_PER_DEGREE)
            index = (SAMPLES_PER_DEGREE - sub_lat) * (SAMPLES_PER_DEGREE + 1) + sub_lon
            grid.append(struct.unpack_from(">h", tiles[lat, lon], index * 2)[0])
    return grid, cols, rows


def fill_voids(grid: list[int], cols: int) -> int:
    """Interpolate inward from valid four-connected neighbours, one ring per pass."""
    missing = {i for i, height in enumerate(grid) if height == VOID}
    total = len(missing)
    while missing:
        changes = {}
        for i in missing:
            neighbours = [i - cols, i + cols]
            if i % cols:
                neighbours.append(i - 1)
            if i % cols != cols - 1:
                neighbours.append(i + 1)
            values = [grid[j] for j in neighbours if 0 <= j < len(grid) and grid[j] != VOID]
            if values:
                changes[i] = round(sum(values) / len(values))
        if not changes:
            raise ValueError("No valid SRTM samples")
        for i, height in changes.items():
            grid[i] = height
        missing.difference_update(changes)
    return total


def import_engine(source: Path, output: Path, three: Path) -> None:
    # Yaraltay is an exported Vite site. Keep just the pure flight integrator,
    # controls, chase camera and lift model; don't execute its Altai bootstrap.
    bundle = (source / "flight/assets/main-ClFzOMvC.js").read_bytes()
    if hashlib.sha256(bundle).hexdigest() != "dc67077f4b4776ce41c3250afb55e1c3aea0819cdbd5e5e744c16fefe7d8b15c":
        raise ValueError("Unexpected Yaraltay revision. Review the engine boundaries before importing.")
    js = bundle.decode("utf-8")
    physics = js[js.index("var We={cruiseMs:"):js.index("var nee={tiles:")]
    air = js[js.index("var tn={thermalMs:"):js.index("var ree={ring:")]
    exports = ("export {We as tuning,Qe as fly,it as chase,nt as stick,"
               "et as keyboard,lt as smoothGround,vn as atmosphere};")
    (output / "soaring.js").write_text(physics + "\n" + air + "\n" + exports, encoding="utf-8")
    model = (source / "models/eagle.glb").read_bytes()
    if hashlib.sha256(model).hexdigest() != "a72a2176fa4d189f14869b375ef0983b6103dad58e79142f1efc7faa762ca514":
        raise ValueError("Review model licence, skeleton and animation before replacing eagle.glb")
    (output / "eagle.glb").write_bytes(model)
    for lib in ("loaders/GLTFLoader.js", "utils/BufferGeometryUtils.js", "utils/SkeletonUtils.js",
                "lines/LineGeometry.js", "lines/LineMaterial.js", "lines/Line2.js",
                "lines/LineSegments2.js", "lines/LineSegmentsGeometry.js"):
        code = (three / "examples/jsm" / lib).read_text(encoding="utf-8")
        code = code.replace("from 'three'", "from './three.module.min.js'").replace("from '../utils/", "from './")
        (output / Path(lib).name).write_text(code, encoding="utf-8")


def version_app(output: Path) -> None:
    """Keep local imports in sync on hosts that cache JS for several weeks."""
    app = WEB / "prototypes/polet"
    names = sorted(p.name for p in app.iterdir() if p.suffix in {".js", ".css"})
    names.extend(["airway.js", "soaring.js"])
    digest = hashlib.sha256()
    for name in names:
        digest.update((output / name).read_bytes())
    version = digest.hexdigest()[:12]
    for file in [app / "index.html", *app.glob("*.js")]:
        source = file.read_text(encoding="utf-8")
        for name in names:
            source = source.replace(f"./{name}'", f"./{name}?v={version}'")
            source = source.replace(f'./{name}"', f'./{name}?v={version}"')
        (output / file.name).write_text(source, encoding="utf-8", newline="\n")


def preview_assets(output: Path) -> None:
    """Provide the site's root-relative styles, fonts and artwork when served alone."""
    public = WEB / "public"
    for folder, files in (
        ("brand/v1", ("identity.css", "peaks.svg", "icon-192.png", "inter.woff2",
                      "inter-cyr.woff2", "unbounded.woff2", "OFL-inter.txt", "OFL-unbounded.txt")),
        ("hero/flight-v1", ("display.woff2", "OFL.txt")),
        ("hero", ("hero-poster.jpg",)),
    ):
        (output / folder).mkdir(parents=True, exist_ok=True)
        for name in files:
            shutil.copyfile(public / folder / name, output / folder / name)


def landscape(output: Path, work: Path) -> None:
    """A clean release must not depend on textures left by a previous build."""
    for asset, script, args in (
        ("caucasus.jpg", "sochi-imagery.py", [work, "--output", output]),
        ("layers.webp", "sochi-layers.py", [output, "--flight-only"]),
        ("city.bin", "sochi-buildings.py", [output]),
    ):
        dest = output / asset
        if dest.is_file() and dest.stat().st_size:
            continue
        subprocess.run([sys.executable, ROOT / "scripts" / script, *args], check=True)
        if not dest.is_file() or not dest.stat().st_size:
            raise ValueError(f"Missing flight asset: {asset}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="directory dedicated to the static preview")
    parser.add_argument("--engine", type=Path, default=ROOT.parent / "Yaraltay")
    parser.add_argument("--site-assets", action="store_true",
                        help="Use the shared fonts and artwork already served from the site root")
    parser.add_argument("--work", type=Path, default=ROOT / "infra/data/flight",
                        help="Private directory containing the sentinel/ download cache")
    args = parser.parse_args()
    output = args.output
    three = WEB / "node_modules/three"
    if not (three / "build/three.module.min.js").is_file():
        parser.error("Install workspace dependencies with pnpm install first")
    grid, cols, rows = build_grid()
    filled = fill_voids(grid, cols)
    metadata = {
        "west": WEST, "south": SOUTH, "east": EAST, "north": NORTH,
        "cols": cols, "rows": rows, "interpolatedSamples": filled,
    }
    output.mkdir(parents=True, exist_ok=True)
    (output / "terrain.i16").write_bytes(struct.pack(f"<{len(grid)}h", *grid))
    (output / "terrain.json").write_text(json.dumps(metadata), encoding="utf-8")
    for module in ("three.module.min.js", "three.core.min.js"):
        shutil.copyfile(three / "build" / module, output / module)
    shutil.copyfile(three / "LICENSE", output / "THREE-LICENSE.txt")
    import_engine(args.engine, output, three)
    for file in (WEB / "prototypes/polet").iterdir():
        if file.suffix in {".js", ".css", ".html"}:
            shutil.copyfile(file, output / file.name)
    # One implementation of point interpolation for the map and the flight.
    compile_js = """
      const fs = require('node:fs'), ts = require('typescript');
      const source = fs.readFileSync('lib/airway.ts', 'utf8');
      const compilerOptions = {target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext};
      fs.writeFileSync(process.argv[1], ts.transpileModule(source, {compilerOptions}).outputText);
    """
    subprocess.run(["node", "-e", compile_js, str((output / "airway.js").resolve())], cwd=WEB, check=True)
    version_app(output)
    if not args.site_assets:
        preview_assets(output)
    landscape(output, args.work)
    print(f"{cols}x{rows} samples, {min(grid)}..{max(grid)} m, {filled} interpolated -> {output}")


if __name__ == "__main__":
    main()
