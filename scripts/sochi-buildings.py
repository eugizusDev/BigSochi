"""Compact oriented OSM building proxies. Input: the same PBF as the planner."""
import argparse
import math
import re
import struct
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parents[1]


def number(tag: str | None) -> float:
    match = re.match(r"\d+(?:\.\d+)?", (tag or "").strip().replace(",", "."))
    return float(match.group()) if match else 0


def bounds(coords):
    a, b = max(zip(coords, coords[1:]), key=lambda side: math.dist(*side))
    angle = math.atan2(b[1] - a[1], b[0] - a[0])
    c, s = math.cos(angle), math.sin(angle)
    u, v = zip(*[(x * c + y * s, -x * s + y * c) for x, y in coords])
    x, y = (min(u) + max(u)) / 2, (min(v) + max(v)) / 2
    return x * c - y * s, x * s + y * c, max(u) - min(u), max(v) - min(v), angle


class Buildings(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.data = bytearray()

    def way(self, way):
        if not way.is_closed() or way.tags.get("building") in (None, "no", "ruins", "construction"):
            return
        coords = [((p.lon - 39.7) * 80485, (43.7 - p.lat) * 111132) for p in way.nodes if p.location.valid()]
        if len(coords) < 4:
            return
        x, z, w, d, angle = bounds(coords)
        height = number(way.tags.get("height")) or number(way.tags.get("building:levels")) * 3.2
        if not height:
            height = 13 if way.tags["building"] in ("apartments", "hotel", "office") else 6
        if w * d < 56 or min(w, d) < 2 or max(w, d) > 370 or not (-56300 < x < 56300 and abs(z) < 44400):
            return
        self.data.extend(struct.pack("<iiHHBB", round(x), round(z), round(w), round(d),
                                     min(210, max(3, round(height))), round((angle % math.pi) * 255 / math.pi)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    data = Buildings()
    data.apply_file(str(ROOT / "infra/data/osm/sochi.osm.pbf"), locations=True)
    (parser.parse_args().folder / "city.bin").write_bytes(data.data)
    print("Simplified buildings:", len(data.data) // 14)
