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
from decimal import ROUND_HALF_UP, Decimal
from itertools import pairwise
from pathlib import Path
from urllib.parse import urlencode, urlparse
from urllib.request import ProxyHandler, Request, build_opener
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[2]
SHARED = ROOT / "infra/shared"
PUBLIC = ROOT / "apps/web/public"
TILES = ROOT / "services/tiles/data"
SITE = "https://sochi.domavoice.ru"
INDEXNOW_KEY = "7b4e9c2a1d8f4063a5c1e9d2b704f836"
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


def planner_coordinate(value: float) -> str:
    # Match Number.toFixed(5) on the original binary number, including ties.
    return str(Decimal.from_float(value).quantize(Decimal("0.00001"), rounding=ROUND_HALF_UP))


def catalog_tracks(dest: Path, component: str, engine: str) -> None:
    """Keep the exact catalogue lines, including ordered stops on out-and-back walks."""
    marker = '"routes":[{"starter":'
    if component.count(marker) != 1:
        raise ValueError("Check the exported route catalogue format")
    entries, _ = json.JSONDecoder().raw_decode(component, component.index(marker) + len('"routes":'))
    keys: set[str] = set()
    lines: list[str] = []
    for entry in entries:
        starter, track = entry["starter"], entry["route"]
        points, mode = starter["points"], starter["mode"]
        coordinates = track["geometry"]["coordinates"]
        query = urlencode({
            "profile": mode, "point": [f"{p['lat']},{p['lng']}" for p in points],
            "points_encoded": "false", "elevation": "true", "instructions": "false", "details": "leg_distance",
        }, doseq=True)
        with HTTP.open(f"{engine.rstrip('/')}/route?{query}", timeout=80) as response:
            path = json.load(response)["paths"][0]
        legs = path["details"]["leg_distance"]
        if (mode != track["mode"] or len(legs) != len(points) - 1
                or [p[:2] for p in path["points"]["coordinates"]] != coordinates
                or not legs or legs[0][0] != 0 or legs[-1][1] != len(coordinates) - 1
                or any(start > end for start, end, _ in legs)
                or any(a[1] != b[0] for a, b in pairwise(legs))):
            raise ValueError(f"GraphHopper legs no longer match {starter['slug']}")
        track["stopIndices"] = [0, *(leg[1] for leg in legs)]
        key = mode + ":" + "_".join(
            f"{planner_coordinate(p['lat'])},{planner_coordinate(p['lng'])}" for p in points
        )
        if key in keys:
            raise ValueError(f"Duplicate planner URL for {starter['slug']}")
        keys.add(key)
        lines.append(key + "\t" + json.dumps(track, separators=(",", ":"), allow_nan=False) + "\n")
    save(dest / "atlas/starters.tsv", "".join(lines))
    print(f"Catalogue tracks: {len(lines)}")


def snapshot(dest: Path, engine: str, postgres_container: str = "bigsochi-postgres-1") -> None:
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
        if path == "/routes":
            catalog_tracks(dest, component, engine)
        save(dest / "pages" / f"{name}.html", html)
        save(dest / "pages" / f"{name}.rsc", component)
        md_path = "/index.md" if path in ("", "/") else f"{path}.md"
        markdown = fetch(md_path)
        if not markdown.startswith("---\n"):
            raise ValueError(f"Failed to render Markdown twin {md_path}")
        save(dest / "pages" / f"{name}.md", markdown)
    save(dest / "sitemap.xml", sitemap.replace("</urlset>", f"<url><loc>{SITE}/polet/</loc></url></urlset>"))
    llms_txt = fetch("/llms.txt")
    save(dest / "llms.txt", llms_txt)
    save(dest / ".well-known/llms.txt", llms_txt)
    for filename in ("llms-full.txt", "feed.xml", "feed.json", "robots.txt"):
        save(dest / filename, fetch("/" + filename))
    save(dest / f"{INDEXNOW_KEY}.txt", INDEXNOW_KEY)
    for name in ("pois", "developments"):
        save(dest / "atlas" / (name + ".json"), fetch("/api/" + name))
    # Export an explicit allowlist. Do not copy drafts, admin accounts, or SQL backups.
    sql = """SELECT json_agg(t) FROM (
        SELECT id::text, name, category::text AS kind, st_x(geom) AS lng, st_y(geom) AS lat,
               'poi' AS source, tier::text, elevation_m AS "elevationM" FROM poi WHERE status='published'
        UNION ALL
        SELECT id::text, name, kind::text, st_x(geom), st_y(geom), 'place', 'standard', null FROM place
    ) t"""
    data = subprocess.check_output(["docker", "exec", postgres_container, "psql", "-XAt",
                                    "-U", "bigsochi", "-d", "bigsochi", "-c", sql])
    places = json.loads(data)
    save(dest / "atlas/search.json", json.dumps(places, ensure_ascii=False, separators=(",", ":")))
    print(f"Published POIs and places: {len(places)}")


