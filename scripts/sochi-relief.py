"""Build the 30 m flight relief from Copernicus GLO-30.

    python -m pip install numpy scipy Pillow tifffile imagecodecs
    python scripts/sochi-relief.py OUTPUT --work WORK

Writes OUTPUT/relief/z0/{tx}-{ty}.png (terrarium RGB, 256x256 samples on a
1.5" lon x 1" lat grid), OUTPUT/relief/index.json and the coarse 3" grid
OUTPUT/terrain.i16 + terrain.json used for the first frame and the far
terrain. The DEM is downloaded once into WORK/copernicus/.

Produced using Copernicus WorldDEM-30 (c) DLR e.V. 2010-2014 and (c) Airbus
Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European
Union and ESA; all rights reserved.
"""

import argparse
import hashlib
import json
import math
import shutil
import struct
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, gaussian_filter, gaussian_filter1d, grey_opening

WEST, SOUTH, EAST, NORTH = 39.0, 43.3, 40.4, 44.1
LON_RATE, LAT_RATE = 2400, 3600  # fine samples per degree
COARSE_RATE = 1200
TILE = 256
COLS = round((EAST - WEST) * LON_RATE) + 1
ROWS = round((NORTH - SOUTH) * LAT_RATE) + 1


def encode_terrarium(heights: np.ndarray) -> np.ndarray:
    """Metres -> terrarium RGB (R*256 + G + B/256 - 32768), 1/256 m steps."""
    value = np.clip(heights.astype(np.float64) + 32768.0, 0.0, 65535.99609375)
    whole = np.floor(value)
    red = np.floor(whole / 256.0)
    green = whole - red * 256.0
    blue = np.floor((value - whole) * 256.0)
    return np.stack((red, green, blue), axis=-1).astype(np.uint8)


def decode_terrarium(rgb: np.ndarray) -> np.ndarray:
    channels = rgb.astype(np.float64)
    metres = channels[..., 0] * 256.0 + channels[..., 1] + channels[..., 2] / 256.0 - 32768.0
    return metres.astype(np.float32)


def fine_lonlat(cols: int, rows: int) -> tuple[np.ndarray, np.ndarray]:
    """Sample positions of the fine grid: west->east columns, north->south rows."""
    return WEST + np.arange(cols) / LON_RATE, NORTH - np.arange(rows) / LAT_RATE


