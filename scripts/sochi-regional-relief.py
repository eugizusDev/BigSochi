"""Build Web Mercator shaded terrain for the regional schematic, not the flight DEM.

python scripts/sochi-regional-relief.py out/region
Source: Mapzen Terrain Tiles / AWS Open Data (Terrarium), https://registry.opendata.aws/terrain-tiles/
The 400 km disc is inside the full-intensity core. The outer collar blends
into the paper beyond the region, rather than drawing a rectangular border.
"""
import argparse
import io
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter


SOURCE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10"
WEST, EAST, NORTH, SOUTH = 614, 636, 363, 385
SIZE = 256


def tile(cache: Path, x: int, y: int) -> np.ndarray:
    file = cache / f"{x}-{y}.png"
    for attempt in range(4):
        try:
            data = file.read_bytes() if file.exists() else None
            if not data:
                with urlopen(f"{SOURCE}/{x}/{y}.png", timeout=22) as response:
                    data = response.read(500_000)
            with Image.open(io.BytesIO(data)) as img:
                if img.size != (SIZE, SIZE) or img.format != "PNG":
                    raise ValueError(f"Bad terrain tile: {file}")
                r, g, b = np.asarray(img.convert("RGB"), np.float32).transpose(2, 0, 1)
            if not file.exists():
                file.write_bytes(data)
            return np.maximum(0, r * 256 + g + b / 256 - 32768)
        except OSError:
            if attempt == 3:
                raise
    raise ValueError(file)


def fetch(cache: Path) -> np.ndarray:
    cache.mkdir(parents=True, exist_ok=True)
    terrain = np.empty(((SOUTH - NORTH) * SIZE, (EAST - WEST) * SIZE), np.float32)

    def load(pair: tuple[int, int]) -> None:
        x, y = pair
        top, left = (y - NORTH) * SIZE, (x - WEST) * SIZE
        terrain[top:top + SIZE, left:left + SIZE] = tile(cache, x, y)

    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(load, ((x, y) for y in range(NORTH, SOUTH) for x in range(WEST, EAST))))
    return terrain


def paint(band: np.ndarray, row: int, height: int) -> np.ndarray:
    # North-west illumination, with a warmer limestone tint on the high ridges.
    dy, dx = np.gradient(gaussian_filter(band, .72), 107.5)
    light = (dx - dy + .82) / np.sqrt(1 + dx * dx + dy * dy)
    shape = np.clip((light - .82) * 74, -110, 67)
    level = np.clip(band / 650, 0, 1)
    peaks = np.clip((band - 1100) / 1700, 0, 1)
    red = 226 - 59 * level + 60 * peaks
    green = 231 - 24 * level + 19 * peaks
    blue = 210 - 28 * level + 36 * peaks
    y = (np.arange(band.shape[0], dtype=np.float32) + row - height / 2)[:, None]
    x = np.arange(band.shape[1], dtype=np.float32) - band.shape[1] / 2
    fade = np.clip((height / 2 - np.hypot(x, y)) / 760, 0, 1)
    opacity = fade * fade * (3 - 2 * fade)
    rgb = [(shade + shape) * opacity + base * (1 - opacity)
           for base, shade in zip((244, 242, 233), (red, green, blue))]
    return np.clip(np.stack(rgb, axis=2), 0, 255).astype(np.uint8)


def mosaic(data: np.ndarray, dest: Path) -> None:
    # Overlap strips before differentiating so no seam is visible on the map.
    height, width = data.shape
    image = Image.new("RGB", (width, height))
    for y in range(0, height, 192):
        start = max(0, y - 6)
        strip = paint(data[start:y + 198], start, height)
        image.paste(Image.fromarray(strip[y - start:y - start + 192]), (0, y))
    dest.mkdir(parents=True, exist_ok=True)
    image.resize((3600, 3600), Image.Resampling.LANCZOS).save(dest / "hills.webp", quality=83, method=5)
    print("DEM", data.shape, data.min(), data.max(), "WebP bytes", (dest / "hills.webp").stat().st_size)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path)
    args = parser.parse_args()
    mosaic(fetch(args.work / "terrarium10"), Path(__file__).resolve().parents[1] / "apps/web/public/map/region-v1")
