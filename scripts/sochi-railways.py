"""Extract Greater Sochi railway geometry and connected game routes from OSM.

The source is the same local ODbL extract as the other flight scenery. The
route stopping patterns are illustrative and are NOT railway timetables.
"""
import argparse
import heapq
import json
import math
from pathlib import Path

import osmium


ROOT = Path(__file__).resolve().parents[1]
EAST = 111320 * math.cos(math.radians(43.7))
NORTH = 111132
COAST = [
    "Магри", "Спутник", "Макопсе", "Дружба", "Смена", "Голубева Дача",
    "Водопадный", "Аше", "Мамедова Щель", "Лазаревская", "Солоники",
    "Волконская", "ВВС", "Чемитоквадже", "Головинка", "Лазурный Берег",
    "Якорная Щель", "Совхоз", "Вардане", "Лесная", "Лоо", "Горный Воздух",
    "Уч-Дере", "Дагомыс", "Квартал Бригада", "Мамайка", "Сочи", "Мацеста",
    "Хоста", "Известия", "Адлер", "Научный парк", "Сириус (Имеретинский курорт)",
    "Весёлое", "Псоу",
]
ROUTES = [
    ("coast", COAST),
    ("mountain", ["Адлер", "Эсто-Садок", "Роза Хутор"]),
    ("airport", ["Адлер", "Аэропорт Сочи"]),
]


def position(lon, lat):
    """Centimetres in the shared scene projection, X east and Z south."""
    return round((lon - 39.7) * EAST * 100), round((43.7 - lat) * NORTH * 100)


def inside(lon, lat):
    # Approximate envelope of the mapped Greater Sochi rail corridor.
    # Rail geometry itself remains the surveyed OSM ways, not this rectangle.
    return 39.14 <= lon <= 40.32 and 43.38 <= lat <= 44.03


class Railway(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.tracks = []
        self.stations = {}
        self.nodes = {}
        self.graph = {}

    def node(self, node):
        name = node.tags.get("name:ru") or node.tags.get("name")
        if (node.tags.get("railway") not in ("station", "halt") or not name
                or not node.location.valid() or not inside(node.location.lon, node.location.lat)):
            return
        self.stations[name] = position(node.location.lon, node.location.lat)

    def way(self, way):
        tags = way.tags
        if tags.get("railway") != "rail" or tags.get("disused") == "yes":
            return
        nodes = [n for n in way.nodes if n.location.valid()]
        if len(nodes) < 2 or not any(inside(n.lon, n.lat) for n in nodes):
            return
        flags = (int(tags.get("tunnel") not in (None, "no"))
                 | (2 * int(tags.get("bridge") not in (None, "no")))
                 | (4 * int(tags.get("electrified") in ("contact_line", "yes")))
                 | (8 * int(tags.get("service") in ("siding", "spur", "yard", "crossover"))))
        points = []
        for node in nodes:
            p = position(node.lon, node.lat)
            self.nodes[node.ref] = p
            points.append((node.ref, *p))
        for (a, x, z), (b, y, w) in zip(points, points[1:]):
            length = math.hypot(y-x, w-z) / 100
            if not length:
                continue
            self.graph.setdefault(a, []).append((b, length, flags))
            self.graph.setdefault(b, []).append((a, length, flags))
        self.tracks.append([flags, [[x, z] for _, x, z in points]])

    def closest(self, point):
        x, z = point
        distance, node = min((math.hypot(a-x, b-z), ident) for ident, (a, b) in self.nodes.items())
        if distance > 12000:
            raise ValueError(f"No railway within 120 m of station {point}")
        return node

    def route(self, names):
        """Use one continuous mapped track; snap stations to that same track.

        Picking each station's nearest track separately can force a 5 km
        detour to a crossover and back when parallel platforms are not joined.
        """
        missing = [name for name in names if name not in self.stations]
        if missing:
            raise ValueError(f"Missing OSM stations: {missing}")
        start, end = self.closest(self.stations[names[0]]), self.closest(self.stations[names[-1]])
        path = shortest(self.graph, start, end)
        if not path:
            raise ValueError(f"No connected rail route: {names[0]} -> {names[-1]}")
        points = [[*self.nodes[start], 0], *[[*self.nodes[node], flags] for node, flags in path]]
        stops, previous = [], -1
        for name in names:
            x, z = self.stations[name]
            distance, index = min((math.hypot(p[0]-x, p[1]-z), i)
                                  for i, p in enumerate(points) if i > previous)
            if distance > 12000:
                raise ValueError(f"{name} is over 120 m from its connected route")
            stops.append([name, index])
            previous = index
        return {"points": points, "stops": stops}


def shortest(graph, start, end):
    queue, best, prev = [(0, start)], {start: 0}, {}
    while queue:
        distance, current = heapq.heappop(queue)
        if distance != best[current]:
            continue
        if current == end:
            break
        for node, length, flags in graph.get(current, []):
            candidate = distance + length
            if candidate < best.get(node, math.inf):
                best[node] = candidate
                prev[node] = (current, flags)
                heapq.heappush(queue, (candidate, node))
    if end not in best:
        return []
    path = []
    node = end
    while node != start:
        parent, flags = prev[node]
        path.append((node, flags))
        node = parent
    return path[::-1]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--source", type=Path, default=ROOT / "infra/data/osm/sochi.osm.pbf")
    cli.add_argument("--output", type=Path, default=ROOT / "apps/web/prototypes/polet/railways.json")
    args = cli.parse_args()
    rail = Railway()
    rail.apply_file(str(args.source), locations=True)
    routes = {ident: rail.route(names) for ident, names in ROUTES}
    payload = {"version": 1, "tracks": rail.tracks, "routes": routes}
    args.output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(rail.tracks)} railway ways, {len(rail.nodes)} nodes, "
          f"{sum(len(route['stops']) for route in routes.values())} route stops, "
          f"{args.output.stat().st_size} bytes", flush=True)


if __name__ == "__main__":
    main()