# Built on the server from parts: each transfer in the ISPmanager desktop file
# picker is limited to 5 MiB. index.php knows the same names.
ARCHIVES = {
    "map": (TILES / "sochi.pmtiles", "sochi.pmtiles"),
    "relief-v1-": (PUBLIC / "map/relief-v1/dem.pmtiles", "map/relief-v1/dem.pmtiles"),
}
PART_BYTES = 4_800_000


def split_archive(source: Path, atlas: Path, stem: str) -> int:
    """Write numbered parts, the checksum of the whole file and the part count."""
    data = source.read_bytes()
    count = -(-len(data) // PART_BYTES)
    for old in atlas.glob(f"{stem}[0-9]*.part"):
        old.unlink()
    for i in range(count):
        (atlas / f"{stem}{i}.part").write_bytes(data[i * PART_BYTES:(i + 1) * PART_BYTES])
    save(atlas / f"{stem.rstrip('-')}.sha256", f"{hashlib.sha256(data).hexdigest()} {count}")
    return count


def assets(dest: Path, local: bool) -> None:
    static = dest / "_next/static"
    static.mkdir(parents=True, exist_ok=True)
    if local:
        shutil.copytree(ROOT / "apps/web/.next/static", static, dirs_exist_ok=True)
    else:
        subprocess.run(["docker", "cp", "bigsochi-web-1:/app/apps/web/.next/static/.", str(static)], check=True)
    for filename in ("manifest.webmanifest", "sw.js"):
        shutil.copyfile(PUBLIC / filename, dest / filename)
    for name in ("map", "hero", "brand"):
        shutil.copytree(PUBLIC / name, dest / name, dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns("dem.pmtiles"))
    shutil.copytree(TILES / "fonts", dest / "fonts", dirs_exist_ok=True)
    for stem, (source, _) in ARCHIVES.items():
        print(f"{source.name}: {split_archive(source, dest / 'atlas', stem)} parts")


def favicon(dest: Path) -> None:
    shutil.copyfile(PUBLIC / "favicon.ico", dest / "favicon.ico")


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
    assembled = {dest / target for _, target in ARCHIVES.values()}
    bundles: dict[str, list[Path]] = {}
    for item in sorted(dest.rglob("*")):
        if not item.is_file() or item in assembled or item.name == "flight-link.js":
            continue
        name = item.relative_to(dest).parts[0]
        if name == "_next" and "admin" in item.relative_to(dest).parts:
            continue
        if name == "atlas" and item.name == "starters.tsv":
            name = "pages"
        elif name == "hero" and item.parent.name == "flight-v1":
            name = "story"
        elif name == "polet" and item.name in ("caucasus.jpg", "city.bin", "layers.webp"):
            name = "satellite"
        elif name == "map" and item.parent.name == "region-v1":
            name = "region"
        elif name == "atlas" and item.suffix in {".net", ".bin", ".part"}:
            name = item.stem
        elif name not in ("fonts", "hero", "polet", "_next", "pages", "brand"):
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
    parser.add_argument("--graphhopper-url", default="http://127.0.0.1:8989", help="Same graph as the Next build")
    parser.add_argument("--postgres-container", default="bigsochi-postgres-1", help="Docker container running bigsochi Postgres")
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
        snapshot(dest, args.graphhopper_url, args.postgres_container)
    if "assets" not in args.skip:
        assets(dest, bool(args.local_port))
    favicon(dest)
    if "game" not in args.skip:
        subprocess.run([sys.executable, ROOT / "scripts/prepare-sochi-flight.py", dest / "polet",
                        "--work", args.work, "--site-assets"], check=True)
    for item in (SHARED / "public").glob("*"):
        shutil.copyfile(item, dest / item.name)
    if "package" not in args.skip:
        package(dest, args.work / "sochi-staging")


if __name__ == "__main__":
    main()
