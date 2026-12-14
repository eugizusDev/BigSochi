"""Export public BigSochi pages, graph and assets for Apache/PHP hosting."""

import argparse
import hashlib
import json
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import zipfile
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import ProxyHandler, Request, build_opener
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[2]
SHARED = ROOT / "infra/shared"
PUBLIC = ROOT / "apps/web/public"
TILES = ROOT / "services/tiles/data"
SITE = "https://sochi.domavoice.ru"
HTTP = build_opener(ProxyHandler({}))


SOURCE = "http://127.0.0.1:3000"


def fetch(path: str, *, rsc: bool = False) -> str:
    headers = {"RSC": "1"} if rsc else {}
    with HTTP.open(Request(SOURCE + path, headers=headers), timeout=80) as r:
        if rsc and r.headers.get_content_type() != "text/x-component":
            raise ValueError(f"Missing component response: {path}")
        source = r.read().decode()
    return source.replace("http://localhost:3000", SITE).replace("http://localhost:8080", SITE)


def save(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def snapshot(dest: Path) -> None:
    sitemap = fetch("/sitemap.xml")
    for location in ElementTree.fromstring(sitemap).findall(".//{*}loc"):
        path = urlparse(location.text).path or "/"
        if not re.fullmatch(r"/(?:plan|routes|developments|features|(?:places|blog)(?:/[a-z0-9-]+)?)?", path):
            raise ValueError(f"Not a public page: {path}")
        name = path.strip("/").replace("/", "_") or "home"
        html = fetch(path)
        if "<main" not in html or "NEXT_HTTP_ERROR_FALLBACK" in html:
            raise ValueError(f"Failed to render {path}")
        component = fetch(path, rsc=True)
        if path == "/routes" and ('class="routes-head__notice"' in html or '"route":null' in component):
            raise ValueError("Check GraphHopper and the published starter routes before exporting")
        save(dest / "pages" / f"{name}.html", html)
        save(dest / "pages" / f"{name}.rsc", component)
    save(dest / "sitemap.xml", sitemap.replace("</urlset>", f"<url><loc>{SITE}/polet/</loc></url></urlset>"))
    for filename in ("llms.txt", "robots.txt"):
        save(dest / filename, fetch("/" + filename))
    for name in ("pois", "developments"):
        save(dest / "atlas" / (name + ".json"), fetch("/api/" + name))
    # Export an explicit allowlist. Do not copy drafts, admin accounts, or SQL backups.
    sql = """SELECT json_agg(t) FROM (
        SELECT id::text, name, category::text AS kind, st_x(geom) AS lng, st_y(geom) AS lat,
               'poi' AS source, tier::text, elevation_m AS "elevationM" FROM poi WHERE status='published'
        UNION ALL
        SELECT id::text, name, kind::text, st_x(geom), st_y(geom), 'place', 'standard', null FROM place
    ) t"""
    data = subprocess.check_output(["docker", "exec", "bigsochi-postgres-1", "psql", "-XAt",
                                    "-U", "bigsochi", "-d", "bigsochi", "-c", sql])
    places = json.loads(data)
    save(dest / "atlas/search.json", json.dumps(places, ensure_ascii=False, separators=(",", ":")))
    print(f"Published POIs and places: {len(places)}")


def assets(dest: Path, local: bool) -> None:
    static = dest / "_next/static"
    static.mkdir(parents=True, exist_ok=True)
    if local:
        shutil.copytree(ROOT / "apps/web/.next/static", static, dirs_exist_ok=True)
    else:
        subprocess.run(["docker", "cp", "bigsochi-web-1:/app/apps/web/.next/static/.", str(static)], check=True)
    for filename in ("manifest.webmanifest", "sw.js"):
        shutil.copyfile(PUBLIC / filename, dest / filename)
    for name in ("map", "hero"):
        shutil.copytree(PUBLIC / name, dest / name, dirs_exist_ok=True)
    shutil.copytree(TILES / "fonts", dest / "fonts", dirs_exist_ok=True)
    data = (TILES / "sochi.pmtiles").read_bytes()
    # Each transfer in the ISPmanager desktop file picker is limited to 5 MiB.
    chunk = 4_800_000
    for i, start in enumerate(range(0, len(data), chunk)):
        (dest / f"atlas/map{i}.part").write_bytes(data[start:start + chunk])
    save(dest / "atlas/map.sha256", hashlib.sha256(data).hexdigest())


def favicon(dest: Path) -> None:
    # 32-bit Windows icon, one frame with a snow-capped peak.
    pixels = bytearray()
    for y in range(32):
        for x in range(32):
            height = 25 - abs(16 - x) * 1.5
            snow = 6 <= y <= height
            pixels.extend((244, 250, 255, 255) if snow else (107, 111, 12, 255))
    icon = struct.pack("<IiiHHIIiiII", 40, 32, 64, 1, 32, 0, len(pixels), 0, 0, 0, 0)
    icon += pixels + bytes(128)
    entry = struct.pack("<HHHBBBBHHII", 0, 1, 1, 32, 32, 0, 0, 1, 32, len(icon), 22)
    (dest / "favicon.ico").write_bytes(entry + icon)


def graph(work: Path, dest: Path, java: str) -> None:
    jar = work / "graphhopper-web.jar"
    subprocess.run(["docker", "cp", "bigsochi-graphhopper-1:/gh/graphhopper-web.jar", str(jar)], check=True)
    with tarfile.open(ROOT / "infra/data/graphhopper/gh-cache.tar.gz") as archive:
        archive.extractall(work / "cache", filter="data")
    subprocess.run([java, "-Xmx520m", "-cp", str(jar), str(SHARED / "ExportGraph.java"),
                    str(work / "cache"), str(dest / "atlas")], check=True)


def connected_roads(path: Path) -> None:
    """Mark junctions reachable to AND from central Sochi, per travel mode."""
    data = path.read_bytes()
    size = struct.unpack_from(">I", data)[0]
    table = 4 + 16 * size
    outgoing: list[list[int]] = [[] for _ in range(size)]
    incoming: list[list[int]] = [[] for _ in range(size)]
    closest = float("inf")
    anchor = 0
    for node, (lon, lat, first, count) in enumerate(struct.iter_unpack(">II2xIH", data[4:table])):
        if not count:
            continue
        # A public road next to the sea terminal, not the centroid of a park.
        distance = ((lon - 39723200) * .724) ** 2 + (lat - 43580400) ** 2
        if distance < closest:
            closest, anchor = distance, node
        for i in range(first, first + count):
            target = struct.unpack_from(">I", data, table + i * 20)[0]
            outgoing[node].append(target)
            incoming[target].append(node)

    def reachable(graph: list[list[int]]) -> set[int]:
        seen = {anchor}
        stack = [anchor]
        while stack:
            for other in graph[stack.pop()]:
                if other not in seen:
                    seen.add(other)
                    stack.append(other)
        return seen

    main = reachable(outgoing) & reachable(incoming)
    if len(main) <= size // 2:
        raise ValueError(f"{path.name}: verify central Sochi road anchor")
    mask = bytes(node in main for node in range(size))
    path.with_suffix(".core").write_bytes(hashlib.sha256(data).digest() + mask)
    print(f"{path.name}: {len(main)} connected junctions")


def package(dest: Path, packages: Path) -> None:
    packages.mkdir(parents=True, exist_ok=True)
    bundles: dict[str, list[Path]] = {}
    flight_part, flight_bytes = 1, 0
    for item in sorted(dest.rglob("*")):
        if not item.is_file() or item.name in {"sochi.pmtiles", "flight-link.js"}:
            continue
        parts = item.relative_to(dest).parts
        name = parts[0]
        if name == "_next" and "admin" in parts:
            continue
        if name == "polet" and item.name == "survey.bin":
            name = "survey"
        elif name == "polet" and {"relief", "region", "detail", "satellite", "streets", "startup"}.intersection(parts[1:-1]):
            # Raster tiles are already compressed. Leave room for the archive directory.
            if flight_bytes + item.stat().st_size > 4800 * 1024:
                flight_part += 1
                flight_bytes = 0
            name = f"relief-{flight_part:02}"
            flight_bytes += item.stat().st_size
        elif name == "polet" and item.name in ("caucasus.jpg", "city.bin", "district.bin", "layers.webp"):
            name = "satellite"
        elif name == "atlas" and item.suffix in {".net", ".bin", ".part"}:
            name = item.stem
        elif name not in ("fonts", "hero", "polet", "_next", "pages"):
            name = "web"
        bundles.setdefault(name, []).append(item)
    for name, items in bundles.items():
        path = packages / f"sochi-{name}.zip"
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
            for item in items:
                z.write(item, item.relative_to(dest).as_posix())
        print(path.name, path.stat().st_size)
        if path.stat().st_size > 5 * 1024 * 1024:
            raise ValueError("Bundle too large for ISPmanager upload")


def main() -> None:
    global SOURCE
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path, help="Dedicated build directory outside the web root")
    parser.add_argument("--java", default="java", help="Path to JDK 17+ java executable")
    parser.add_argument("--local-port", type=int, help="Use a local Next build instead of Docker")
    parser.add_argument("--skip", nargs="*", choices=["graph", "pages", "assets", "game", "package"], default=[])
    args = parser.parse_args()
    if args.local_port:
        SOURCE = f"http://127.0.0.1:{args.local_port}"
    dest = args.work / "sochi-web"
    (dest / "atlas").mkdir(parents=True, exist_ok=True)
    if "graph" not in args.skip:
        graph(args.work, dest, args.java)
    for network in (dest / "atlas").glob("*.net"):
        connected_roads(network)
    if "pages" not in args.skip:
        snapshot(dest)
    if "assets" not in args.skip:
        assets(dest, bool(args.local_port))
    favicon(dest)
    if "game" not in args.skip:
        subprocess.run([sys.executable, ROOT / "scripts/prepare-sochi-flight.py", dest / "polet",
                        "--work", args.work], check=True)
        shutil.copyfile(SHARED / "flight.htaccess", dest / "polet/.htaccess")
    for item in (SHARED / "public").glob("*"):
        shutil.copyfile(item, dest / item.name)
    if "package" not in args.skip:
        package(dest, args.work / "sochi-staging")


if __name__ == "__main__":
    main()
