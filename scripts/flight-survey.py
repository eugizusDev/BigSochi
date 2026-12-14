"""Build the optional eagle-sight survey from the same extracts as flight-atlas.py."""
import argparse
import json
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import osmium as osm
import shapely
from scipy.spatial import cKDTree


ROOT = Path(__file__).resolve().parents[1]
SOURCES = ("south-fed-district", "north-caucasus-fed-district", "georgia")
AMENITIES = {
    "school": "school", "kindergarten": "kinder", "clinic": "clinic", "hospital": "clinic",
    "doctors": "clinic", "pharmacy": "pharmacy", "post_office": "post", "fuel": "fuel",
    "bank": "bank", "atm": "bank", "townhall": "townhall", "community_centre": "culture",
    "arts_centre": "culture", "library": "culture", "theatre": "culture", "place_of_worship": "temple",
}
KEYS = ("amenity", "shop", "leisure", "landuse", "industrial", "craft", "building", "highway",
        "historic", "man_made", "office", "healthcare", "place", "boundary", "waterway")
# In OSM these are districts of Sochi, not independent settlements. Match
# their existing terrain.js landmarks so they too can be surveyed in flight.
COAST = (("Адлер", 39.92370, 43.42538), ("Хоста", 39.86926, 43.51352), ("Мацеста", 39.79408, 43.54922),
         ("Аше", 39.27516, 43.95486), ("Лазаревское", 39.33175, 43.91030), ("Лоо", 39.58541, 43.70330))


@dataclass(frozen=True)
class Feature:
    key: str
    kind: str
    lng: float
    lat: float
    name: str


def kind_of(tags) -> str | None:
    amenity = AMENITIES.get(tags.get("amenity"))
    if amenity:
        return amenity
    if tags.get("healthcare") in ("clinic", "hospital", "doctor", "health_post"):
        return "clinic"
    if tags.get("shop") in ("supermarket", "convenience", "grocery", "general", "department_store",
                            "greengrocer", "bakery", "butcher", "mall", "dairy"):
        return "shop"
    if tags.get("leisure") in ("sports_centre", "stadium", "pitch", "sports_hall"):
        return "sport"
    if tags.get("office") == "government" and tags.get("government") == "administrative":
        return "townhall"
    if tags.get("industrial") == "sawmill" or tags.get("craft") == "sawmill":
        return "sawmill"
    if tags.get("man_made") == "apiary" or tags.get("landuse") == "apiary":
        return "apiary"
    if tags.get("historic") in ("memorial", "monument"):
        return "memorial"
    if tags.get("highway") == "construction":
        return "roadworks"
    if tags.get("building") == "construction":
        return "building"
    return None


def name_of(tags) -> str:
    text = " ".join((tags.get("name:ru") or tags.get("name") or "").split())
    return "" if re.search(r"https?://|@\w|^\+?\d+$", text) else text[:54]


def feature(obj, kind: str) -> Feature | None:
    if obj.is_node():
        lng, lat = obj.location.lon, obj.location.lat
    elif obj.is_closed() or kind == "roadworks":
        points = [(n.lon, n.lat) for n in obj.nodes if n.location.valid()]
        if not points:
            return None
        x, y = zip(*points)
        lng, lat = (min(x) + max(x)) / 2, (min(y) + max(y)) / 2
    else:
        return None
    if not (34.5 < lng < 45 and 40 < lat < 47.3):
        return None
    return Feature(obj.type_str() + str(obj.id), kind, round(lng, 5), round(lat, 5), name_of(obj.tags))