def coarse_from_fine(fine: np.ndarray) -> np.ndarray:
    """The 3" grid (1681 x 961) at the fine samples it coincides with.

    Every coarse sample sits on a fine one (2 fine columns, 3 fine rows per
    coarse step), so far and near terrain agree there; the low-pass only keeps
    the subsampling from aliasing ridges into noise.
    """
    smooth = gaussian_filter(fine.astype(np.float32), sigma=(1.2, 0.8), mode="nearest")
    coarse = smooth[::LAT_RATE // COARSE_RATE, ::LON_RATE // COARSE_RATE]
    return np.clip(np.round(coarse), -32768, 32767).astype(np.int16)


def debump(heights: np.ndarray, mask: np.ndarray, size_px: int) -> np.ndarray:
    """Flatten DSM building bumps: a grey opening, applied only under footprints."""
    opened = grey_opening(heights, size=(size_px, size_px))
    return np.where(mask, opened, heights)


def level_sea(heights: np.ndarray, coast: np.ndarray) -> np.ndarray:
    """Remove offshore DSM bumps under quays before deriving either DEM level.

    Match pixel() in sochi-layers.py. Only its red sea channel is passed in:
    neither an inland lake nor a river should be cut down to Black Sea level.
    """
    rows, cols = heights.shape
    h, w = coast.shape
    x = np.rint(np.linspace(0, w, cols)).astype(int).clip(0, w-1)
    y = np.rint(np.linspace(0, h, rows)).astype(int).clip(0, h-1)
    return np.where(coast[np.ix_(y, x)] > 0, 0, heights)


def tile_view(heights: np.ndarray, tx: int, ty: int, tile: int = TILE) -> np.ndarray:
    block = heights[ty * tile:(ty + 1) * tile, tx * tile:(tx + 1) * tile]
    pad = ((0, tile - block.shape[0]), (0, tile - block.shape[1]))
    return np.pad(block, pad, mode="edge")


def is_sea_tile(block: np.ndarray) -> bool:
    return bool(np.all(block <= 0.5))


# --- Copernicus GLO-30 download and mosaic --------------------------------

ROOT = Path(__file__).resolve().parents[1]
DEM_URL = "https://copernicus-dem-30m.s3.amazonaws.com/{0}/{0}.tif"
DEM_RATE = 3600  # GLO-30 samples per degree (1"), PixelIsPoint
DEM_TILES = {  # (lat, lon) of the tile's south-west degree -> name
    (lat, lon): f"Copernicus_DSM_COG_10_N{lat}_00_E0{lon}_00_DEM"
    for lat in (43, 44) for lon in (39, 40)
}
# The 14 bytes per house written by scripts/sochi-buildings.py.
HOUSE = struct.Struct("<iiHHBB")
EAST_M_PER_DEG, NORTH_M_PER_DEG = 80485, 111132
ORIGIN_LON, ORIGIN_LAT = 39.7, 43.7


def remote_size(url: str) -> int:
    request = urllib.request.Request(url, method="HEAD")
    with urllib.request.urlopen(request, timeout=60) as response:
        return int(response.headers["Content-Length"])


def fetch_cog(name: str, cache: Path) -> Path:
    """Download one GLO-30 tile once, resuming a partial file."""
    cache.mkdir(parents=True, exist_ok=True)
    target, url = cache / f"{name}.tif", DEM_URL.format(name)
    total = remote_size(url)
    for attempt in range(3):
        have = target.stat().st_size if target.exists() else 0
        if have == total:
            return target
        if have > total:
            target.unlink()
            have = 0
        request = urllib.request.Request(url, headers={"Range": f"bytes={have}-"})
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                # A 200 means the server ignored Range: start over.
                mode = "ab" if response.status == 206 else "wb"
                with open(target, mode) as out:
                    shutil.copyfileobj(response, out, 1 << 20)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
            print(f"{name}: attempt {attempt + 1} failed: {error}")
    if not target.exists() or target.stat().st_size != total:
        raise RuntimeError(f"Could not download {url}")
    return target


def read_dem(path: Path, south: int, west: int) -> np.ndarray:
    """A GLO-30 tile as float32 metres, rows north->south, sea and voids at 0."""
    import tifffile  # optional dependency, only needed when building

    with tifffile.TiffFile(path) as tif:
        page = tif.pages[0]
        scale = page.tags["ModelPixelScaleTag"].value
        tie = page.tags["ModelTiepointTag"].value
        if (abs(scale[0] * DEM_RATE - 1) > 1e-9 or abs(tie[3] - west) > 1e-9
                or abs(tie[4] - (south + 1)) > 1e-9 or page.shape != (DEM_RATE, DEM_RATE)):
            raise ValueError(f"Unexpected GLO-30 georeferencing in {path.name}")
        data = page.asarray().astype(np.float32)
    return np.maximum(np.nan_to_num(data, nan=0.0), 0.0)


def mosaic_fine(cache: Path) -> np.ndarray:
    """The fine grid (ROWS x COLS) from the four GLO-30 tiles.

    Rows coincide with 1" source rows; columns are 1.5" apart, so even ones
    land on a source sample and odd ones halfway between two. Source rows are
    counted from 45 N and columns from 39 E across the joined tiles.
    """
    top = round((45.0 - NORTH) * DEM_RATE)
    band = []
    for i, lat in enumerate((44, 43)):
        # Keep only this tile's share of the fine rows, so peak memory stays
        # near one tile instead of the whole 2x2 mosaic.
        lo, hi = max(0, top - i * DEM_RATE), min(DEM_RATE, top + ROWS - i * DEM_RATE)
        if lo < hi:
            strip = [read_dem(fetch_cog(DEM_TILES[lat, lon], cache), lat, lon)[lo:hi].copy()
                     for lon in (39, 40)]
            band.append(np.hstack(strip))
    source = np.vstack(band)
    if source.shape[0] != ROWS:
        raise ValueError(f"Mosaic has {source.shape[0]} rows, expected {ROWS}")
    source = gaussian_filter1d(source, sigma=0.5, axis=1, mode="nearest")
    cols = np.arange(COLS) * (DEM_RATE / LON_RATE)
    left = np.floor(cols).astype(int)
    frac = (cols - left).astype(np.float32)
    return source[:, left] * (1 - frac) + source[:, left + 1] * frac


def footprint_mask(city: Path) -> np.ndarray:
    """OSM building rectangles from city.bin, rasterised onto the fine grid."""
    picture = Image.new("L", (COLS, ROWS), 0)
    draw = ImageDraw.Draw(picture)
    data = city.read_bytes() if city.is_file() else b""
    px_x = EAST_M_PER_DEG / LON_RATE  # metres per fine column
    px_y = NORTH_M_PER_DEG / LAT_RATE  # metres per fine row
    for x, z, w, d, _height, turn in HOUSE.iter_unpack(data[:len(data) - len(data) % HOUSE.size]):
        angle = turn * math.pi / 255
        ux, uz = math.cos(angle), math.sin(angle)
        fx = (ORIGIN_LON - WEST) * LON_RATE + x / px_x
        fy = (NORTH - ORIGIN_LAT) * LAT_RATE + z / px_y
        corners = []
        for a, b in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)):
            dx, dz = a * w * ux - b * d * uz, a * w * uz + b * d * ux
            corners.append((fx + dx / px_x, fy + dz / px_y))
        draw.polygon(corners, fill=255)
    return binary_dilation(np.asarray(picture) > 0, iterations=1)


