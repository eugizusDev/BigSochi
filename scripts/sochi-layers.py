"""Rebuild local topo and coastal layers for the planner and flight simulator.

python -m pip install osmium numpy scipy Pillow
python scripts/sochi-layers.py WORK_DIRECTORY/sochi-web/polet

Data: local OpenStreetMap extract (ODbL) and Copernicus GLO-30.
"""
import argparse
import hashlib
import json
import math
import re
import struct
from collections import defaultdict
from pathlib import Path

import numpy as np
import osmium
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
MAP = ROOT / "apps/web/public/map"
WIDTH, HEIGHT = 4096, 3240


def pixel(p):
    return round((p[0] - 39) * WIDTH / 1.4), round((44.1 - p[1]) * HEIGHT / .8)


LANES = {
    "motorway": 17, "trunk": 15, "primary": 12, "secondary": 10, "tertiary": 8,
    "motorway_link": 7, "trunk_link": 7, "primary_link": 7, "secondary_link": 6,
    "residential": 5, "unclassified": 5, "living_street": 4,
}
ACCESS = {"service": 3.6, "pedestrian": 4, "cycleway": 2.4, "footway": 2, "steps": 1.8}
EAST_M = 111320 * math.cos(math.radians(43.7))
SIZE = 1536
DISTANCE_M = 8.0
BEACH_M, SURF_M = 32, 96


def road_profile(road, tags):
    circuit = road == "raceway"
    width = (6 if tags.get("sport") == "karting" else 13) if circuit else LANES.get(road) or ACCESS[road]
    walk = road in ACCESS and road != "service"
    lanes = tags.get("lanes", "")
    lanes = int(lanes) if re.fullmatch("[1-6]", lanes) and not (walk or circuit) else 0
    oneway = tags.get("oneway") in ("yes", "1", "-1")
    metres = re.fullmatch(r"(\d+(?:[.,]\d+)?)\s*m?", tags.get("width", "").strip())
    actual = float(metres[1].replace(",", ".")) if metres else 0
    if 1 <= actual <= 25:
        width = actual
    elif lanes:
        width = lanes * (3.5 if road in ("trunk", "motorway", "primary") else 3.2) + .6
    elif oneway and width >= 10 and not circuit:
        width = 7.5
    marked = not (walk or circuit) and (lanes >= 2 or (not lanes and width >= 7 and not oneway))
    bridge = tags.get("bridge") not in (None, "no")
    flags = int(walk) | int(marked) << 1 | int(bridge) << 2 | lanes << 3 | int(oneway) << 6 | int(circuit) << 7
    return width, flags


