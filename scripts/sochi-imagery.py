"""Reproject open Sentinel-2 L2A imagery to the flight DEM, without a tile service.

python -m pip install numpy Pillow tifffile pyproj
python scripts/sochi-imagery.py WORK_DIRECTORY

Contains modified Copernicus Sentinel data (2025), via the Element 84 AWS COGs.
Only intersecting blocks of the 20 m overview are fetched. Original UTM pixels
stay in the local build cache, not the public distribution.
"""
import argparse
import io
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
import tifffile
from PIL import Image, ImageEnhance, ImageFilter
from pyproj import Transformer

BUCKET = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs"
WIDTH, HEIGHT = 4096, 3240


def block(url: str, cache: Path, offset: int, length: int) -> bytes:
    path = cache / f"{offset}-{length}"
    if path.exists() and path.stat().st_size == length:
        return path.read_bytes()
    request = Request(url, headers={"Range": f"bytes={offset}-{offset + length - 1}"})
    for attempt in range(4):
        try:
            with urlopen(request, timeout=40) as response:
                data = response.read(length + 1)
                if response.status != 206 or len(data) != length:
                    raise IOError("Expected a complete byte range")
            path.write_bytes(data)
            return data
        except OSError:
            if attempt == 3:
                raise


def scene(root: Path, square: str, date: str):
    name = f"S2C_37T{square}_{date}_0_L2A"
    url = f"{BUCKET}/37/T/{square}/2025/{int(date[4:6])}/{name}/TCI.tif"
    cache = root / name
    cache.mkdir(parents=True, exist_ok=True)
    with tifffile.TiffFile(io.BytesIO(block(url, cache, 0, 16384))) as tif:
        page = tif.pages[1]
        _, _, _, west, north, _ = tif.pages[0].tags["ModelTiepointTag"].value
        size = page.tilewidth
        if (page.imagewidth, size, page.samplesperpixel, page.compression, page.predictor) != (5490, 512, 3, 8, 2):
            raise ValueError(f"{name}: unexpected TIFF layout")
        offsets, counts = page.dataoffsets, page.databytecounts
    cols = 11 if square == "EJ" else 2
    rgb = np.zeros((11 * size, cols * size, 3), dtype=np.uint8)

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

    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(decode, (11 * row + col for row in range(1, 11) for col in range(0, cols, 3))))
    return rgb[:5490, :5490], west, north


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
    parser.add_argument("--output", type=Path, help="Destination for caucasus.jpg only")
    args = parser.parse_args()
    mosaic(args.work / "sentinel", args.output or args.work / "sochi-web/polet")
