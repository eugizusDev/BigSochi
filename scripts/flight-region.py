"""Self-hosted Caucasus relief and biomes for the 400 km flight envelope.

Copernicus GLO-90 is PixelIsPoint; ESA WorldCover 2021 v200 is PixelIsArea.
Each PNG stores whole metres in RG (big endian) and the cover class in B.
Keep only a one-degree DEM and one three-degree land-cover overview in RAM.
"""

import argparse
import hashlib
import io
import json
import math
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image
from scipy.ndimage import gaussian_filter

DEM = "https://copernicus-dem-90m.s3.amazonaws.com/"
COVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/"
PREFIX = "v200/2021/map/ESA_WorldCover_10m_2021_v200_"
WEST, EAST, SOUTH, NORTH = 32, 47, 38, 49
RATE, TILE = 1200, 240
X_STEP, Y_STEP = 10, 8
COLS, ROWS = (EAST - WEST) * RATE, (NORTH - SOUTH) * RATE


def near_flight(lon, lat):
    a, b = math.radians(lat), math.radians(43.6)
    h = math.sin((a - b) / 2) ** 2 + math.cos(a) * math.cos(b) * math.sin(math.radians(lon - 39.73) / 2) ** 2
    # Keep a band beyond the limit for the chase camera and nearby slopes.
    return 12742 * math.asin(math.sqrt(h)) < 435


def cached(path, url, end=None):
    if path.exists() and (end is None or path.stat().st_size == end):
        return path.read_bytes()
    headers = {"Range": f"bytes=0-{end - 1}"} if end else {}
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90) as response:
                if end and response.status != 206:
                    raise OSError("Server ignored COG range")
                data = response.read(end + 1 if end else None)
                if end and len(data) != end:
                    raise OSError("Incomplete COG range")
                if len(data) != int(response.headers.get("Content-Length", len(data))):
                    raise OSError("Truncated COG response")
            temp = path.with_suffix(".part")
            temp.write_bytes(data)
            temp.replace(path)
            return data
        except (OSError, EOFError):
            if attempt == 2:
                raise


def cover_sheet(cache, lat, lon, level=3):
    side = 36000 >> level
    name = f"N{lat:02}E{lon:03}"
    key = f"{PREFIX}{name}_Map.tif"
    prefix = f"{PREFIX}N{lat:02}E"
    listing = cached(cache / f"cover-{lat}.xml", f"{COVER}?list-type=2&prefix={prefix}")
    if key not in {e.text for e in ET.fromstring(listing).findall(".//{*}Key")}:
        return np.full((side, side), 80, np.uint8)  # all sea
    # Read only the header, offset tables and requested overview levels.
    header = cached(cache / f"{name}.header", COVER + key, 65536)
    with tifffile.TiffFile(io.BytesIO(header)) as tif:
        page = tif.pages[level]
        if page.shape != (side, side) or tif.pages[0].tags["ModelTiepointTag"].value[3:5] != (lon, lat + 3):
            raise ValueError(f"{name}: unexpected WorldCover grid")
        end = max(i + n for i, n in zip(page.dataoffsets, page.databytecounts))
    suffix = "overview" if level == 3 else f"level{level}"
    data = cached(cache / f"{name}.{suffix}", COVER + key, end)
    with tifffile.TiffFile(io.BytesIO(data)) as tif:
        return tif.pages[level].asarray(maxworkers=1)


def water_tiles(cache, tiles):
    """Reduce WorldCover water to fractional coverage on the RGBNIR grid.

    Both products are PixelIsArea. Each composite pixel covers four samples
    of the 2x land-cover overview. No interpolation between class numbers.
    """
    folder = cache / "water"
    folder.mkdir(exist_ok=True)
    sheets = {}
    for x, y in tiles:
        col, row = WEST * 5 + x, NORTH * 5 - 1 - y
        key = row // 15 * 3, col // 15 * 3
        sheets.setdefault(key, []).append((x, y, col % 15, 14 - row % 15))
    for key, group in sorted(sheets.items()):
        sheet = cover_sheet(cache, *key, level=1)
        for x, y, i, j in group:
            window = sheet[j*1200:(j+1)*1200, i*1200:(i+1)*1200]
            wet = np.uint8(window == 80) * 255
            image = Image.fromarray(wet).resize((600, 600), Image.Resampling.BOX)
            image.save(folder / f"{x}-{y}.png", compress_level=2)
        del sheet


