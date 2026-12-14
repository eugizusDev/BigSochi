"""Build the standalone WebGPU flight from Copernicus, ESA WorldCover, OSM and Yaraltay.

    uv venv out/venv && uv pip install --python out/venv numpy scipy pillow osmium tifffile imagecodecs pyproj
    out/venv/Scripts/python scripts/prepare-sochi-flight.py PATH_TO_PREVIEW --work out/cache
    python -m http.server 3001 --bind 127.0.0.1 --directory PATH_TO_PREVIEW

Requires the workspace's installed three package. The first run downloads the
Sentinel imagery, land cover and Copernicus elevation into the private work
directory; subsequent runs reuse them.
"""

import argparse
import hashlib
import re
import shutil
import subprocess
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps/web"


def flight_module(js: str) -> str:
    """Extract dependency-closed sections of the pinned Vite export.

    All coordinates at this boundary are metres, angles are degrees. Pass the
    Sochi projection and the host's Three instance in, never the Altai globals.
    """
    def section(start: str, end: str) -> str:
        i = js.index(start)
        return js[i:js.index(end, i)]

    return "\n".join([
        section("var We={cruiseMs:", "var nee={tiles:"),
        section("var tn={thermalMs:", "var ree={ring:"),
        section("var Qn={easeS:", "var Vr="),  # aerodynamics, figures, wing loads
        section("function Jr(", "function $r("),
        section("var ei={reachM:", "var hee="),  # summits, landing spline, orbit
        "var " + section("Ii={withinM:", "var Gi="),
        "const f=(project,ll)=>project(ll);",  # Ui's only regional dependency
        section("function qs(", "function Js("),
        "var " + section("ic={pirouette:", "var xc="),  # combos and dive recovery
        "var " + section("Bc={dance:", ",Vc=4e3") + ";",
        "var " + section("rl={jumpM:", "function dl("),
        section("function Jc(", "var Yc="),
        section("function _l(", "function Sl("),  # dance, dive, low pass, soar, circuit
        section("var Ol=", "var jl="),  # photo scoring with light and weather
        # Bearing and shortest arc in our north-up, south-positive XZ plane.
        "const be=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z)*180/Math.PI,ye=(a,b)=>((b-a)%360+540)%360-180;",
        "var " + section("yne=.35,bne=", "function Mne("),  # eagle sight and marker occlusion
        section("var Iu=36.87", "function Pte("),
        section("var BK={flap:", "var HX="),  # procedural eagle, rig and clips
        section("var XX=.5,ZX=", "var pse="),
        section("var Fse=1,cZ=", "var Rse="),  # stable thermal slots and cross-fades
        section("function GQ(", "function Aue("),  # landmark geometry builder
        """export {
          GQ as landmarkBuilder,
          Ene as sightStep, kne as sightMarks, rd as visibleLabels,
          We as tuning, Qe as fly, nt as stick, et as keyboard, lt as smoothGround, vn as atmosphere,
          tn as liftTuning, Ise as emptyColumns, Lse as blendColumns,
          $n as glide, nr as aeroStep, Zr as applyAero, Xr as applyLift,
          Tr as chooseFigure, Er as refusal, Ir as figureStep, Dr as finished, Qr as flyFigure,
          Br as figurePose, br as figures, mc as names, sc as combo, bc as scoreFigure,
          lc as tickCombo, dc as wave, fc as detectWave, Bc as goals,
          _l as dance, vl as dive, yl as lowPass, bl as soar,
          xl as circuit, rl as trialRules, Al as scorePhoto,
          ai as summits, xee as ledge, Cee as landingSite,
          si as settle, ci as depart, wee as perchStep, zi as perchMix,
          Ei as approach, ki as approachPose, Ai as turnOnPerch, Pi as orbit, di as lookout,
          Ui as chase, Oee as wideView, Wi as blendView, kee as ease, Lu as fieldOfView,
          BK as still, aq as wingStep, XJ as airPose, tse as rig, fse as pullback,
          use as landingPose, lse as seatedPose, dse as takeoffPose
        };""",
    ])


