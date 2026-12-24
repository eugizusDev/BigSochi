"""Bake the self-hosted elevation archive for the planner map.

    uv pip install numpy scipy Pillow tifffile imagecodecs pmtiles pytest
    python scripts/sochi-map-relief.py out/relief

Writes apps/web/public/map/relief-v1/dem.pmtiles: terrarium heights as
lossless WebP on the Web Mercator grid. Zooms 10-12 cover Greater Sochi from
Copernicus GLO-30 (30 m); zooms 7-9 cover the whole 400 km schematic from the
Mapzen Terrarium z10 tiles that scripts/sochi-regional-relief.py caches, so a
tilted camera never looks over the edge of the local survey. The client
upsamples a missing tile from its nearest ancestor.

Produced using Copernicus WorldDEM-30 (c) DLR e.V. 2010-2014 and (c) Airbus
Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European
Union and ESA; all rights reserved.
"""

import argparse
import io
import math
import urllib.request
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "apps/web/public/map/relief-v1/dem.pmtiles"
SIZE = 256
STEP_M = 0.25
# Local survey. The GLO-30 cells reach 39-41 E and 43-45 N.
WEST, SOUTH, EAST, NORTH = 39.0, 43.2, 40.9, 44.25
LOCAL_ZOOMS = {10: 2.4, 11: 1.2, 12: 0.6}  # zoom -> low-pass sigma in 1" samples
GLO_WEST, GLO_NORTH, GLO_RATE = 39, 45, 3600
GLO_URL = "https://copernicus-dem-30m.s3.amazonaws.com/{0}/{0}.tif"
# Same window as scripts/sochi-regional-relief.py: Terrarium z10 tiles.
REGION_X, REGION_Y, REGION_TILES, REGION_ZOOM = 614, 363, 22, 10
REGION_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/{}/{}.png"
REGION_ZOOMS = (7, 8, 9)

Tile = tuple[int, int, int]


def quantise(heights: np.ndarray) -> np.ndarray:
    """Metres -> terrarium RGB in STEP_M steps; sea and negative noise at 0."""
    value = np.round(np.maximum(heights, 0) / STEP_M) * STEP_M + 32768
    red = value // 256
    green = np.floor(value - red * 256)
    blue = (value - red * 256 - green) * 256
    return np.stack((red, green, blue), axis=-1).astype(np.uint8)


def decode(rgb: np.ndarray) -> np.ndarray:
    r, g, b = np.moveaxis(rgb.astype(np.float64), -1, 0)
    return r * 256 + g + b / 256 - 32768


def tile_of(lon: float, lat: float, zoom: int) -> tuple[int, int]:
    n = 2**zoom
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return int((lon + 180) / 360 * n), int(y)


def pixel_centres(zoom: int, x: int, y: int) -> tuple[np.ndarray, np.ndarray]:
    """Longitudes of the columns and latitudes of the rows of a tile."""
    n = 2**zoom
    at = (np.arange(SIZE) + 0.5) / SIZE
    lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (y + at) / n))))
    return (x + at) / n * 360 - 180, lat


def download(url: str, target: Path) -> Path:
    if not target.exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        part = target.with_suffix(".part")
        with urllib.request.urlopen(url, timeout=120) as response, part.open("wb") as out:
            while chunk := response.read(1 << 20):
                out.write(chunk)
        part.replace(target)
    return target


def survey(cache: Path) -> np.ndarray:
    """GLO-30 for 39-41 E, 43-45 N as one north-up array."""
    import tifffile

    rows = []
    for lat in (44, 43):
        cells = []
        for lon in (39, 40):
            name = f"Copernicus_DSM_COG_10_N{lat}_00_E0{lon}_00_DEM"
            path = download(GLO_URL.format(name), cache / "copernicus" / f"{name}.tif")
            data = tifffile.imread(path)
            if data.shape != (GLO_RATE, GLO_RATE):
                raise ValueError(f"Unexpected GLO-30 grid: {name} {data.shape}")
            cells.append(np.nan_to_num(data).astype(np.float32))
        rows.append(np.hstack(cells))
    return np.vstack(rows)


def region(cache: Path) -> np.ndarray:
    """Terrarium z10 mosaic of the 400 km schematic."""
    def load(index: int) -> np.ndarray:
        x, y = REGION_X + index % REGION_TILES, REGION_Y + index // REGION_TILES
        path = download(REGION_URL.format(x, y), cache / "terrarium10" / f"{x}-{y}.png")
        with Image.open(path) as image:
            return decode(np.asarray(image.convert("RGB"))).astype(np.float32)

    with ThreadPoolExecutor(6) as pool:
        tiles = list(pool.map(load, range(REGION_TILES**2)))
    rows = [np.hstack(tiles[i:i + REGION_TILES]) for i in range(0, len(tiles), REGION_TILES)]
    return np.maximum(0, np.vstack(rows))


