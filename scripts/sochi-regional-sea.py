"""Join the continuous OSM shore to the rest of the Black Sea (Natural Earth 1:10m).

python scripts/sochi-regional-sea.py out/region ne_10m_ocean.zip
"""
import argparse
import json
import struct
from pathlib import Path
from zipfile import ZipFile

import cv2
import numpy as np


def coastline(work: Path) -> list:
    parts = {}
    for file in sorted(work.glob("*.ndjson")):
        with file.open(encoding="utf-8") as rows:
            for row in rows:
                if '"coastline"' not in row:
                    continue
                _, kind, start, end, points = json.loads(row)
                if kind == "coastline" and start != end:
                    parts[start] = (end, points)
    starts = set(parts) - {end for end, points in parts.values()}
    if len(starts) != 1:
        raise ValueError(f"Check coastline continuity: {len(starts)} chains")
    key = starts.pop()
    line = []
    while key in parts:
        key, points = parts.pop(key)
        line.extend(points[:-1])
    line.append(points[-1])
    if line[0][1] < 46 or line[-1][1] > 41.6:
        raise ValueError("OSM must span the coast from the Sea of Azov to Batumi")
    return line


def nearest(points: np.ndarray, lon: float, lat: float) -> int:
    return int(np.argmin(np.sum((points - [lon, lat]) ** 2, axis=1)))


def black_sea(ocean: Path) -> np.ndarray:
    with ZipFile(ocean) as z:
        shp = z.read("ne_10m_ocean.shp")
    # First exterior ring of the ocean shapefile; close at the Bosphorus.
    rings, _, _, end = struct.unpack_from("<4I", shp, 108 + 36)
    world = np.frombuffer(shp, "<f8", end * 2, 108 + 44 + 4 * rings).reshape((-1, 2))
    west = nearest(world, 29.05, 41.14)
    east = nearest(world, 29.15, 41.18)
    sea = world[west:east + 1]
    if len(sea) < 2000 or not 41 < sea[:, 0].max() < 42:
        raise ValueError("Check Natural Earth ocean geometry / Bosphorus")
    return sea


def build(work: Path, ocean: Path, output: Path) -> None:
    sea = black_sea(ocean)
    shore = coastline(work)
    # Suppress sub-pixel jitter but preserve piers, coves and breakwaters.
    points = np.rint(np.array(shore) * 1_000_000).astype(np.int32)
    simplified = cv2.approxPolyDP(points, 18, False).reshape((-1, 2)) / 1_000_000
    west, east = nearest(sea, *shore[0]), nearest(sea, *shore[-1])
    both = np.concatenate((sea[:west], simplified, sea[east + 1:], sea[:1]))
    ring = np.round(both[::-1], 6).tolist()
    output.mkdir(parents=True, exist_ok=True)
    path = output / "black-sea.geojson"
    path.write_text(json.dumps({"type": "Polygon", "coordinates": [ring]}, separators=(",", ":")))
    print("Black Sea", len(ring), "points;", path.stat().st_size, "bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path)
    parser.add_argument("ocean", type=Path)
    args = parser.parse_args()
    build(args.work, args.ocean, Path(__file__).resolve().parents[1] / "apps/web/public/map/region-v1")
