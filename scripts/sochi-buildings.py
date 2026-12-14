"""Oriented proxies, footprints, outdoor plots and mapped plantings for the flight."""
import argparse
from collections import Counter
import math
import re
import struct
from pathlib import Path

import osmium
from PIL import ImageColor

ROOT = Path(__file__).resolve().parents[1]
EAST_M = 111320 * math.cos(math.radians(43.7))


def number(tag: str | None) -> float:
    # A cadastral string such as "192/1А" in building:levels is not a tower.
    match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(?:m|м)?", (tag or "").strip().lower().replace(",", "."))
    return float(match[1]) if match else 0


def colour(tag):
    if tag:
        try:
            return bytes(ImageColor.getrgb(tag.lower().replace(" ", ""))[:3])
        except ValueError:
            pass
    return bytes(3)


def frontage(tags):
    kind = tags.get("building")
    if kind in ("house", "detached", "semidetached_house", "terrace", "bungalow"):
        return 1
    if kind in ("apartments", "residential", "dormitory"):
        return 2
    if kind == "hotel" or tags.get("tourism") in ("hotel", "apartment"):
        return 3
    if kind in ("retail", "commercial", "office", "supermarket"):
        return 4
    if kind in ("garage", "garages", "warehouse", "industrial", "hangar", "shed"):
        return 5
    return 0


def use(tags):
    leisure = tags.get("leisure")
    # This park boundary encloses the *entire* Olympic precinct. Its open
    # concourses are paved; individual lawns and planted areas override it.
    if tags.get("wikidata") == "Q15147493":
        return 9
    if leisure == "pitch":
        return {"tennis": 6, "soccer": 7, "football": 7}.get(tags.get("sport"), 5)
    if leisure == "swimming_pool" and tags.get("indoor") != "yes" and tags.get("location") != "indoor":
        return 4
    if tags.get("amenity") == "parking" and tags.get("parking") in (None, "surface", "street_side"):
        return 3
    if tags.get("natural") == "beach":
        return 8
    plaza = tags.get("area:highway") or (tags.get("area") == "yes" and tags.get("highway"))
    if plaza in ("pedestrian", "footway", "service") and tags.get("surface") not in ("ground", "unpaved"):
        return 9
    if tags.get("landuse") == "forest" or tags.get("natural") == "wood":
        return 10
    if leisure in ("park", "garden") or tags.get("landuse") in ("orchard", "village_green"):
        return 1
    if tags.get("landuse") in ("grass", "meadow") or tags.get("natural") == "grassland":
        return 2
    return 0


def bounds(coords):
    a, b = max(zip(coords, coords[1:]), key=lambda side: math.dist(*side))
    angle = math.atan2(b[1] - a[1], b[0] - a[0])
    c, s = math.cos(angle), math.sin(angle)
    u, v = zip(*[(x * c + y * s, -x * s + y * c) for x, y in coords])
    x, y = (min(u) + max(u)) / 2, (min(v) + max(v)) / 2
    return x * c - y * s, x * s + y * c, max(u) - min(u), max(v) - min(v), angle


def avenue(points):
    """Space stems along the whole polyline; bends are not extra trees."""
    distances = [math.dist(a, b) for a, b in zip(points, points[1:])]
    total = sum(distances)
    if total < 3:
        return
    step = total / max(1, round(total / 7.5))
    start = target = 0
    for (x, z), (x1, z1), length in zip(points, points[1:], distances):
        while length and target <= start + length + 1e-6:
            t = (target - start) / length
            yield x + (x1 - x) * t, z + (z1 - z) * t
            target += step
        start += length


def species(tags):
    label = " ".join(tags.get(k, "") for k in ("name", "species", "genus", "denotation", "leaf_type")).lower()
    if any(s in label for s in ("пальм", "palm", "jubaea", "trachycarpus", "phoenix")):
        return 3
    if any(s in label for s in ("кипарис", "cupressus", "needleleaved")):
        return 2
    return int(tags.get("leaf_type") == "broadleaved")