def region_tile(mosaic: np.ndarray, zoom: int, x: int, y: int) -> np.ndarray:
    """Average the z10 mosaic down; pixels beyond it stay at sea level."""
    k = 2 ** (REGION_ZOOM - zoom)
    top, left = (y * k - REGION_Y) * SIZE, (x * k - REGION_X) * SIZE
    block = np.zeros((SIZE * k, SIZE * k), np.float32)
    y0, y1 = max(0, top), min(mosaic.shape[0], top + SIZE * k)
    x0, x1 = max(0, left), min(mosaic.shape[1], left + SIZE * k)
    if y0 < y1 and x0 < x1:
        block[y0 - top:y1 - top, x0 - left:x1 - left] = mosaic[y0:y1, x0:x1]
    return block.reshape(SIZE, k, SIZE, k).mean(axis=(1, 3))


def region_at(mosaic: np.ndarray, lon: np.ndarray, lat: np.ndarray) -> np.ndarray:
    n = 2**REGION_ZOOM * SIZE
    px = (lon + 180) / 360 * n - REGION_X * SIZE - 0.5
    py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n - REGION_Y * SIZE - 0.5
    return map_coordinates(mosaic, np.meshgrid(py, px, indexing="ij"), order=1, mode="nearest")


def local_tile(source: np.ndarray, mosaic: np.ndarray, zoom: int, x: int, y: int) -> np.ndarray:
    """GLO-30 inside its cells, the regional mosaic outside them."""
    lon, lat = pixel_centres(zoom, x, y)
    row, col = (GLO_NORTH - lat) * GLO_RATE, (lon - GLO_WEST) * GLO_RATE
    grid = np.meshgrid(row, col, indexing="ij")
    heights = map_coordinates(source, grid, order=1, mode="nearest")
    outside = (grid[0] < 0) | (grid[0] > source.shape[0] - 1) | (grid[1] < 0) | (grid[1] > source.shape[1] - 1)
    if outside.any():
        heights = np.where(outside, region_at(mosaic, lon, lat), heights)
    return heights


def plan() -> Iterator[Tile]:
    k = REGION_X, REGION_Y, REGION_X + REGION_TILES - 1, REGION_Y + REGION_TILES - 1
    for zoom in REGION_ZOOMS:
        s = REGION_ZOOM - zoom
        for x in range(k[0] >> s, (k[2] >> s) + 1):
            for y in range(k[1] >> s, (k[3] >> s) + 1):
                yield zoom, x, y
    for zoom in LOCAL_ZOOMS:
        (x0, y0), (x1, y1) = tile_of(WEST, NORTH, zoom), tile_of(EAST, SOUTH, zoom)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                yield zoom, x, y


def encode(heights: np.ndarray) -> bytes:
    out = io.BytesIO()
    Image.fromarray(quantise(heights)).save(out, "WEBP", lossless=True, quality=80, method=5)
    return out.getvalue()


def write_archive(tiles: dict[Tile, bytes], output: Path) -> None:
    from pmtiles.tile import Compression, TileType, zxy_to_tileid
    from pmtiles.writer import Writer

    west, north = REGION_X / 2**REGION_ZOOM * 360 - 180, pixel_centres(REGION_ZOOM, 0, REGION_Y)[1][0]
    east = (REGION_X + REGION_TILES) / 2**REGION_ZOOM * 360 - 180
    south = pixel_centres(REGION_ZOOM, 0, REGION_Y + REGION_TILES - 1)[1][-1]
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("wb") as file:
        writer = Writer(file)
        for tile in sorted(tiles, key=lambda t: zxy_to_tileid(*t)):
            writer.write_tile(zxy_to_tileid(*tile), tiles[tile])
        writer.finalize({
            "tile_type": TileType.WEBP, "tile_compression": Compression.NONE,
            "min_zoom": min(REGION_ZOOMS), "max_zoom": max(LOCAL_ZOOMS),
            "min_lon_e7": round(west * 1e7), "min_lat_e7": round(south * 1e7),
            "max_lon_e7": round(east * 1e7), "max_lat_e7": round(north * 1e7),
            "center_zoom": 10, "center_lon_e7": 397231090, "center_lat_e7": 435854823,
        }, {"name": "BigSochi relief", "encoding": "terrarium",
            "attribution": "Copernicus DEM GLO-30 (c) DLR e.V. 2010-2014, Airbus 2014-2018; Mapzen Terrain Tiles"})


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("cache", type=Path, help="Private cache with copernicus/ and terrarium10/")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    source, mosaic = survey(args.cache), region(args.cache)
    levels = {zoom: gaussian_filter(source, sigma) for zoom, sigma in LOCAL_ZOOMS.items()}

    def bake(tile: Tile) -> tuple[Tile, bytes]:
        zoom, x, y = tile
        if zoom in levels:
            return tile, encode(local_tile(levels[zoom], mosaic, zoom, x, y))
        return tile, encode(region_tile(mosaic, zoom, x, y))

    with ThreadPoolExecutor(4) as pool:
        tiles = dict(pool.map(bake, plan()))
    write_archive(tiles, args.output)
    print(f"{len(tiles)} tiles, {args.output.stat().st_size / 1e6:.1f} MB -> {args.output}")


if __name__ == "__main__":
    main()
