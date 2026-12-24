"""Local editorial map prints from the same Sochi DEM, shore and imagery as the game."""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance
from scipy.ndimage import gaussian_filter

OUT = Path(__file__).resolve().parents[1] / "apps/web/public/map"
VIEWS = [
    (39.737, 43.578, 320), (39.834, 43.56, 430), (40.245, 43.66, 720),
    (39.641, 43.669, 380), (39.956, 43.414, 400), (39.906, 43.567, 740),
    (39.347, 43.903, 650), (39.799, 43.603, 470), (39.984, 43.951, 680),
    (39.765, 43.553, 780), (39.651, 43.704, 1320), (40.18, 43.735, 1150),
]


def create(source):
    photo = Image.open(source / "caucasus.jpg")
    layers = Image.open(source / "layers.webp")
    dem = np.fromfile(source / "terrain.i16", "<i2").reshape(961, 1681).astype(np.float32)
    hills = Image.fromarray(gaussian_filter(dem, .62))
    for i, (lng, lat, w) in enumerate(VIEWS):
        x, y = (lng - 39) / 1.4 * 4096, (44.1 - lat) / .8 * 3240
        x, y = np.clip(x, w/2, 4096-w/2), np.clip(y, w/4, 3240-w/4)
        box = (x-w/2, y-w/4, x+w/2, y+w/4)
        def crop(im):
            return np.array(im.resize((840, 420), Image.Resampling.BICUBIC,
                            box=tuple(max(0, v * im.size[j % 2] / photo.size[j % 2]) for j, v in enumerate(box))))
        z = crop(hills)
        sea, roads, rivers = crop(layers).transpose(2, 0, 1) / 255
        a, b = np.gradient(z)
        slopes = (a + b) / (np.sqrt(1 + a*a + b*b))
        lines = np.minimum(1, np.abs((z/65+.5) % 1 - .5) * 25)
        terrain = np.array([202, 219, 171]) + (slopes*27 - z/16 - (1-lines)*26)[..., None]
        sat = crop(photo).astype(float)
        if i % 3:
            ground = .9 * sat + .22 * terrain + (slopes * 12)[..., None]
        else:
            ground = terrain + sat*.10
        ocean = np.array([129, 219, 207]) - np.array([103, 91, 48]) * sea[..., None]
        result = np.where((sea > .23)[..., None], ocean, ground)
        result = np.where((rivers > .5)[..., None], [93, 186, 193], result)
        result = result * (1 - .8 * roads[..., None]) + np.array([255, 215, 136]) * roads[..., None]
        cover = Image.fromarray(np.uint8(result.clip(0, 255)))
        ImageEnhance.Color(cover).enhance(1.17).save(OUT / f"field-{i}.webp", quality=81)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    create(parser.parse_args().source)
