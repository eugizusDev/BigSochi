"""Package only /polet/ for a shared host, then verify the staged or live URLs."""

import argparse
import hashlib
import http.client
import json
import shutil
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

from build import SHARED, SITE, package, save


def checksums(root: Path) -> dict[str, str]:
    return {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(root.rglob("*")) if p.is_file()}


def check_archives(work: Path, expected: dict[str, str]) -> None:
    seen = set()
    for path in [*sorted((work / "assets").glob("*.zip")), work / "switch.zip"]:
        with zipfile.ZipFile(path) as archive:
            for name in archive.namelist():
                if name in seen or hashlib.sha256(archive.read(name)).hexdigest() != expected.get(name):
                    raise ValueError(f"Bad or duplicate file: {name}")
                seen.add(name)
    if seen != expected.keys():
        raise ValueError(f"Missing files: {expected.keys() - seen}")


def prepare(work: Path, source: Path, cover: Path | None, brand: bool) -> None:
    if work.resolve().is_relative_to(source.resolve()) or work.exists():
        raise ValueError("Choose a new release directory outside the flight build")
    if not (source / "region/index.json").exists() or not (source / "flight.js").exists():
        raise ValueError("Expected a complete static flight build")
    public = work / "public"
    staging = public / "polet/staging"
    shutil.copytree(source, staging)
    html = (staging / "index.html").read_text(encoding="utf-8")
    if brand:
        html = html.replace('<link rel="icon" href="data:,">',
                            '<link rel="icon" href="/brand/v1/icon-192.png">\n'
                            '  <link rel="stylesheet" href="/brand/v1/identity.css">')
    if cover:
        from PIL import Image, ImageOps
        with Image.open(cover) as image:
            card = ImageOps.fit(image.convert("RGB"), (1200, 630), Image.Resampling.LANCZOS)
            card.save(staging / "flight-card.jpg", quality=92, optimize=True)
    save(staging / "index.html", html.replace("<head>", '<head>\n  <meta name="robots" content="noindex">'))
    digest = hashlib.sha256(json.dumps(checksums(staging), sort_keys=True).encode()).hexdigest()
    version = f"v-{digest[:12]}"
    staging.rename(staging.with_name(version))
    # Package the self-contained preview first. No staged ZIP can overwrite
    # the current index, shared planner data or another release's modules.
    package(public, work / "assets")
    head = f'<head>\n  <base href="./{version}/">'
    if cover:
        head += (f'\n  <meta property="og:image" content="{SITE}/polet/{version}/flight-card.jpg">'
                 '\n  <meta property="og:image:width" content="1200">'
                 '\n  <meta property="og:image:height" content="630">'
                 '\n  <meta name="twitter:card" content="summary_large_image">')
    entry = public / "polet/index.html"
    save(entry, html.replace("<head>", head))
    with zipfile.ZipFile(work / "switch.zip", "w", zipfile.ZIP_DEFLATED) as z:
        z.write(entry, "polet/index.html")
    # One-time Apache setup, separate from both the public asset manifest and
    # the single-file switch. A .htaccess file cannot be verified via HTTP GET.
    with zipfile.ZipFile(work / "cache-policy.zip", "w", zipfile.ZIP_DEFLATED) as z:
        z.write(SHARED / "flight.htaccess", "polet/.htaccess")
    files = checksums(public)
    check_archives(work, files)
    save(work / "sha256.json", json.dumps(files, indent=2))
    print(f"{len(files)} verified files. Preview: {SITE}/polet/{version}/")


def verify(work: Path, origin: str, live: bool) -> None:
    url = urlsplit(origin)
    if url.scheme not in ("http", "https") or url.path.strip("/") or not url.hostname:
        raise ValueError("Expected a site origin without a path")
    files = json.loads((work / "sha256.json").read_text())
    entry = files.pop("polet/index.html")
    targets = [("polet/", entry)] if live else list(files.items())
    client = http.client.HTTPSConnection if url.scheme == "https" else http.client.HTTPConnection

    def check(batch: list[tuple[str, str]]) -> None:
        connection = client(url.hostname, url.port, timeout=30)
        try:
            for name, digest in batch:
                for attempt in range(2):
                    try:
                        connection.request("GET", "/" + name, headers={"Cache-Control": "no-cache"})
                        response = connection.getresponse()
                        data = response.read()
                        break
                    except (OSError, http.client.HTTPException):
                        connection.close()
                        if attempt:
                            raise
                if response.status != 200 or hashlib.sha256(data).hexdigest() != digest:
                    raise ValueError(f"Mismatch at /{name} (HTTP {response.status})")
                if live and origin.rstrip("/") == SITE:
                    policy = response.getheader("Cache-Control", "").lower()
                    if not {"no-cache", "no-store"}.intersection(d.strip() for d in policy.split(",")):
                        raise ValueError("The live /polet/ entry can go stale. Check polet/.htaccess.")
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(check, (targets[i::4] for i in range(4))))
    print(f"{origin}: verified {len(targets)} files")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("work", type=Path)
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--prepare", type=Path, metavar="FLIGHT_DIRECTORY")
    mode.add_argument("--verify", metavar="SITE_ORIGIN", help="Check all staged resources via HTTP")
    mode.add_argument("--live", metavar="SITE_ORIGIN", help="Check the active /polet/ entry point")
    cli.add_argument("--brand", action="store_true", help="Site already serves BigSochi brand/v1")
    cli.add_argument("--cover", type=Path, help="In-game JPEG for a 1200x630 social preview")
    args = cli.parse_args()
    if args.prepare:
        prepare(args.work, args.prepare, args.cover, args.brand)
    else:
        verify(args.work, args.verify or args.live, bool(args.live))
