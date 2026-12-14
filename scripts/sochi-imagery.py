"""Reproject open Sentinel-2 L2A imagery to the flight DEM, without a tile service.

python -m pip install numpy scipy Pillow tifffile imagecodecs pyproj
python scripts/sochi-imagery.py WORK_DIRECTORY

Contains modified Copernicus Sentinel data (2025), via the Element 84 AWS COGs.
Uses the 20 m overview for the base and 10 m samples for the detail tiles.
Original UTM pixels stay in the local build cache.
"""
import argparse
import hashlib
import io
import json
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image, ImageEnhance, ImageFilter
from pyproj import Transformer
from scipy.ndimage import map_coordinates
from flight_imagery import block

BUCKET = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs"
WIDTH, HEIGHT = 4096, 3240


def scene(root: Path, square: str, date: str, *, overview=True):
    name = f"S2C_37T{square}_{date}_0_L2A"
    url = f"{BUCKET}/37/T/{square}/2025/{int(date[4:6])}/{name}/TCI.tif"
    cache = root / name
    cache.mkdir(parents=True, exist_ok=True)
    with tifffile.TiffFile(io.BytesIO(block(url, cache, 0, 16384))) as tif:
        page = tif.pages[int(overview)]
        _, _, _, west, north, _ = tif.pages[0].tags["ModelTiepointTag"].value
        size = page.tilewidth
        length, expected = (5490, 512) if overview else (10980, 1024)
        if (page.imagewidth, size, page.samplesperpixel, page.compression, page.predictor) != (length, expected, 3, 8, 2):
            raise ValueError(f"{name}: unexpected TIFF layout")
        offsets, counts = page.dataoffsets, page.databytecounts
    cols = 11 if square == "EJ" else 2
    if overview:
        rgb = np.zeros((11 * size, cols * size, 3), dtype=np.uint8)
    else:
        rgb = np.memmap(cache / "rgb10.bin", mode="w+", shape=(11 * size, cols * size, 3), dtype=np.uint8)

    def decode(start: int):
        end = min(start + 3, (start // 11) * 11 + cols)
        length = offsets[end - 1] + counts[end - 1] - offsets[start]
        data = block(url, cache, offsets[start], length)
        for i in range(start, end):
            at = offsets[i] - offsets[start]
            row, col = divmod(i, 11)
            raw = zlib.decompress(data[at:at + counts[i]])
            pixels = np.frombuffer(raw, np.uint8).reshape((size, size, 3))
            tile = rgb[row * size:(row + 1) * size, col * size:(col + 1) * size]
            np.cumsum(pixels, axis=1, dtype=np.uint8, out=tile)

    with ThreadPoolExecutor(max_workers=5 if overview else 3) as pool:
        list(pool.map(decode, (11 * row + col for row in range(1, 11) for col in range(0, cols, 3))))
    return rgb[:length, :length], west, north


def detail_tiles(work: Path, output: Path):
    """Three photo texels per fine DEM cell; stream only above land."""
    meta = json.loads((output / "relief/index.json").read_text())
    frames = [scene(work, "EJ", "20250608", overview=False), scene(work, "FJ", "20250923", overview=False)]
    transform = Transformer.from_crs(4326, 32637, always_xy=True)
    folder = output / "detail"
    folder.mkdir(exist_ok=True)
    size = 3 * meta["tile"]
    digest = hashlib.sha256()
    for tx, ty in meta["tiles"]:
        lon = meta["west"] + (tx * size + np.arange(size) + .5) / (3 * meta["lonRate"])
        lat = meta["north"] - (ty * size + np.arange(size) + .5) / (3 * meta["latRate"])
        x, y = transform.transform(*np.meshgrid(lon.clip(max=meta["east"]), lat.clip(min=meta["south"])))
        rgb = np.zeros((size, size, 3), np.uint8)
        for src, west, north in frames:
            sx, sy = (x - west) / 10 - .5, (north - y) / 10 - .5
            valid = (sx >= 0) & (sx < src.shape[1]) & (sy >= 0) & (sy < src.shape[0])
            valid &= rgb.max(axis=2) == 0
            if not valid.any():
                continue
            coords = sy[valid], sx[valid]
            for c in range(3):
                rgb[:, :, c][valid] = map_coordinates(src[:, :, c], coords, order=1, mode="nearest")
        image = ImageEnhance.Color(Image.fromarray(rgb)).enhance(1.09)
        image = image.filter(ImageFilter.UnsharpMask(radius=1.1, percent=64, threshold=3))
        path = folder / f"{tx}-{ty}.jpg"
        image.save(path, quality=87, optimize=True)
        digest.update(path.read_bytes())
    index = dict(version=digest.hexdigest()[:12], size=size, tiles=meta["tiles"])
    (folder / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
    print(f"Sentinel-2 10 m: {len(meta['tiles'])} tiles of {size}x{size}")


def mosaic(work: Path, output: Path):
    # Both squares have virtually cloud-free coverage. Use the September
    # acquisition in the east where the June orbit stops short of the border.
    frames = [scene(work, "EJ", "20250608"), scene(work, "FJ", "20250923")]
    transform = Transformer.from_crs(4326, 32637, always_xy=True)
    picture = np.zeros((HEIGHT, WIDTH, 3), dtype=np.uint8)
    for top in range(0, HEIGHT, 60):
        lon, lat = np.meshgrid(np.linspace(39, 40.4, WIDTH), np.linspace(44.1, 43.3, HEIGHT)[top:top + 60])
        x, y = transform.transform(lon, lat)
        dest = picture[top:top + 60]
        for rgb, west, north in frames:
            sx = np.floor((x - west) / 20).astype(int)
            sy = np.floor((north - y) / 20).astype(int)
            valid = (sx >= 0) & (sx < rgb.shape[1]) & (sy >= 0) & (sy < rgb.shape[0])
            sample = rgb[sy[valid], sx[valid]]
            existing = dest[valid]
            dest[valid] = np.where((existing.max(axis=1) > 0)[:, None], existing, sample)
    image = Image.fromarray(picture)
    image = ImageEnhance.Color(image).enhance(1.13)
    image = image.filter(ImageFilter.UnsharpMask(radius=1, percent=48, threshold=4))
    output.mkdir(parents=True, exist_ok=True)
    image.save(output / "caucasus.jpg", quality=86, optimize=True)
    image.thumbnail((950, 770))
    image.save(work / "contact.jpg", quality=90)
    print("Black pixels:", (picture.max(axis=2) == 0).sum(), "bytes:", (output / "caucasus.jpg").stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path)
    parser.add_argument("--output", type=Path, help="Destination flight directory")
    parser.add_argument("--detail", action="store_true", help="Build tiled imagery after sochi-relief.py")
    args = parser.parse_args()
    run = detail_tiles if args.detail else mosaic
    run(args.work / "sentinel", args.output or args.work / "sochi-web/polet")
