"""Rebuild the three checked-in flight materials, independently of a game build.

The rock and ground microstructure comes from Poly Haven, CC0:
https://polyhaven.com/a/marble_cliff_01, /a/rock_face_03, /a/aerial_rocks_01,
/a/grass_ground. Cache their 1k JPGs locally. No remote requests in the game.
The foliage atlas is a seeded synthetic normal/light/coverage bake.
"""
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "apps/web/prototypes/polet"
CACHE = ROOT / "out/cache/materials"


def scan(name):
    def channel(key, suffix):
        file = CACHE / f"{name}_{key}.jpg"
        if not file.exists():
            import requests
            url = f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{name}/{name}_{suffix}_1k.jpg"
            response = requests.get(url, timeout=40)
            response.raise_for_status()
            file.write_bytes(response.content)
        return np.asarray(Image.open(file).convert("RGB"), np.float32) / 255

    grey = channel("Diffuse", "diff").mean(axis=2)
    normal = channel("nor_gl", "nor_gl")[:, :, :2]
    return np.dstack((normal, .5 + (grey-grey.mean()) * (.17/grey.std())))


def rock():
    CACHE.mkdir(exist_ok=True, parents=True)
    for kind, a, b in (("limestone", "marble_cliff_01", "rock_face_03"),
                       ("meadow", "aerial_rocks_01", "grass_ground")):
        detail = scan(a) * .68 + scan(b) * .32
        detail[:, :, :2] = .5 + (detail[:, :, :2]-.5)*1.6
        image = Image.fromarray(np.uint8(np.clip(detail*255, 0, 255)))
        image.resize((768, 768), Image.Resampling.LANCZOS).save(DEST / f"material-{kind}.webp", quality=94)


def canopy():
    # RG encodes a screen-space normal. Render twigs from the trunk outward,
    # then up through the crown so upper branches cover the shaded inner ones.
    rng = random.Random(30539)
    u = rng.uniform
    side = 256
    sheet = Image.new("RGBA", (4*side, 3*side))
    for tile in range(12):
        fir = 4 <= tile < 8
        top = tile >= 8
        img = Image.new("RGBA", (side, side))
        pixels = img.load()
        def leaf(x, y, nx, ny, light, radius):
            x, y = round(x), round(y)
            r = math.ceil(radius)
            if not (r+3 < x < 252-r and r+3 < y < 252-r):
                return
            tone = round(min(255, max(19, light * u(.65, 1.28))))
            for dx in range(-r, r+1):
                for dy in range(-r, r+1):
                    if dx*dx+dy*dy <= radius**2*u(.62, 1.32):
                        pixels[x+dx, y+dy] = (round(128+nx*102+18*dx/r), round(128+ny*102-18*dy/r), tone, 255)
        lean = u(-13, 13)
        if not top:
            for j in range(229, 30, -1):
                leaf(128+lean*(1-j/230), j, 0, 0, 49, 1.2+j/114)
        def tuft(x, y, size, nx, ny, light):
            leaf(x, y, nx, ny, light*.48, size*.42)
            for _ in range(31):
                angle = u(0, math.tau)
                reach = rng.random()**.59
                a, b = math.cos(angle)*reach, math.sin(angle)*reach
                leaf(x+a*size, y+b*size*(.52 if fir else .87), .61*nx+.39*a, .61*ny-.39*b,
                     light*(1.24-.48*reach-.28*b), u(.68, 1.6)+size*.091)
        if fir:
            for j in range(25):
                y = 201-7.6*j
                reach = (y/208)**.77*104*u(.56, 1.09)
                for k in (-1, 1, u(-.55, .55)):
                    x = 128+lean*(1-y/230)
                    for n in range(9):
                        t = n/8
                        a = x+k*t*reach
                        b = y+reach*(.62*t-.37*t*t)+u(-3, 3)
                        tuft(a, b, (4+reach*.09)*(1-.54*t), k*t, .45-.47*t, 122+65*t+41*j/25)
        else:
            ry = 99 if top else 91
            for branch in range(48):
                angle = branch*2.39996
                radius = math.sqrt(1-branch/48)*u(.62, 1.07)
                a, b = math.cos(angle)*radius, math.sin(angle)*radius
                x, y = 128+a*104+lean*.42, (128 if top else 116)+b*ry
                width = u(12, 25)
                for k in range(8):
                    c = k*2.4
                    dx, dy = math.cos(c)*u(.1, 1), math.sin(c)*u(.1, 1)
                    tuft(x+width*dx, y+width*dy, width*u(.43, .83),
                         a*.61+.39*dx, -b*.62-.38*dy, (194-58*radius-53*b-39*dy)*u(.68, 1.25))
        sheet.paste(img, (tile % 4*side, tile//4*side))
    sheet.save(DEST / "material-crowns.webp", quality=94, method=6)


if __name__ == "__main__":
    rock()
    canopy()