def import_engine(source: Path, output: Path, three: Path) -> None:
    bundle = (source / "flight/assets/main-ClFzOMvC.js").read_bytes()
    if hashlib.sha256(bundle).hexdigest() != "dc67077f4b4776ce41c3250afb55e1c3aea0819cdbd5e5e744c16fefe7d8b15c":
        raise ValueError("Unexpected Yaraltay revision. Review the engine boundaries before importing.")
    (output / "soaring.js").write_text(flight_module(bundle.decode("utf-8")), encoding="utf-8")
    model = (source / "models/eagle.glb").read_bytes()
    if hashlib.sha256(model).hexdigest() != "a72a2176fa4d189f14869b375ef0983b6103dad58e79142f1efc7faa762ca514":
        raise ValueError("Review model licence, skeleton and animation before replacing eagle.glb")
    (output / "eagle.glb").write_bytes(model)
    for lib in ("loaders/GLTFLoader.js", "utils/BufferGeometryUtils.js", "utils/SkeletonUtils.js",
                "lines/LineGeometry.js", "lines/webgpu/Line2.js",
                "lines/webgpu/LineSegments2.js", "lines/LineSegmentsGeometry.js"):
        code = (three / "examples/jsm" / lib).read_text(encoding="utf-8")
        code = re.sub(r"from 'three(?:/webgpu)?'", "from './three.webgpu.min.js'", code)
        code = code.replace("from '../utils/", "from './").replace("from '../Line", "from './Line")
        (output / Path(lib).name).write_text(code, encoding="utf-8")


def version_app(output: Path) -> None:
    """Keep local imports in sync on hosts that cache JS for several weeks."""
    files = sorted([*output.glob("*.js"), *output.glob("flight/*.js"), output / "flight.css"])
    digest = hashlib.sha256((output / "atlas.json").read_bytes())
    digest.update((output / "survey.bin").read_bytes())
    digest.update((output / "scenery.bin").read_bytes())
    digest.update((output / "railways.json").read_bytes())
    for file in [*files, *sorted(output.glob("material-*.webp"))]:
        digest.update(file.read_bytes())
    version = digest.hexdigest()[:12]
    for file in [output / "index.html", *files]:
        source = file.read_text(encoding="utf-8")
        if file.name == "index.html" and (output / "district.bin").is_file():
            district = hashlib.sha256((output / "district.bin").read_bytes()).hexdigest()[:12]
            source = source.replace('<html lang="ru">', f'<html lang="ru" data-district="{district}">')
        source = re.sub(r"""(['"]\.\.?/(?:[\w./-]+\.(?:js|css)|material-[\w-]+\.webp|atlas\.json|railways\.json|survey\.bin|scenery\.bin))(?=['"])""", rf"\1?v={version}", source)
        file.write_text(source, encoding="utf-8", newline="\n")