class Buildings(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.data = bytearray()
        self.outlines = bytearray()
        self.parcels = bytearray()
        self.styles = bytearray()
        self.trees = bytearray()
        self.roots = set()
        self.rows = 0
        self.uses = Counter()
        self.count = 0

    def parcel(self, way, kind):
        # Quarter metres relative to the first vertex. No polygon allocation
        # for the whole region is needed in the browser.
        points = [(round((n.lon - 39.7) * 4 * EAST_M),
                   round((43.7 - n.lat) * 444528)) for n in way.nodes if n.location.valid()]
        if len(points) < 4 or points[0] != points[-1] or len(points) > 65535:
            return
        x, z = points[0]
        if any(max(abs(a-x), abs(b-z)) > 32767 for a, b in points):
            return
        self.parcels.extend(struct.pack("<BHii", kind, len(points)-1, x, z))
        for a, b in points[1:-1]:
            self.parcels.extend(struct.pack("<hh", a-x, b-z))
        self.uses[kind] += 1

    def plant(self, x, z, kind, height, group=0):
        if abs(x) > .7 * EAST_M or abs(z) > .4 * 111132:
            return
        x, z = round(x*4), round(z*4)
        # Individual mapped stems take precedence over inferred row spacing.
        if group and any((x+dx, z+dz) in self.roots for dx in range(-9, 10)
                         for dz in range(-9, 10) if dx*dx+dz*dz <= 81):
            return
        self.roots.add((x, z))
        self.trees.extend(struct.pack("<iiBBB", x, z, kind, min(32, round(height)), group))

    def node(self, node):
        if node.tags.get("natural") != "tree" or not node.location.valid():
            return
        label = f"{node.tags.get('denotation', '')} {node.tags.get('name', '')}".lower()
        if node.tags.get("leaf_type") == "leafless" or re.search(r"упавш|повален|сгоревш|завал", label):
            return
        self.plant((node.location.lon-39.7)*EAST_M, (43.7-node.location.lat)*111132,
                   species(node.tags), number(node.tags.get("height")))

    def way(self, way):
        if way.tags.get("natural") == "tree_row":
            points = [((n.lon-39.7)*EAST_M, (43.7-n.lat)*111132) for n in way.nodes if n.location.valid()]
            kind, height = species(way.tags), number(way.tags.get("height"))
            before = len(self.trees)
            for x, z in avenue(points):
                self.plant(x, z, kind, height, 1 + way.id % 255)
            self.rows += int(len(self.trees) > before)
            # A closed row can also outline a grass parcel.
        if not way.is_closed():
            return
        tags = way.tags
        if tags.get("building") in (None, "no", "ruins", "construction"):
            kind = use(tags)
            if kind:
                self.parcel(way, kind)
            return
        coords = [((p.lon - 39.7) * 80485, (43.7 - p.lat) * 111132) for p in way.nodes if p.location.valid()]
        if len(coords) < 4:
            return
        x, z, w, d, angle = bounds(coords)
        height = number(tags.get("height")) or number(tags.get("building:levels")) * 3.2
        if not height:
            height = 13 if way.tags["building"] in ("apartments", "hotel", "office") else 6
        if w * d < 56 or min(w, d) < 2 or max(w, d) > 370 or not (-56300 < x < 56300 and abs(z) < 44400):
            return
        self.data.extend(struct.pack("<iiHHBB", round(x), round(z), round(w), round(d),
                                     min(210, max(3, round(height))), round((angle % math.pi) * 255 / math.pi)))
        roof = {"flat": 1, "gabled": 2, "hipped": 3, "pyramidal": 4}.get(tags.get("roof:shape"), 0)
        if not roof and tags["building"] in ("garage", "garages", "commercial", "retail", "industrial", "warehouse"):
            roof = 1
        # BS02 keeps the roof in the low three bits. A zero upper field
        # (including all old records) requests a height-based facade style.
        self.styles.extend(bytes([roof | frontage(tags) << 3])
                           + colour(tags.get("roof:colour")) + colour(tags.get("building:colour")))
        # Keep the original city.bin layout for the DEM debump mask and low tier.
        # Only non-rectangular, prominent buildings benefit from extra vertices.
        if w * d < 250 and height < 20:
            return
        area = abs(sum(a * d1 - b * c for (a, b), (c, d1) in zip(coords, coords[1:]))) / 2
        if area >= w * d * .97:
            return
        outline = [(round((a - round(x)) * 10), round((b - round(z)) * 10)) for a, b in coords[:-1]]
        if len(outline) > 65535 or len(set(outline)) < 3:
            return
        self.outlines.extend(struct.pack("<IH", len(self.data) // 14 - 1, len(outline)))
        for offset in outline:
            self.outlines.extend(struct.pack("<hh", *offset))
        self.count += 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    data = Buildings()
    data.apply_file(str(ROOT / "infra/data/osm/sochi.osm.pbf"), locations=True)
    folder = parser.parse_args().folder
    (folder / "city.bin").write_bytes(data.data)
    (folder / "footprints.bin").write_bytes(data.outlines)
    (folder / "district.bin").write_bytes(struct.pack("<4sII", b"BS02", len(data.styles)//7, len(data.trees)//11)
                                         + data.styles + data.trees + data.parcels)
    print("OSM buildings:", len(data.data) // 14, "detailed outlines:", data.count)
    print("Outdoor parcels:", sum(data.uses.values()), data.uses)
    print("Tree sites:", len(data.trees)//11, "including rows:", data.rows)
