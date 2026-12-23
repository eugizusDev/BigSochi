"""Extract regional context from Geofabrik OSM PBFs. The router uses its own graph.

python scripts/sochi-regional-osm.py out/region south.osm.pbf .../georgia.osm.pbf .../north.osm.pbf
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
import osmium


ROADS = ("motorway", "trunk", "primary", "secondary", "tertiary")
PLACES = ("city", "town", "village", "suburb")
WATER = ("reservoir", "lake")
BOUNDS = (35.85, 40.7, 43.6, 46.32)


def inside(lon: float, lat: float) -> bool:
    w, s, e, n = BOUNDS
    return w <= lon <= e and s <= lat <= n


def linestring(way: osmium.osm.Way, kind: str) -> list:
    if not any(n.location.valid() and inside(n.lon, n.lat) for n in way.nodes):
        return []
    coords = [(n.lon, n.lat) for n in way.nodes if n.location.valid()]
    if len(coords) < 2:
        return []
    if kind == "coastline":
        return [[round(x, 6), round(y, 6)] for x, y in coords]
    points = np.rint(np.array(coords) * 100000).astype(np.int32)
    closed = coords[0] == coords[-1]
    coarse = cv2.approxPolyDP(points, 10, closed)
    line = [(x / 100000, y / 100000) for x, y in coarse.reshape((-1, 2)).tolist()]
    if closed:
        line.append(line[0])
    return line if len(line) > 1 else []


def emit(path: Path, output: Path) -> None:
    tags = [("highway", v) for v in ROADS] + [("place", v) for v in PLACES]
    tags += [("water", v) for v in WATER] + [("natural", "coastline"), ("waterway", "river")]
    reader = osmium.FileProcessor(str(path), osmium.osm.NODE | osmium.osm.WAY)
    filtered = reader.with_locations("sparse_file_array").with_filter(osmium.filter.TagFilter(*tags))
    with output.open("w", encoding="utf-8") as file:
        for item in filtered:
            if item.is_node():
                place = item.tags.get("place")
                name = item.tags.get("name:ru") or item.tags.get("name")
                if place not in PLACES or not name or not inside(item.location.lon, item.location.lat):
                    continue
                row = [item.id, "place", place, name, round(item.location.lon, 5), round(item.location.lat, 5)]
            else:
                row = way_record(item)
            if row:
                file.write(json.dumps(row, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(output, output.stat().st_size, flush=True)


def way_record(way: osmium.osm.Way) -> list:
    if way.tags.get("natural") == "coastline":
        kind = "coastline"
    elif way.tags.get("waterway") == "river":
        kind = "river"
    elif way.tags.get("water") in WATER and way.is_closed():
        kind = "lake"
    elif way.tags.get("highway") in ROADS:
        kind = way.tags["highway"]
    else:
        return []
    line = linestring(way, kind)
    if not line:
        return []
    if kind == "coastline":
        return [way.id, kind, way.nodes[0].ref, way.nodes[-1].ref, line]
    if kind == "lake":
        if len(line) < 4 or abs(cv2.contourArea(np.array(line, np.float32))) < .000015:
            return []
    return [way.id, kind, line]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path)
    parser.add_argument("regions", nargs="+", type=Path)
    args = parser.parse_args()
    args.work.mkdir(exist_ok=True, parents=True)
    for region in args.regions:
        emit(region, args.work / (region.name.split(".")[0] + ".ndjson"))