def road_record(points, road, tags):
    """Fine street centrelines, with 10 cm precision in the flight projection.

    Start each way with absolute coordinates, then store signed deltas. Keep
    the path intact across map tiles for continuous paint and bridge casings.
    """
    if tags.get("area") == "yes" or tags.get("tunnel") not in (None, "no"):
        return b""
    width, flags = road_profile(road, tags)
    first = previous = None
    data = bytearray()
    for lon, lat in points:
        p = round((lon - 39.7) * EAST_M * 10), round((43.7 - lat) * 1111320)
        if previous is None:
            first = previous = p
            continue
        dx, dz = p[0] - previous[0], p[1] - previous[1]
        pieces = math.ceil(max(abs(dx), abs(dz)) / 32767)
        for i in range(pieces):
            step = (round(dx*(i+1)/pieces)-round(dx*i/pieces),
                    round(dz*(i+1)/pieces)-round(dz*i/pieces))
            data.extend(struct.pack("<hh", *step))
        previous = p
    if not data:
        return b""
    return struct.pack("<iiHBB", *first, len(data)//4, round(width*10), flags) + data


def coast_field(coast, origin, metres, size=SIZE):
    """Signed metres across the OSM coast, positive offshore.

    Compute on a padded two-sample grid so the opposite bank of a cove can
    influence the next tile. Use the same lattice for both sides of the seam.
    """
    side = size * 2
    spacing = np.asarray(metres)[::-1] / 2
    pad = math.ceil(SURF_M / min(spacing)) + 2
    polygon = np.rint((np.asarray(coast) - origin) * side).astype(int) + pad
    sea = Image.new("L", (side + 2*pad, side + 2*pad))
    ImageDraw.Draw(sea).polygon(polygon.ravel().tolist(), fill=255)
    if sea.getextrema() in ((0, 0), (255, 255)):
        return Image.new("L", (size, size), sea.getpixel((0, 0)))
    wet = np.asarray(sea) > 0
    signed = distance_transform_edt(wet, sampling=spacing)
    signed -= distance_transform_edt(~wet, sampling=spacing)
    # Distance to the shoreline is midway between wet and dry sample centres.
    signed = signed[pad:-pad, pad:-pad]
    signed -= np.sign(signed) * min(spacing) * .5
    average = signed.reshape(size, 2, size, 2).mean(axis=(1, 3))
    encoded = np.rint((average + BEACH_M) * (255 / (BEACH_M + SURF_M)))
    return Image.fromarray(np.uint8(encoded.clip(0, 255)))


def stroke_field(lines, origin, metres, size=SIZE):
    """Signed distance to metric road/river edges, sampled at texel centres.

    Interpolating a one-pixel stroke changes its width with orientation and
    creates stairs. Interpolate the distance instead, then threshold in TSL.
    Split long spans so temporary arrays only cover a narrow band of texels.
    """
    field = np.zeros(size * size, np.uint8)
    if not lines:
        return field.reshape(size, size)
    starts, ends, radii = [], [], []
    for width, points in lines:
        p = (np.asarray(points) - origin) * size - .5
        starts.append(p[:-1])
        ends.append(p[1:])
        radii.append(np.full(len(p)-1, width / 2))
    start, end, radius = np.concatenate(starts), np.concatenate(ends), np.concatenate(radii)
    extent = (radius + DISTANCE_M)[:, None] / metres
    keep = ((np.maximum(start, end) + extent >= 0) & (np.minimum(start, end) - extent < size)).all(axis=1)
    start, end, radius = start[keep], end[keep], radius[keep]
    steps = np.maximum(1, np.ceil(np.max(np.abs(end-start), axis=1) / 8).astype(int))
    delta = (end - start) / steps[:, None]
    owner = np.repeat(np.arange(len(steps)), steps)
    sub = np.arange(len(owner)) - (np.cumsum(steps)-steps)[owner]
    start = start[owner] + delta[owner] * sub[:, None]
    for i in range(0, len(owner), 2048):
        ids = owner[i:i+2048]
        a = start[i:i+len(ids)]
        b, pad = a + delta[ids], (radius[ids] + DISTANCE_M)[:, None] / metres
        lo = np.clip(np.ceil(np.minimum(a, b) - pad), 0, size).astype(int)
        hi = np.clip(np.floor(np.maximum(a, b) + pad) + 1, 0, size).astype(int)
        w, h = (hi - lo).T
        count = w * h
        k = np.repeat(np.arange(len(ids)), count)
        index = np.arange(len(k)) - (np.cumsum(count)-count)[k]
        x, y = lo[k, 0] + index % w[k], lo[k, 1] + index // w[k]
        dx, dy = ((b - a) * metres).T
        px, py = (x - a[k, 0]) * metres[0], (y - a[k, 1]) * metres[1]
        t = np.clip((px * dx[k] + py * dy[k]) / np.maximum(dx*dx + dy*dy, 1e-10)[k], 0, 1)
        distance = radius[ids[k]] - np.hypot(px - t * dx[k], py - t * dy[k])
        encoded = np.clip(np.rint(127.5 * (1 + distance / DISTANCE_M)), 0, 255).astype(np.uint8)
        np.maximum.at(field, y * size + x, encoded)
    return field.reshape(size, size)


def area_mask(rings, origin, size, pad=0):
    """Scan-convert on a common pixel lattice, outer bank before its islands."""
    mask = Image.new("L", (size + 2*pad, size + 2*pad))
    draw = ImageDraw.Draw(mask)
    for polygon in rings:
        for i, ring in enumerate(polygon):
            coords = np.floor((ring - origin) * size).astype(int) + pad
            draw.polygon(coords.ravel().tolist(), fill=0 if i else 255)
    return mask


def water_field(polygons, origin, metres, size=SIZE):
    """Preserve mapped banks and holes; use the same signed metric as river strokes."""
    edges = [(0, ring) for polygon in polygons for ring in polygon]
    distance = stroke_field(edges, origin, metres, size)
    inside = np.asarray(area_mask(polygons, origin, size)) > 0
    return np.where(inside, 255 - distance, distance)


def contact_field(buildings, origin, metres, size=SIZE):
    """Soft ground contact from nearby footprints, including across tile edges.

    Alpha stays in [127,255] to preserve RGB distances in a canvas round trip.
    """
    if not buildings:
        return Image.new("L", (size, size), 255)
    radius = 5.5 / float(min(metres))
    pad = math.ceil(radius * 10)
    cover = area_mask(buildings, origin, size, pad)
    near = cover.filter(ImageFilter.GaussianBlur(radius))
    far = cover.filter(ImageFilter.GaussianBlur(2.8 * radius))
    shade = Image.blend(near, far, .33).crop((pad, pad, pad+size, pad+size))
    return shade.point([255 - round(x * 128 / 255) for x in range(256)])


class StreetTiles:
    """Rasterise metric widths on the same geographic lattice as the GLO-30 tiles."""

    def __init__(self, meta):
        self.rate = meta["lonRate"] / meta["tile"], meta["latRate"] / meta["tile"]
        self.west, self.north = meta["west"], meta["north"]
        self.metres = np.array([111320 * math.cos(math.radians(43.7)), 111132]) / self.rate / SIZE
        self.tiles = {tuple(key) for key in meta["tiles"]}
        self.lines = defaultdict(list)
        self.rivers = defaultdict(list)
        self.basins = defaultdict(list)
        self.buildings = defaultdict(list)
        self.quays = []
        self.outlines = set()
        self.ways = bytearray()

    def trace(self, name, line):
        """Samples for looking down the course of a named river in eagle sight."""
        if not name:
            return
        samples = self.rivers[name]
        for lon, lat in line:
            if samples and math.hypot((samples[-1][0]-lon)*80500, (samples[-1][1]-lat)*111132) < 120:
                continue
            samples.append((lon, lat))

    def quay(self, line, pier):
        # Two closed ways in the sea port trace the same breakwater from
        # different starting nodes. Compare the edges, including the closing
        # edge, regardless of winding. Do not draw coplanar faces twice.
        key = pier, frozenset((min(a, b), max(a, b)) for a, b in zip(line, line[1:]))
        if key not in self.outlines:
            self.outlines.add(key)
            self.quays.append({"pier": pier, "points": line})

    def point(self, ll):
        return (ll[0] - self.west) * self.rate[0], (self.north - ll[1]) * self.rate[1]

    def intersecting(self, points, margin):
        x, y = zip(*points)
        pad = margin / (min(self.metres) * SIZE)
        for i in range(math.floor(min(x) - pad), math.floor(max(x) + pad) + 1):
            for j in range(math.floor(min(y) - pad), math.floor(max(y) + pad) + 1):
                if (i, j) in self.tiles:
                    yield i, j

    def add(self, line, river, width):
        points = list(map(self.point, line))
        for key in self.intersecting(points, width + DISTANCE_M):
            self.lines[key].append((river, width, points))

    def polygon(self, rings, building):
        paths = [np.array([self.point((n.lon, n.lat)) for n in ring]) for ring in rings]
        if len(paths[0]) < 4:
            return
        storage = self.buildings if building else self.basins
        for key in self.intersecting(paths[0], 60 if building else DISTANCE_M):
            storage[key].append(paths)

    def export(self, folder, shore):
        folder.mkdir(exist_ok=True)
        digest = hashlib.sha256()
        coast = list(map(self.point, shore))
        for i, j in sorted(self.tiles):
            channels = [coast_field(coast, (i, j), self.metres)]
            for water in (False, True):
                lines = [(w, p) for river, w, p in self.lines[i, j] if river == water]
                field = stroke_field(lines, (i, j), self.metres)
                if water and self.basins[i, j]:
                    banks = water_field(self.basins[i, j], (i, j), self.metres)
                    field = np.maximum(field, banks)
                channels.append(Image.fromarray(field))
            channels.append(contact_field(self.buildings[i, j], (i, j), self.metres))
            image = Image.merge("RGBA", channels)
            path = folder / f"{i}-{j}.webp"
            image.save(path, lossless=True, method=2)
            digest.update(path.read_bytes())
        rivers = [{"name": name, "points": points} for name, points in sorted(self.rivers.items()) if len(points) >= 5]
        (folder / "ways.bin").write_bytes(self.ways)
        index = dict(size=SIZE, distanceM=DISTANCE_M, coastM=[-BEACH_M, SURF_M], version=digest.hexdigest()[:12],
                     ways=hashlib.sha256(self.ways).hexdigest()[:12],
                     tiles=sorted(self.tiles), rivers=rivers, quays=self.quays, contactAlpha=True)
        (folder / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")
        print("Detailed coast and streets:", len(self.tiles), "tiles,", len(self.quays), "piers and breakwaters")


class SurfaceAreas(osmium.SimpleHandler):
    """Let libosmium assemble closed ways and multipolygons with their holes."""
    def __init__(self, detail):
        super().__init__()
        self.detail = detail
        self.waters = 0

    def area(self, area):
        building = area.tags.get("building") not in (None, "no", "ruins", "construction")
        water = (area.tags.get("natural") == "water" or area.tags.get("landuse") == "reservoir"
                 or area.tags.get("waterway") == "riverbank")
        if not (water or building):
            return
        for outer in area.outer_rings():
            self.detail.polygon([outer, *area.inner_rings(outer)], building)
            self.waters += int(water)


class Hydrography(osmium.SimpleHandler):
    def __init__(self, detail=None):
        super().__init__()
        self.detail = detail
        self.shore = {}
        self.roads = Image.new("L", (WIDTH, HEIGHT))
        self.rivers = Image.new("L", (WIDTH, HEIGHT))

    def way(self, way):
        coast = way.tags.get("natural") == "coastline"
        road = way.tags.get("highway")
        channel = way.tags.get("waterway")
        river = channel == "river"
        minor = self.detail and channel in ("stream", "canal") and way.tags.get("intermittent") != "yes"
        quay = self.detail and way.tags.get("man_made") in ("pier", "breakwater")
        circuit = road == "raceway" and way.tags.get("sport") in ("motor", "karting") and way.tags.get("area") != "yes"
        street = self.detail and (road in LANES or road in ACCESS or circuit)
        if not coast and not river and road not in LANES and not minor and not quay and not street:
            return
        line = [(round(n.lon, 6), round(n.lat, 6)) for n in way.nodes if n.location.valid()]
        if len(line) < 2:
            return
        if street:
            self.detail.ways.extend(road_record(line, road, way.tags))
            if road in ACCESS and not (coast or river or minor or quay):
                return
        if quay:
            self.detail.quay(line, way.tags["man_made"] == "pier")
        if self.detail and not coast and not quay and way.tags.get("tunnel") in (None, "no"):
            if river or minor:
                width = {"river": 14, "stream": 4, "canal": 6}[channel]
                if river:
                    self.detail.trace(way.tags.get("name:ru") or way.tags.get("name"), line)
                try:
                    width = max(3, min(90, int(float(way.tags.get("width", str(width))))))
                except (ValueError, OverflowError):
                    pass
            else:
                width, _ = road_profile(road, way.tags)
            self.detail.add(line, river or minor, width)
        if coast and line[0] != line[-1]:
            self.shore[way.nodes[0].ref] = way.nodes[-1].ref, line
        elif river:
            ImageDraw.Draw(self.rivers).line(list(map(pixel, line)), 255, width=2)
        elif road in {"trunk", "motorway", "primary", "secondary", "tertiary"}:
            ImageDraw.Draw(self.roads).line(list(map(pixel, line)), 240 if road in {"primary", "trunk"} else 150)

    def polygon(self):
        starts = set(self.shore) - {end for end, line in self.shore.values()}
        if len(starts) != 1:
            raise ValueError("Check continuity of the OSM coastline")
        start = starts.pop()
        joined = []
        while start in self.shore:
            start, line = self.shore.pop(start)
            joined.extend(line[:-1])
        joined.append(line[-1])
        # The extract is a NW -> SE chain, with land on its left.
        if joined[0][1] < 44.1 or joined[-1][1] > 43.3:
            raise ValueError("OSM coastline does not span the DEM")
        return joined + [(joined[-1][0], 42), (37, 42), (37, joined[0][1]), joined[0]]


def shading(dem: Path):
    grid = json.loads((dem / "terrain.json").read_text())
    z = np.fromfile(dem / "terrain.i16", "<i2").reshape((grid["rows"], grid["cols"])).astype(np.float32)
    north, east = np.gradient(gaussian_filter(z, .7), 92.6, 67.1)
    slope = (north + east + .6) / np.sqrt(1 + north ** 2 + east ** 2)
    # ImageSource interpolates in Mercator, so sample at equal projected y.
    edges = np.arcsinh(np.tan(np.deg2rad([44.1, 43.3])))
    lat = np.rad2deg(np.arctan(np.sinh(np.linspace(*edges, grid["rows"]))))
    y = (44.1 - lat) * (grid["rows"] - 1) / .8
    slope = map_coordinates(slope, np.meshgrid(y, np.arange(grid["cols"]), indexing="ij"), order=1, mode="nearest")
    light = np.clip((slope - .57) * 70 + 147, 55, 215)
    rgb = np.stack((light - 28, light + 21, light + 3), axis=2).astype(np.uint8)
    Image.fromarray(rgb).save(MAP / "ridge.webp", quality=89)


def main(folder: Path, *, flight_only: bool, detail: bool):
    tiles = StreetTiles(json.loads((folder / "relief/index.json").read_text())) if detail else None
    data = Hydrography(tiles)
    source = str(ROOT / "infra/data/osm/sochi.osm.pbf")
    data.apply_file(source, locations=True)
    polygon = data.polygon()
    if tiles:
        areas = SurfaceAreas(tiles)
        areas.apply_file(source, locations=True)
        print("OSM water polygons:", areas.waters)
        tiles.export(folder / "streets", polygon)
        return
    shore = Image.new("L", (WIDTH, HEIGHT))
    ImageDraw.Draw(shore).polygon(list(map(pixel, polygon)), fill=255)
    depth = distance_transform_edt(np.asarray(shore) > 0)
    shore = Image.fromarray(np.where(depth > 0, np.minimum(255, 110 + np.sqrt(depth) * 18), 0).astype(np.uint8))
    # Red: sea and offshore distance. Green: main roads. Blue: rivers.
    Image.merge("RGB", (shore, data.roads, data.rivers)).save(folder / "layers.webp", lossless=True)
    if not flight_only:
        sea = {"type": "Polygon", "coordinates": [polygon[::-1]]}
        (MAP / "sea.geojson").write_text(json.dumps(sea, separators=(",", ":")))
        shading(folder)
    print("OSM shoreline:", len(polygon), "points")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--flight-only", action="store_true", help="Leave the planner's public tiles untouched")
    parser.add_argument("--detail", action="store_true", help="Only generate streamed local OSM masks")
    args = parser.parse_args()
    main(args.folder, flight_only=args.flight_only, detail=args.detail)