def startup_assets(output: Path) -> None:
    """Shared hosting serves raw binary files without transfer compression."""
    overview = output / "satellite/overview.jpg"
    names = ("terrain.i16", "city.bin", "footprints.bin", "streets/ways.bin")
    if (output / "district.bin").exists():
        names += ("district.bin",)
    if not overview.exists() or not all((output / name).is_file() for name in names):
        # A compact build or an older data directory can still use the raw files.
        return
    import numpy as np
    from PIL import Image

    dest = output / "startup"
    dest.mkdir(exist_ok=True)
    digest = hashlib.sha256()
    for name in names:
        raw = (output / name).read_bytes()
        if name == "terrain.i16":
            raw = np.diff(np.frombuffer(raw, dtype="<i2"), prepend=np.int16(0)).astype("<i2").tobytes()
        packed = zlib.compress(raw, 7)
        digest.update(packed)
        (dest / f"{Path(name).stem}.bin").write_bytes(packed)
    for path in (output / "caucasus.jpg", overview):
        target = dest / f"{path.stem}.webp"
        with Image.open(path) as image:
            small = image.resize((image.width // 2, image.height // 2), Image.Resampling.LANCZOS)
            small.save(target, quality=90)
        digest.update(target.read_bytes())
    entry = output / "index.html"
    html = entry.read_text(encoding="utf-8")
    html = html.replace('<html lang="ru"', f'<html lang="ru" data-startup="{digest.hexdigest()[:12]}"')
    entry.write_text(html, encoding="utf-8", newline="\n")


def landscape(output: Path, work: Path) -> None:
    """A clean release must not depend on textures left by a previous build."""
    for asset, script, args in (
        ("caucasus.jpg", "sochi-imagery.py", [work, "--output", output]),
        ("layers.webp", "sochi-layers.py", [output, "--flight-only"]),
    ):
        dest = output / asset
        if dest.is_file() and dest.stat().st_size:
            continue
        subprocess.run([sys.executable, ROOT / "scripts" / script, *args], check=True)
        if not dest.is_file() or not dest.stat().st_size:
            raise ValueError(f"Missing flight asset: {asset}")
    # Regenerate together: outlines use the row number in city.bin.
    subprocess.run([sys.executable, ROOT / "scripts/sochi-buildings.py", output], check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="directory dedicated to the static preview")
    engine = next((p / "Yaraltay" for p in ROOT.parents if (p / "Yaraltay").is_dir()), ROOT.parent / "Yaraltay")
    parser.add_argument("--engine", type=Path, default=engine)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--compact", action="store_true", help="Omit regional detail, tiled imagery and street masks")
    mode.add_argument("--app-only", action="store_true", help="Refresh code in an existing data build")
    parser.add_argument("--work", type=Path, default=ROOT / "infra/data/flight",
                        help="Private directory with the sentinel/ and copernicus/ download caches")
    args = parser.parse_args()
    output = args.output
    if args.app_only and not all((output / path).is_file() for path in
                                 ("terrain.i16", "terrain.json", "region/base.png", "region/index.json")):
        parser.error("--app-only requires an existing flight data build")
    if args.compact and (any((output / name).exists() for name in ("detail", "satellite", "streets"))
                         or any((output / "region").glob("*-*.png"))):
        parser.error("Use a separate output directory for --compact to avoid packaging stale detail tiles")
    three = WEB / "node_modules/three"
    if not (three / "build/three.webgpu.min.js").is_file():
        parser.error("Install workspace dependencies with pnpm install first")
    (output / "flight").mkdir(parents=True, exist_ok=True)
    for module in ("three.webgpu.min.js", "three.core.min.js"):
        shutil.copyfile(three / "build" / module, output / module)
    shutil.copyfile(three / "LICENSE", output / "THREE-LICENSE.txt")
    import_engine(args.engine, output, three)
    survey = (WEB / "prototypes/polet/survey.json").read_bytes()
    (output / "survey.bin").write_bytes(zlib.compress(survey, 9))
    for file in (WEB / "prototypes/polet").iterdir():
        if file.suffix in {".js", ".css", ".html"} or file.name in {"atlas.json", "scenery.bin", "railways.json"} or file.match("material-*.webp"):
            shutil.copyfile(file, output / file.name)
    # One implementation of point interpolation for the map and the flight.
    compile_js = """
      const fs = require('node:fs'), ts = require('typescript');
      const path = require('node:path');
      const compilerOptions = {target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext};
      const modules = fs.readdirSync('lib/flight').filter(n=>n.endsWith('.ts')&&!n.endsWith('.test.ts'));
      for (const name of ['airway.ts', ...modules.map(n=>'flight/'+n)]) {
        const source = fs.readFileSync('lib/'+name, 'utf8');
        const file = path.join(process.argv[1], name.slice(0,-3)+'.js');
        fs.writeFileSync(file, ts.transpileModule(source, {compilerOptions}).outputText);
      }
    """
    subprocess.run(["node", "-e", compile_js, str(output.resolve())], cwd=WEB, check=True)
    if args.app_only:
        version_app(output)
        startup_assets(output)
        return
    landscape(output, args.work)
    version_app(output)
    # After landscape(): the relief flattens the DSM's building bumps under city.bin
    # and writes both levels (relief/ tiles and the coarse terrain.i16).
    subprocess.run([sys.executable, ROOT / "scripts/sochi-relief.py", output, "--work", args.work],
                   check=True)
    subprocess.run([sys.executable, ROOT / "scripts/flight-region.py", output, "--work", args.work,
                    *(["--compact"] if args.compact else [])], check=True)
    if not args.compact:
        subprocess.run([sys.executable, ROOT / "scripts/sochi-layers.py", output, "--detail"], check=True)
        subprocess.run([sys.executable, ROOT / "scripts/sochi-imagery.py", args.work, "--output", output,
                        "--detail"], check=True)
        subprocess.run([sys.executable, ROOT / "scripts/flight_imagery.py", output, "--work", args.work],
                       check=True)
        startup_assets(output)
    print(f"Flight build ready -> {output}")


if __name__ == "__main__":
    main()