def collect(cache: Path, towns):
    features, districts, population = {}, {}, {}
    channels = {}
    factory = osm.geom.GeoJSONFactory()
    for source in SOURCES:
        stream = osm.FileProcessor(cache / f"{source}-latest.osm.pbf").with_areas(
            osm.filter.TagFilter(("boundary", "administrative")),
            osm.filter.TagFilter(("admin_level", "6"), ("admin_level", "4")),
        )
        for obj in stream.with_filter(osm.filter.KeyFilter(*KEYS)):
            tags = obj.tags
            if obj.is_area():
                if obj.from_way() or obj.orig_id() in districts or not name_of(tags):
                    continue
                try:
                    shape = shapely.from_geojson(factory.create_multipolygon(obj))
                except (RuntimeError, shapely.GEOSException):
                    continue
                inside = shapely.contains_xy(shape, towns[:, 0], towns[:, 1])
                if inside.any():
                    districts[obj.orig_id()] = (int(tags["admin_level"]), shape.area, name_of(tags), inside)
                continue
            if obj.is_node() and tags.get("place"):
                people = re.sub(r"[ ,\u00a0]", "", tags.get("population", ""))
                if people.isdecimal():
                    population[f"n{obj.id}"] = int(people)
            if obj.is_relation() or tags.get("access") == "private" or tags.get("disused") == "yes":
                continue
            if obj.is_way() and tags.get("waterway") == "river" and name_of(tags):
                samples = channels.setdefault(name_of(tags), {})
                for node in obj.nodes:
                    if not node.location.valid():
                        continue
                    x, y = node.lon, node.lat
                    if ((x - 39.73) * 80)**2 + ((y - 43.6) * 111)**2 <= 411**2:
                        samples.setdefault((round(x * 200), round(y * 280)), [round(x, 4), round(y, 4)])
                continue
            kind = kind_of(tags)
            if kind:
                point = feature(obj, kind)
                if point:
                    features[point.key] = point
        print(source, len(districts), "boundaries,", len(features), "candidate features", flush=True)
    rivers = [[name, list(points.values())] for name, points in sorted(channels.items()) if len(points) > 1]
    return features, districts, population, rivers


def build(cache: Path, atlas: Path):
    places = [p for p in json.loads(atlas.read_bytes()) if p[1] in ("city", "town", "village")]
    places.extend([f"site:{name}", "town", lng, lat, name] for name, lng, lat in COAST)
    towns = np.array([p[2:4] for p in places])
    features, districts, population, rivers = collect(cache, towns)
    # Prefer the smallest level 6 administrative boundary. A clipped relation
    # near an extract border can be missing: never invent a district there.
    labels = ["Район не указан"] * len(places)
    for _, _, name, inside in sorted(districts.values(), key=lambda d: (d[0], -d[1], d[2])):
        for i in np.flatnonzero(inside):
            labels[i] = name
    names = sorted(set(labels))
    villages = []
    for (key, kind, *_), district in zip(places, labels):
        people = population.get(key, 0)
        radius = (4000 if kind == "city" or people >= 30000 else 2500 if kind == "town" or people >= 5000
                  else 1000 if people and people < 350 else 1500)
        villages.append([key, names.index(district), radius, []])
    points = sorted(features.values(), key=lambda p: p.key)
    # Associate only within the survey footprint of the closest settlement.
    # Use the same east/north scale as the flight, in metres.
    scale = np.array([80500, 111200])
    xy = np.array([[p.lng, p.lat] for p in points])
    distances, indices = cKDTree(towns * scale).query(xy * scale)
    kinds = Counter()
    for p, distance, i in zip(points, distances, indices):
        village = villages[i]
        if distance > village[2]:
            continue
        dx, dy = np.rint((np.array([p.lng, p.lat]) - towns[i]) * 100000).astype(int).tolist()
        village[3].append([p.key, p.kind, dx, dy, p.name])
        kinds[p.kind] += 1
    print(len(villages), "settlements,", len(names), "groups,", labels.count("Район не указан"), "unassigned")
    print(sum(kinds.values()), kinds)
    print(len(rivers), "rivers,", sum(len(points) for _, points in rivers), "samples")
    return names, villages, rivers


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cache", type=Path)
    cli.add_argument("--atlas", type=Path, default=ROOT / "apps/web/prototypes/polet/atlas.json")
    args = cli.parse_args()
    districts, records, rivers = build(args.cache, args.atlas)
    with args.atlas.with_name("survey.json").open("w", encoding="utf-8", newline="\n") as out:
        out.write('{"districts":' + json.dumps(districts, ensure_ascii=False) + ',"villages":[\n')
        out.write(",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in records))
        out.write('\n],"rivers":[\n')
        out.write(",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rivers))
        out.write("\n]}\n")