def railway_station_pad() -> np.ndarray:
    """Flat ground under the OSM station complex, including bilinear taps.

    Station building:part ways are not normal city.bin houses, so the usual
    DSM de-bump misses the 55 m clock tower. A two-sample apron makes the
    terrain agree with the single level foundation even at relief scale x5.
    """
    picture = Image.new("L", (COLS, ROWS), 0)
    draw = ImageDraw.Draw(picture)
    px_x, px_y = EAST_M_PER_DEG / LON_RATE, NORTH_M_PER_DEG / LAT_RATE
    x = (39.7280116 - WEST) * LON_RATE
    y = (NORTH - 43.5917093) * LAT_RATE
    angle = math.radians(73.1)
    c, s = math.cos(angle), math.sin(angle)
    points = []
    for u, v in ((-95, -7), (53, -7), (53, 47), (-95, 47)):
        points.append((x + (u*c + v*s)/px_x, y + (-u*s + v*c)/px_y))
    draw.polygon(points, fill=255)
    return binary_dilation(np.asarray(picture) > 0, iterations=2)


def level_railway_station(heights: np.ndarray) -> np.ndarray:
    pad = railway_station_pad()
    # Apply the same DEM preparation to a normal ground estimate; do not
    # treat the tower's measured roof return as the station foundation.
    opened = grey_opening(heights, size=(5, 5))
    level = float(np.median(opened[pad]))
    return np.where(pad, level, heights)


