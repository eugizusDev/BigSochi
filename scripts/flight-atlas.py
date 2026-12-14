"""Refresh the static ODbL gazetteer from Geofabrik extracts. No runtime geocoder required."""
import argparse
import json
import math
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import osmium


ROOT = Path(__file__).resolve().parents[1]
SOURCES = ("russia/south-fed-district", "russia/north-caucasus-fed-district", "europe/georgia")
TAGS = {
    "place": ("city", "town", "village"),
    "natural": ("peak", "cave_entrance", "arch"),
    "waterway": ("waterfall",),
    "tourism": ("viewpoint", "museum", "attraction"),
    "historic": ("castle", "fort", "ruins", "archaeological_site", "monument"),
    "railway": ("station", "halt"),
    "aerialway": ("station",),
    "amenity": ("bus_station", "ferry_terminal", "hospital"),
    "aeroway": ("terminal",),
    "leisure": ("marina",),
}


@dataclass(frozen=True)
class Entry:
    key: str
    kind: str
    lng: float
    lat: float
    name: str


def inside(lng: float, lat: float) -> bool:
    a = math.sin(math.radians(lat - 43.6) / 2) ** 2
    b = math.cos(math.radians(lat)) * math.cos(math.radians(43.6))
    return a + b * math.sin(math.radians(lng - 39.73) / 2) ** 2 <= math.sin(400 / 12742) ** 2


def entry(obj) -> Entry | None:
    tags = obj.tags
    name = " ".join((tags.get("name:ru") or tags.get("name") or "").split())
    if not 2 <= len(name) <= 68 or not any(c.isalpha() for c in name):
        return None
    if re.search(r"^(?:тут ничего нет|проход запрещ|неизвестная$|ооо\s)|https?://|забит мусором", name, re.I):
        return None
    tag = next((k for k, values in TAGS.items() if tags.get(k) in values), None)
    if not tag or tags.get("access") == "private" or tags.get("disused") == "yes":
        return None
    if obj.is_node():
        lng, lat = obj.location.lon, obj.location.lat
    elif obj.is_closed() and tag != "place":
        # Label the centre of an area once, rather than each point of its outline.
        points = [(n.lon, n.lat) for n in obj.nodes if n.location.valid()]
        if not points:
            return None
        x, y = zip(*points)
        lng, lat = (min(x) + max(x)) / 2, (min(y) + max(y)) / 2
    else:
        return None
    lng, lat = round(lng, 5), round(lat, 5)
    if not inside(lng, lat):
        return None
    kind = "lift" if tag == "aerialway" else tags[tag]
    return Entry(obj.type_str() + str(obj.id), kind, lng, lat, name)


def extract(cache: Path) -> list[Entry]:
    unique = {}
    for source in SOURCES:
        path = cache / (source.split("/")[-1] + "-latest.osm.pbf")
        stream = osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY).with_locations()
        for obj in stream.with_filter(osmium.filter.KeyFilter(*TAGS)):
            place = entry(obj)
            if place:
                unique[place.key] = place
        print(f"{source}: {len(unique)} cumulative objects", flush=True)
    kept = []
    nearby = {}
    for p in sorted(unique.values(), key=lambda row: row.key):
        name = re.sub(r"\W+", "", p.name.casefold().replace("ё", "е"))
        twins = nearby.setdefault((name, p.kind), [])
        if any(math.hypot((p.lng - q.lng) * 80, (p.lat - q.lat) * 111) < .45 for q in twins):
            continue
        twins.append(p)
        kept.append(p)
    return kept


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cache", type=Path, help="directory with the three *-latest.osm.pbf files")
    cli.add_argument("--output", type=Path, default=ROOT / "apps/web/prototypes/polet/atlas.json")
    args = cli.parse_args()
    places = extract(args.cache)
    print(len(places), Counter(p.kind for p in places))
    records = [json.dumps([p.key, p.kind, p.lng, p.lat, p.name], ensure_ascii=False, separators=(",", ":"))
               for p in places]
    args.output.write_text("[\n" + ",\n".join(records) + "\n]\n", encoding="utf-8", newline="\n")