def cover_degree(sheet, south, west, rate):
    side = sheet.shape[0] // 3
    indices = np.floor(np.arange(rate) * side / rate).astype(int)
    return sheet[np.ix_(indices + (2 - south % 3) * side, indices + west % 3 * side)]


def read_dem(data, south, west):
    with tifffile.TiffFile(io.BytesIO(data)) as tif:
        page = tif.pages[0]
        if page.shape != (RATE, RATE) or page.tags["ModelTiepointTag"].value[3:5] != (west, south + 1):
            raise ValueError(f"Unexpected GLO-90 grid at {west}, {south}")
        return np.maximum(0, np.nan_to_num(page.asarray(), nan=0))


def write_png(path, heights, cover):
    h = np.clip(np.rint(heights), 0, 65535).astype(np.uint16)
    rgb = np.stack((h >> 8, h & 255, cover), axis=-1).astype(np.uint8)
    Image.fromarray(rgb).save(path, compress_level=4)


def subdivide(folder, dem, cover, x, y, tiles):
    for j in range(0, RATE, TILE):
        for i in range(0, RATE, TILE):
            if not near_flight(WEST + (x + i + TILE / 2) / RATE, NORTH - (y + j + TILE / 2) / RATE):
                continue
            heights = dem[j:j + TILE, i:i + TILE]
            if heights.max() <= .5:
                continue
            tx, ty = (x + i) // TILE, (y + j) // TILE
            write_png(folder / f"{tx}-{ty}.png", heights, cover[j:j + TILE, i:i + TILE])
            tiles.append([tx, ty])


def build(output, cache, compact):
    folder = output / "region"
    folder.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    names = set(cached(cache / "tileList.txt", DEM + "tileList.txt").decode().splitlines())
    sources = {}
    for south in range(SOUTH, NORTH):
        for west in range(WEST, EAST):
            name = f"Copernicus_DSM_COG_30_N{south}_00_E{west:03}_00_DEM"
            if name in names:
                sources[south, west] = name

    def download(name):
        cached(cache / f"{name}.tif", f"{DEM}{name}/{name}.tif")

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(download, sources.values()))
    elevation = np.zeros((ROWS // Y_STEP, COLS // X_STEP), np.float32)
    classes = np.full(elevation.shape, 80, np.uint8)
    digest, tiles = hashlib.sha256(), []
    sheet_key = None
    for south, west in sorted(sources, key=lambda p: (p[0] // 3, p[1] // 3)):
        key = (south // 3 * 3, west // 3 * 3)
        if sheet_key != key:
            sheet_key, sheet = key, cover_sheet(cache, *key)
        cover = cover_degree(sheet, south, west, RATE)
        dem = read_dem((cache / f"{sources[south, west]}.tif").read_bytes(), south, west)
        x, y = (west - WEST) * RATE, (NORTH - south - 1) * RATE
        window = np.s_[y // Y_STEP:(y + RATE) // Y_STEP, x // X_STEP:(x + RATE) // X_STEP]
        elevation[window] = gaussian_filter(dem, (3, 4), mode="nearest")[::Y_STEP, ::X_STEP]
        classes[window] = cover[::Y_STEP, ::X_STEP]
        digest.update(dem)
        digest.update(cover)
        if not compact:
            subdivide(folder, dem, cover, x, y, tiles)
    write_png(folder / "base.png", elevation, classes)
    meta = dict(version=digest.hexdigest()[:12], photoDetail=not compact, west=WEST, north=NORTH, cols=COLS, rows=ROWS,
                tile=TILE, lonRate=RATE, latRate=RATE, stepX=X_STEP, stepY=Y_STEP, tiles=tiles)
    (folder / "index.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")
    if not compact:
        water_tiles(cache, tiles)
    print(f"Regional relief: {len(sources)} GLO-90 sheets, {len(tiles)} tiles, base {elevation.shape}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--compact", action="store_true", help="Ship the regional overview only")
    args = parser.parse_args()
    build(args.output, args.work / "region", args.compact)