def level_city_sites(fine):
    """Remove roof returns under named sites and ripples in the bank roads.

    All corrections are local to the footprint/corridor. The river bed is
    kept and bridges are drawn separately from surveyed bank elevations.
    """
    from scipy.ndimage import distance_transform_edt
    from sochi_residences import MALL, SITES, plans
    survey = plans()

    def pixel(lon, lat):
        return (lon-WEST)*LON_RATE, (NORTH-lat)*LAT_RATE

    # Both banks between the mall and Plastunskaya. Fade the correction at
    # the ends of the window as well as across the carriageway.
    left, top = map(round, pixel(39.727, 43.618))
    right, bottom = map(round, pixel(39.740, 43.602))
    patch = fine[top:bottom, left:right]

    def lines(ways):
        mask = Image.new("L", (right-left, bottom-top))
        draw = ImageDraw.Draw(mask)
        for way in ways:
            points = [(x-left, y-top) for x, y in (pixel(*p) for p in way)]
            if len(points) > 1:
                draw.line(points, fill=255, width=1)
        return np.asarray(mask) > 0

    river = lines(survey.river)
    if river.any():
        roads = lines(survey.roads)
        bank = distance_transform_edt(~river)
        edge = np.zeros_like(roads)
        edge[1:-1, 1:-1] = True
        weight = (np.clip(1-distance_transform_edt(~roads)/2, 0, 1)
                  * np.clip((5-bank)/2, 0, 1) * np.minimum(bank, 1)
                  * np.minimum(distance_transform_edt(edge)/2, 1))
        smooth = gaussian_filter(grey_opening(patch, size=3), sigma=1.4)
        patch += weight*(smooth-patch)

    for osm_id in [MALL, *SITES]:
        ring = survey.rings[osm_id]
        xy = [pixel(*p) for p in ring]
        x0, y0 = (math.floor(min(axis))-7 for axis in zip(*xy))
        x1, y1 = (math.ceil(max(axis))+8 for axis in zip(*xy))
        patch = fine[y0:y1, x0:x1]
        picture = Image.new("L", (x1-x0, y1-y0))
        ImageDraw.Draw(picture).polygon([(x-x0,y-y0) for x,y in xy], fill=255)
        pad = np.asarray(picture) > 0
        apron = distance_transform_edt(~pad)
        # A large flat roof can occupy every sample inside the mall. Infer
        # its ground from the surrounding apron, never the roof median.
        opened = grey_opening(patch, size=7 if osm_id == MALL else 3)
        level = np.median(opened[(apron > 0) & (apron <= 2)])
        weight = np.clip(2-apron, 0, 1)
        patch += weight*(level-patch)
    return fine


# --- outputs ----------------------------------------------------------------

def write_tiles(fine: np.ndarray, folder: Path) -> list[list[int]]:
    tiles_x, tiles_y = math.ceil(COLS / TILE), math.ceil(ROWS / TILE)
    (folder / "z0").mkdir(parents=True, exist_ok=True)
    kept = []
    for ty in range(tiles_y):
        for tx in range(tiles_x):
            block = tile_view(fine, tx, ty)
            if is_sea_tile(block):
                continue
            Image.fromarray(encode_terrarium(block), "RGB").save(
                folder / "z0" / f"{tx}-{ty}.png", optimize=True)
            kept.append([tx, ty])
    index = {
        "version": hashlib.sha256(fine.tobytes()).hexdigest()[:12],
        "west": WEST, "north": NORTH, "east": EAST, "south": SOUTH,
        "lonRate": LON_RATE, "latRate": LAT_RATE, "tile": TILE,
        "cols": COLS, "rows": ROWS, "tilesX": tiles_x, "tilesY": tiles_y, "tiles": kept,
    }
    (folder / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    return kept


def write_coarse(fine: np.ndarray, output: Path) -> np.ndarray:
    coarse = coarse_from_fine(fine)
    rows, cols = coarse.shape
    coarse.astype("<i2").tofile(output / "terrain.i16")
    meta = {"west": WEST, "south": SOUTH, "east": EAST, "north": NORTH, "cols": cols,
            "rows": rows, "interpolatedSamples": 0, "source": "Copernicus GLO-30"}
    (output / "terrain.json").write_text(json.dumps(meta), encoding="utf-8")
    return coarse


def build(output: Path, work: Path) -> None:
    fine = mosaic_fine(work / "copernicus")
    mask = footprint_mask(output / "city.bin")
    fine = debump(fine, mask, size_px=5)
    fine = level_railway_station(fine)
    fine = level_city_sites(fine)
    if (output / "layers.webp").is_file():
        with Image.open(output / "layers.webp") as layers:
            fine = level_sea(fine, np.asarray(layers.getchannel("R")))
    output.mkdir(parents=True, exist_ok=True)
    kept = write_tiles(fine, output / "relief")
    coarse = write_coarse(fine, output)
    print(f"Relief: {COLS}x{ROWS} fine samples, {len(kept)} land tiles, "
          f"{int(coarse.min())}..{int(coarse.max())} m coarse, {int(mask.sum())} footprint samples")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("output", type=Path, help="flight build directory (city.bin is read from it)")
    parser.add_argument("--work", type=Path, default=ROOT / "out/cache",
                        help="private cache; GLO-30 tiles go to WORK/copernicus/")
    args = parser.parse_args()
    build(args.output, args.work)
