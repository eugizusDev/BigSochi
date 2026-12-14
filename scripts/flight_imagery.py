"""Streamable colour for the regional GLO-90 tiles, from WorldCover RGBNIR.

The 2021 Sentinel-2 median composites are one-degree PixelIsArea COGs.
Read just the intersecting blocks of their 4x overview (about 27 x 37 m).
© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data
(2021) processed by ESA WorldCover consortium. CC BY 4.0.
"""
import argparse
import hashlib
import io
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image, ImageFilter
from scipy.ndimage import distance_transform_edt

BUCKET = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021"
SIDE = 3000
SIZE = SIDE // 5
PREVIEW = 48


def block(url, cache, start, length):
    dest = cache / f"{start}-{length}"
    if dest.exists() and dest.stat().st_size == length:
        return dest.read_bytes()
    request = urllib.request.Request(url, headers={"Range": f"bytes={start}-{start + length - 1}"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                data = response.read(length + 1)
                if response.status != 206 or len(data) != length:
                    raise OSError("Incomplete satellite image range")
            dest.write_bytes(data)
            return data
        except (OSError, EOFError):
            if attempt == 3:
                raise


def reflectance_lut():
    # Keep one transfer curve across every degree boundary. Compress bright
    # rock and ice rather than clipping snow to a featureless white patch.
    signal = np.arange(65536, dtype=np.float32)
    return np.rint(255 * (1 - np.exp(-signal / 2048)) ** .93).astype(np.uint8)


def fill_nodata(image, terrain):
    """Cloud screening also masks permanent snow and patches of open sea.

    Use the registered height and WorldCover class there, never black pixels.
    """
    rgb = np.asarray(image)
    missing = rgb.max(axis=2) == 0
    if not missing.any():
        return image
    with Image.open(terrain) as packed:
        grid = np.asarray(packed.resize(image.size, Image.Resampling.NEAREST))
    heights = grid[:, :, 0].astype(np.uint16) * 256 + grid[:, :, 1]
    cover = grid[:, :, 2]
    colour = np.full_like(rgb, (83, 106, 74))
    colour[(cover == 70) | (heights > 2200)] = (215, 223, 231)
    colour[cover == 80] = (30, 78, 99)
    return Image.fromarray(np.where(missing[:, :, None], colour, rgb))


def pack_water(tile, mask, terrain):
    """Reserve alpha 127..255 for water coverage so a canvas round trip
    doesn't destroy the satellite RGB. Reject snow classified as open water.
    """
    with Image.open(mask) as image:
        if image.size != tile.size:
            raise ValueError(f"{mask}: water and RGBNIR footprints differ")
        wet = np.asarray(image)
    if not wet.any():
        return tile
    with Image.open(terrain) as packed:
        grid = np.asarray(packed, dtype=np.float32)
    h = Image.fromarray(grid[:, :, 0] * 256 + grid[:, :, 1])
    elevation = np.asarray(h.resize(tile.size, Image.Resampling.BILINEAR))
    snow = (elevation > 1500) & (np.asarray(tile.convert("L")) > 152)
    alpha = np.where(snow, 255, 255 - np.rint(wet.astype(np.float32) * (128/255))).astype(np.uint8)
    tile.putalpha(Image.fromarray(alpha))
    return tile


def sheet(cache, lat, lon, tiles, lut):
    key = f"N{lat}E{lon:03}"
    folder = cache / key
    folder.mkdir(parents=True, exist_ok=True)
    url = f"{BUCKET}/N{lat}/ESA_WorldCover_10m_2021_v200_{key}_S2RGBNIR.tif"
    rgb = np.zeros((SIDE, SIDE, 3), np.uint8)
    with tifffile.TiffFile(io.BytesIO(block(url, folder, 0, 16384))) as tif:
        page = tif.pages[2]
        if (page.shape != (SIDE, SIDE, 4) or page.tilewidth != 1024 or page.tilelength != 1024
                or tif.pages[0].tags["ModelTiepointTag"].value[3:5] != (lon, lat + 1)):
            raise ValueError(f"{key}: unexpected WorldCover RGBNIR grid")
        for i, (start, length) in enumerate(zip(page.dataoffsets, page.databytecounts)):
            x, y = i % 3 * 1024, i // 3 * 1024
            if not any(x < a + SIZE and a < x + 1024 and y < b + SIZE and b < y + 1024
                       for a, b in tiles):
                continue
            data, _, _ = page.decode(block(url, folder, start, length), i)
            dest = rgb[y:y+1024, x:x+1024]
            dest[:] = lut[data[0, :dest.shape[0], :dest.shape[1], :3]]
    return Image.fromarray(rgb)


def overview(output, region):
    """One colour pyramid root for the chart, radar and distant 3D slopes.

    Detail files end just outside the flight envelope. Feather their union
    into land-cover colours in the unused margin, not each individual tile.
    """
    folder = output / "satellite"
    width = region["cols"] // region["tile"] * PREVIEW
    height = region["rows"] // region["tile"] * PREVIEW
    with Image.open(output / "region/base.png") as image:
        grid = np.asarray(image.resize((width, height), Image.Resampling.NEAREST))
    cover = grid[:, :, 2]
    rgb = np.full((height, width, 3), (116, 121, 82), np.uint8)
    for kind, colour in [(10, (46, 82, 53)), (20, (87, 107, 71)), (40, (139, 131, 90)),
                         (50, (156, 146, 132)), (60, (138, 126, 111)), (70, (216, 221, 231))]:
        rgb[cover == kind] = colour
    sea = (cover == 80) | ((cover == 0) & (grid[:, :, 0] == 0) & (grid[:, :, 1] == 0))
    rgb[sea] = (21, 86, 118)
    present = np.zeros((height // PREVIEW, width // PREVIEW), bool)
    for x, y in region["tiles"]:
        present[y, x] = True
    # Water-only holes are part of the imagery, not the end of its coverage.
    water = sea.reshape(height // PREVIEW, PREVIEW, width // PREVIEW, PREVIEW).mean(axis=(1, 3))
    margin = distance_transform_edt(present | (water > .98))
    mask = Image.fromarray(np.uint8(np.clip((margin - 1) * 170, 0, 255)))
    mask = mask.resize((width, height), Image.Resampling.BILINEAR)
    canvas = Image.fromarray(rgb)
    for x, y in region["tiles"]:
        box = (x * PREVIEW, y * PREVIEW, (x + 1) * PREVIEW, (y + 1) * PREVIEW)
        with Image.open(folder / f"{x}-{y}.webp") as tile:
            colour = tile.convert("RGB").resize((PREVIEW, PREVIEW), Image.Resampling.LANCZOS)
            if "A" in tile.getbands():
                alpha = tile.getchannel("A").resize((PREVIEW, PREVIEW), Image.Resampling.BOX)
                wet = np.asarray(alpha) < 191
            else:
                wet = False
        canvas.paste(colour, box, mask.crop(box))
        sea[box[1]:box[3], box[0]:box[2]] = wet
    canvas.paste((21, 86, 118), mask=Image.fromarray(sea))
    path = folder / "overview.jpg"
    canvas.save(path, quality=89, optimize=True)
    return hashlib.sha256(path.read_bytes()).hexdigest()[:12]


def build(output, cache):
    region = json.loads((output / "region/index.json").read_text())
    if region["lonRate"] != region["latRate"] or region["lonRate"] != 5 * region["tile"]:
        raise ValueError("RGBNIR tiles must match one fifth of a degree")
    folder = output / "satellite"
    folder.mkdir(parents=True, exist_ok=True)
    degrees = {}
    for x, y in region["tiles"]:
        key = region["north"] - 1 - y // 5, region["west"] + x // 5
        degrees.setdefault(key, {})[x % 5 * SIZE, y % 5 * SIZE] = x, y
    lut = reflectance_lut()

    def export(key):
        points = degrees[key]
        rgb = sheet(cache, *key, points, lut)
        digest = hashlib.sha256()
        for (x, y), (tx, ty) in points.items():
            tile = rgb.crop((x, y, x + SIZE, y + SIZE))
            terrain = output / "region" / f"{tx}-{ty}.png"
            tile = fill_nodata(tile, terrain)
            tile = tile.filter(ImageFilter.UnsharpMask(radius=1, percent=55, threshold=3))
            tile = pack_water(tile, cache.parent / "region/water" / terrain.name, terrain)
            path = folder / f"{tx}-{ty}.webp"
            tile.save(path, quality=86, method=3)
            digest.update(path.read_bytes())
        return digest.digest()

    with ThreadPoolExecutor(max_workers=3) as pool:
        digest = hashlib.sha256(b"".join(pool.map(export, sorted(degrees))))
    index = dict(version=digest.hexdigest()[:12], size=SIZE, tiles=region["tiles"], waterAlpha=True,
                 overview=overview(output, region))
    (folder / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    print(f"Regional imagery: {len(degrees)} RGBNIR sheets, {len(region['tiles'])} tiles of {SIZE}x{SIZE}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--work", type=Path, required=True)
    args = parser.parse_args()
    build(args.output, args.work / "regional-s2")
