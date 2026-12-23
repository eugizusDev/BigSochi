"""Rebuild local topo and coastal layers for the planner and flight simulator.

python -m pip install osmium numpy scipy Pillow
python scripts/sochi-layers.py WORK_DIRECTORY/sochi-web/polet

Data: local OpenStreetMap extract (ODbL) and NASA SRTM.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import osmium
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
MAP = ROOT / "apps/web/public/map"
WIDTH, HEIGHT = 4096, 3240


def pixel(p):
    return round((p[0] - 39) * WIDTH / 1.4), round((44.1 - p[1]) * HEIGHT / .8)


class Hydrography(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.shore = {}
        self.roads = Image.new("L", (WIDTH, HEIGHT))
        self.rivers = Image.new("L", (WIDTH, HEIGHT))

    def way(self, way):
        coast = way.tags.get("natural") == "coastline"
        road = way.tags.get("highway")
        river = way.tags.get("waterway") == "river"
        if not coast and not river and road not in {"trunk", "motorway", "primary", "secondary", "tertiary"}:
            return
        line = [(round(n.lon, 6), round(n.lat, 6)) for n in way.nodes if n.location.valid()]
        if len(line) < 2:
            return
        if coast and line[0] != line[-1]:
            self.shore[way.nodes[0].ref] = way.nodes[-1].ref, line
        elif river:
            ImageDraw.Draw(self.rivers).line(list(map(pixel, line)), 255, width=2)
        elif road:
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


def main(folder: Path, *, flight_only: bool):
    data = Hydrography()
    data.apply_file(str(ROOT / "infra/data/osm/sochi.osm.pbf"), locations=True)
    polygon = data.polygon()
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
    args = parser.parse_args()
    main(args.folder, flight_only=args.flight_only)
