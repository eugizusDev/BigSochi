"""Bake editable Sochi architecture and street props with Sculta.

npm install --prefix out/sculta --ignore-scripts --save-exact sculta-3d@0.4.6
out/venv/Scripts/python scripts/flight-sculpt.py

The GLBs, Sculta-Pipe sources and previews are retained under out/sculta.
Only the flattened, centimetre-quantised meshes ship to the browser.
"""
import json
import math
import struct
import subprocess
import zlib
from pathlib import Path

import numpy as np
import osmium
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "out/sculta"
CLI = BUILD / "node_modules/sculta-3d/bin/sculta.mjs"
LIBRARY = ROOT / "apps/web/prototypes/polet/scenery.bin"
PALETTE = {
    "ivory": "f0e5c9", "trim": "fffaeb", "stone": "aa997e", "ashlar": "bdac8a",
    "shade": "746756", "tile": "934b34", "gold": "e6ad3b", "window": "344651",
    "bronze": "856141", "glass": "416073", "hull": "ecf0ea", "teak": "b98e64",
    "rubber": "22242b", "body": "f5f3ee", "tail": "b5261b", "lamp": "f5da99",
    "balustrade": "8b9b9f", "concrete": "dbd8cb", "granite": "a4a298",
    "bark": "846544", "husk": "604328", "frond": "536634", "fern": "758242", "leaf": "344d26",
    "aluminium": "c0c6c8", "zinc": "969da4", "snow": "e3e5e3", "curtain": "708697",
    "railwhite": "e7dfc9", "raildark": "263238", "railroof": "98999a",
    "mallwhite": "dfe2df", "mallframe": "616c70", "mallglass": "466b7b",
    "mallblue": "365884", "mallaqua": "75aeb8", "mallgreen": "8ca94f",
    "mallred": "a84654", "mallorange": "e4a857",
}


class Model:
    def __init__(self):
        self.lines = []

    def part(self, shape, colour, at=(0, 0, 0), repeat=None, rotation=0):
        if repeat:
            count, dx, dy, dz = repeat
            shape += f" | array({count},({dx},{dy},{dz}))"
        rgb = tuple(round(v/255, 4) for v in bytes.fromhex(PALETTE[colour]))
        shape += f" | move{at}"
        if rotation:
            shape += f" | rot(0,0,{rotation})"
        self.lines.append(f'p{len(self.lines)} = {shape} | mat("{colour}",color={rgb})')

    def box(self, dims, at, colour, **kwargs):
        self.part(f"box{dims}", colour, at, **kwargs)

    def roof(self, x, y, z, width, depth, rise, inset, colour="tile"):
        def rect(a, b):
            return [(-a, -b), (a, -b), (a, b), (-a, b)]
        rings = [(0, rect(width/2, depth/2)), (rise, rect(width/2-inset, .12))]
        self.part(f"loft({rings})", colour, (x, y, z))


def terminal(m):
    # 111 x 41 m OSM plan. The spire sits on the central axis, about 7 m
    # seaward of the envelope centre. The sea facade faces local -Y.
    m.box((111, 25, 6), (0, -1, -2.35), "stone")
    # Copernicus interpolates the pier edge into the sea. Retain the quay
    # face down to sea level even with terrain exaggeration at its maximum.
    m.box((111.7, 16.4, 16), (0, -21.5, -7.94), "granite")
    m.box((111.9, 15.9, .18), (0, -21.65, .15), "ashlar")
    m.box((110.7, 2.32, .22), (0, -14.5, .35), "concrete")
    m.box((110.5, 1.48, .22), (0, -14.08, .55), "ivory")
    m.box((111.9, .42, .25), (0, -29.49, .29), "concrete")
    m.box((.28, 12.8, .045), (-52.5, -22.45, .245), "stone", repeat=(16, 7, 0, 0))
    for sign in (-1, 1):
        x = sign*6.9
        m.part("cyl(.24,.87,segs=8,z0=.24)", "bronze", (x, -25, 0), (4, sign*14, 0, 0))
        m.part("cone(.108,.065,4,segs=8) | align_z0(1.11)", "rubber", (x, -25, 0), (4, sign*14, 0, 0))
        m.part("sphere(.32,segs=8)", "lamp", (x, -25, 5.34), (4, sign*14, 0, 0))
    m.box((110, 15, 11.8), (0, 3.5, 6.42), "ivory")
    m.box((23, 39, 12.2), (0, 7.7, 6.27), "ivory")
    m.box((112, 26, .65), (0, -1, 12.38), "trim")
    m.box((112.1, 26.1, .27), (0, -1, 12.72), "shade")
    m.box((111.2, 25.8, .26), (0, -1, 11.92), "stone")
    m.roof(0, -1, 12.7, 112.6, 26.4, 3.05, 11.6)
    m.roof(0, 19.8, 12.4, 24.3, 16, 2.8, 6.8)
    for sign in (-1, 1):
        for y in (-4.04, 11.04):
            for h in (3.15, 8.77):
                m.box((3.42, .16, 4.04), (sign*14.5, y, h), "window", repeat=(8, sign*5.34, 0, 0))
                m.box((.16, .21, 4.1), (sign*14.5, y, h), "ivory", repeat=(8, sign*5.34, 0, 0))
        for h in (2.9, 8.55):
            m.box((.17, 2.24, 3.3), (sign*55, -1.6, h), "glass", repeat=(4, 0, 3.4, 0))
        for y in (-13, 11.6):
            for shape, colour in [
                ("cyl(.84,.9,segs=8,z0=.65)", "ivory"),
                ("cone(.54,.44,9.95,segs=10) | align_z0(1.55)", "trim"),
                ("cyl(.79,.74,segs=8,z0=11.5)", "ivory"),
            ]:
                m.part(shape, colour, (sign*11.9, y, 0), (9, sign*5.34, 0, 0))
        m.box((43.6, 9.3, .46), (sign*33, -8.7, 6.02), "trim")
        m.box((42.3, .3, .98), (sign*33, -12.65, 6.74), "stone")
        m.box((5.3, 14.8, 12.4), (sign*52.35, -6.1, 6.3), "ivory")
        m.box((3.4, .18, 8.9), (sign*52.35, -13.5, 6.15), "window")
    m.box((20, .28, 8.85), (0, -11.9, 5.12), "glass")
    m.part("cyl(.57,11.6,segs=10,z0=.65)", "trim", (-9, -13, 0), (7, 3, 0, 0))
    for angle, y in ((0, -13.6), (180, -27.3)):
        m.part("extrude2d([(-12,0),(12,0),(0,4.7)],0,1.12) | rot(90,0,0)",
               "ivory", (0, y, 12.35), rotation=angle)
        m.box((5.4, .58, 4.35), (0, y-1, 12.1), "stone", rotation=angle)
        m.part("cyl(1.46,.21,segs=24,axis=y)", "trim", (0, y-1.37, 12.35), rotation=angle)
        m.box((.2, .12, 1.24), (0, y-1.55, 12.89), "rubber", rotation=angle)
        m.box((.96, .12, .24), (.44, y-1.55, 12.35), "rubber", rotation=angle)
        m.box((24.4, 1.4, .42), (0, y-.54, 12.27), "trim", rotation=angle)
    for n, (w, d, z, height, bays) in enumerate([(23, 20, 12.7, 6.3, 7), (14, 13, 19, 7, 5), (8, 8, 26, 9, 3)]):
        m.box((w, d, height), (0, 0, z+height/2), "ivory")
        m.box((w+1.4, d+1.4, .64), (0, 0, z+height), "trim")
        m.box((w+.65, d+.65, .34), (0, 0, z+height-.51), "stone")
        for angle in range(0, 360, 90):
            a, b = (w, d) if angle % 180 == 0 else (d, w)
            step = a/bays
            m.box((step*.46, .19, height-2.34), (-(bays-1)*step/2, -b/2, z+height*.48),
                  "window", repeat=(bays, step, 0, 0), rotation=angle)
            m.box((.44, .48, height-1), (-a/2+step, -b/2, z+height*.5),
                  "trim", repeat=(bays-1, step, 0, 0), rotation=angle)
            if n < 2:
                m.part("revolve([(.61,0),(.57,.53),(.31,1.3),(.46,2),(.27,2.4),(.05,2.55)],segs=7)",
                       "ashlar", (a/2-.37, b/2-.37, z+height+.32), rotation=angle)
    m.part("revolve([(5,35),(5,35.6),(3.8,36.3),(3.6,37),(2,37.5)],segs=12)", "ivory")
    m.part("revolve([(1.74,37.5),(1,49),(.7,53),(.13,68.8)],segs=12)", "gold")
    m.part("cone(2.4,.95,15,segs=8) | align_z0(37.5)", "bronze")
    m.part("revolve([(2.63,37.5),(2.62,38),(2.54,38.2)],segs=12)", "gold")
    for k in range(8):
        m.part("tube([(2.46,0,38),(1,0,52.4)],r=.085)", "gold", rotation=k*45)
    m.part("sphere(.48,segs=10)", "gold", (0, 0, 67.5))
    star = [(round(math.cos(i*math.pi/8)*(1.55 if i%2 == 0 else .52), 4),
             round(math.sin(i*math.pi/8)*(1.55 if i%2 == 0 else .52), 4)) for i in range(16)]
    for angle in (0, 90):
        m.part(f"extrude2d({star},-.1,.1) | rot(90,0,0)", "gold", (0, 0, 69.55), rotation=angle)


def akhun(m):
    # Rough limestone belvedere with an open upper gallery and crenellations.
    m.part("box(11.5,9.4,31,z0=-11) | bevel(vertical,.34)", "granite")
    m.box((12.3, 10.1, 1.05), (0, 0, 20.25), "concrete")
    m.box((9.3, 8.3, 6.6), (0, 0, 23.88), "granite")
    m.box((11.3, 9.8, .64), (0, 0, 26.97), "shade")
    for angle in range(0, 360, 90):
        w, d = (11.5, 9.4) if angle % 180 == 0 else (9.4, 11.5)
        m.box((.61, .32, 1.71), (-w*.22, -d/2, 4.5), "shade", repeat=(2, 0, 0, 5.4), rotation=angle)
        m.box((.68, .28, 1.82), (w*.22, -d/2, 6.9), "window", repeat=(2, 0, 0, 5.4), rotation=angle)
        for z, count, size in [(15.7, 2, 1.25), (24.3, 4, .77)]:
            depth = d/2 if z < 20 else (4.15 if angle % 180 == 0 else 4.65)
            for k in range(count):
                x = (k-(count-1)*.5)*size*1.52
                m.box((size, .23, size*1.78), (x, -depth, z), "window", rotation=angle)
                m.part(f"cyl({size*.5},.22,segs=12,axis=y)", "window",
                       (x, -depth, z+size*.87), rotation=angle)
            m.box((size*count*1.64, .48, .23), (0, -depth, z-size*.94), "concrete", rotation=angle)
        m.box((w+.18, .64, .37), (0, -d/2, 18.9), "ashlar", rotation=angle)
        m.box((.43, .96, .69), (-w/2+.73, -d/2+.12, 26.38),
              "granite", repeat=(7, (w-1.46)/6, 0, 0), rotation=angle)
        m.box((1.62, 1.13, 1.6), (-w/2+.67, -d/2+.42, 28.83),
              "ashlar", repeat=(4, (w-1.34)/4, 0, 0), rotation=angle)
    m.box((12, 9.8, 1), (0, 0, 27.64), "granite")
    m.box((11.48, 9.61, .44), (0, 0, 28.38), "granite")


def launch(m):
    m.part("loft([(-.35,[(-4,-1.3),(3,-1),(5,0),(3,1),(-4,1.3)]),"
           "(1,[(-5.3,-1.87),(3,-1.66),(6.1,0),(3,1.66),(-5.3,1.87)])])", "hull")
    m.box((7.6, 3.2, .15), (-1.35, 0, 1.08), "teak")
    m.part("loft([(1.12,[(-2.8,-1.4),(3,-1.4),(3,1.4),(-2.8,1.4)]),"
           "(2.39,[(-2.5,-1.2),(1.5,-1.2),(1.5,1.2),(-2.5,1.2)])])", "glass")
    m.box((4.7, 2.86, .24), (-.64, 0, 2.51), "hull")
    m.box((.14, .14, 2.5), (-1, 0, 3.85), "hull")


def saloon(m):
    m.box((4.36, 1.84, .83), (0, 0, .66), "body")
    m.part("loft([(1.07,[(-1.75,-.86),(1.4,-.86),(1.4,.86),(-1.75,.86)]),"
           "(1.64,[(-1.09,-.72),(.65,-.72),(.65,.72),(-1.09,.72)])])", "window")
    m.box((1.8, 1.46, .08), (-.22, 0, 1.65), "body")
    m.box((.12, 1.47, .24), (-2.15, 0, .78), "tail")
    m.box((.12, 1.47, .24), (2.15, 0, .78), "lamp")
    m.part("cyl(.34,1.89,segs=8,axis=y)", "rubber", (-1.39, 0, .34), (2, 2.78, 0, 0))


def balcony(m):
    # Anchor along the back edge. Positive glTF Z points out from the wall.
    m.box((3.35, 1.24, .20), (0, -.54, 0), "concrete")
    m.box((3.26, .095, .74), (0, -1.08, .5), "balustrade")
    m.box((3.36, .12, .085), (0, -1.09, .93), "concrete")
    m.box((.13, 1.12, .96), (-1.6, -.53, .52), "concrete", repeat=(2, 3.2, 0, 0))


def palm(m):
    # A crown of arching, folded blades around the terminal bud. Slender
    # loft sections alternate with broad ones to break up the outer edge.
    m.part("cone(.32,.23,8.2,segs=9) | align_z0(-1.5)", "bark")
    m.part("cone(.28,.44,.93,segs=9) | align_z0(6.11)", "husk")
    for i in range(17):
        pitch = i / 16
        span = 3.43 - 1.98*pitch**3
        rings = []
        for j in range(10):
            t = j/9
            width = .043 + math.sin(t*math.pi)*(.49 if j % 2 else .23)
            rise = t*(3.25 + .68*pitch) - t*t*(4.8 - 3.24*pitch)
            # The loft runs up local Z and rotates onto the radial axis.
            rings.append((round(t*span, 3), [(round(x-rise, 3), round(y, 3)) for x, y in
                          [(-.09, 0), (.23*width, -width), (.04, 0), (.23*width, width)]]))
        pigment = "leaf" if i < 5 else "frond" if i < 12 else "fern"
        m.part(f"loft({rings},segs=8) | rot(0,90,0)", pigment, (0, 0, 6.62+.51*pitch), rotation=i*137.5)


def railway(m):
    """Sochi station, model origin at the clock tower; local X runs along the station.

    The OSM station components extend approximately X=-94..52, Y=-46..0 m.
    Local +Y faces the city square; the opposite facade faces the platforms.
    Measured references give a 55 m spire and a 5 m clock diameter.
    """
    m.box((146, 8.2, 15), (-21, -42, 3.5), "stone")
    m.box((146, 7.5, 15), (-21, -4.25, 3.5), "stone")
    # The upper cream storeys are separate from the sandstone foundations.
    for y, depth in ((-42, 8.2), (-4.25, 7.5)):
        m.box((146, depth, 8.8), (-21, y, 6.2), "railwhite")
        for z, thick in ((1.85, .44), (10.4, .45), (11.15, .55)):
            m.box((147, depth+.9, thick), (-21, y, z), "trim")
        m.roof(-21, y, 11.4, 146.6, depth+.7, 1.5, 2.8, "railroof")
    for x, width in ((-90, 8), (-59, 7), (-5, 7), (45, 14)):
        m.box((width, 33.8, 14.8), (x, -23.2, 3.5), "stone")
        m.box((width, 33.8, 8.8), (x, -23.2, 6.2), "railwhite")
        m.box((width+.6, 34.3, .46), (x, -23.2, 10.65), "trim")
        roof = "loft([(0,[(-17,-5),(17,-5),(17,5),(-17,5)]),(1.5,[(-14,-.12),(14,-.12),(14,.12),(-14,.12)])])"
        m.part(roof+" | rot(0,0,90)", "railroof", (x, -23.2, 11))
    # Three open courts retain the complex's characteristic aerial silhouette.
    for x, length in ((-74, 20), (-32, 45), (19, 34)):
        m.box((length, 28, .18), (x, -23, .2), "ashlar")
        m.part("cyl(2.8,.22,segs=18,z0=.3)", "granite", (x, -23, 0))
        m.part("cyl(2.15,.12,segs=18,z0=.54)", "mallglass", (x, -23, 0))
    # Deep, rhythmic arcades on the city and platform facades.
    for y, sign in ((-.48, 1), (-46.12, -1)):
        for k in range(17):
            x = -87+k*8.15
            if abs(x) < 8 and sign == 1:
                continue
            m.box((4.65, .14, 5.3), (x, y+sign*.09, 5.25), "raildark")
            m.part("cyl(2.325,.14,segs=20,axis=y)", "raildark", (x, y+sign*.09, 7.9))
            m.box((.42, .34, 8.65), (x-2.86, y+sign*.15, 5.6), "trim")
            m.box((5.72, .4, .33), (x, y+sign*.18, 2.5), "ashlar")
        m.box((146.8, .38, .56), (-21, y+sign*.18, 10.35), "trim")
        m.box((146.8, .48, .3), (-21, y+sign*.18, 11.25), "ashlar")
        for k in range(24):
            m.part("revolve([(.21,0),(.3,.34),(.17,.8),(.09,1.3)],segs=8)",
                   "trim", (-90+k*6, y+sign*.08, 11.4))
    # Tall square shaft, the clock faces, lantern, corner finials and spire.
    m.box((11.2, 11.2, 38), (0, 0, 17), "railwhite")
    for z, width, height in ((.8, 12, .8), (26.1, 11.7, .35), (36.8, 12, .55), (38, 13, .8)):
        m.box((width, width, height), (0, 0, z), "trim")
    for rotation in (0, 90, 180, 270):
        for z in (5, 12, 19, 25):
            m.box((.45, .13, 2.2), (0, -5.67, z), "raildark", rotation=rotation)
        m.part("cyl(2.78,.24,segs=32,axis=y)", "trim", (0, -5.73, 31.7), rotation=rotation)
        m.part("cyl(2.50,.27,segs=32,axis=y)", "raildark", (0, -5.89, 31.7), rotation=rotation)
        m.part("cyl(.45,.30,segs=16,axis=y)", "trim", (0, -6.05, 31.7), rotation=rotation)
        for tick in range(12):
            theta = tick*math.pi/6
            m.part("cyl(.115,.18,segs=8,axis=y)", "trim",
                   (2.05*math.sin(theta), -6.1, 31.7+2.05*math.cos(theta)), rotation=rotation)
        m.box((.15, .2, 1.45), (0, -6.08, 32.25), "trim", rotation=rotation)
        m.box((1.05, .2, .15), (.45, -6.08, 31.7), "trim", rotation=rotation)
        m.part("revolve([(.40,0),(.31,.6),(.2,1.4),(.05,2)],segs=8)",
               "trim", (5.65, 5.65, 38.3), rotation=rotation)
    m.part("revolve([(2.95,38.2),(2.95,38.7),(2.45,39.1)],segs=16)", "trim")
    for i in range(8):
        a = i*math.tau/8
        m.part("cyl(.14,4.7,segs=8,z0=39)", "trim", (2.1*math.cos(a), 2.1*math.sin(a), 0))
    m.part("cone(2.9,2.1,.7,segs=16) | align_z0(43.6)", "trim")
    m.part("cone(2.1,.2,1.2,segs=16) | align_z0(44.3)", "railroof")
    m.part("cone(.21,.08,8.9,segs=12) | align_z0(45.5)", "ashlar")
    m.part("sphere(.48,segs=10)", "gold", (0, 0, 54.45))
    star = [(round(math.cos(i*math.pi/5)*(1.05 if i%2 == 0 else .44), 4),
             round(math.sin(i*math.pi/5)*(1.05 if i%2 == 0 else .44), 4)) for i in range(10)]
    for angle in (0, 90):
        m.part(f"extrude2d({star},-.09,.09) | rot(90,0,0)", "gold", (0, 0, 54.45), rotation=angle)


MALL = (147390863, "moremall", 39.732027, 43.606219)


def moremall(m, plan):
    """OSM outline and contemporary riverfront cladding; no photographic textures."""
    xy, height = plan
    points = [(round(x, 2), round(y, 2)) for x, y in xy]
    m.part(f"extrude2d({points},-10,{height-3.3:.2f})", "mallwhite")
    m.part(f"extrude2d({[(round(x*.997,2),round(y*.997,2)) for x,y in points]},"
           f"{height-3.3:.2f},{height-2.9:.2f})", "aluminium")
    edges = []
    for p, q in zip(points, points[1:]+points[:1]):
        dx, dy = q[0]-p[0], q[1]-p[1]
        length = math.hypot(dx, dy)
        if length < 10:
            continue
        angle = math.degrees(math.atan2(dy, dx))
        nx, ny = dy/length, -dx/length  # clockwise normal of the CCW outline
        edges.append((length, p, q, angle, nx, ny))
        def segment(shape, colour, t, z, offset=.16):
            x, y = p[0]+dx*t+nx*offset, p[1]+dy*t+ny*offset
            m.part(f"{shape} | rot(0,0,{angle:.3f})", colour, (round(x,3), round(y,3), z))
        for z in (2, 9.2, 21.5):
            segment(f"box({length:.2f},.35,.4)", "mallframe", .5, z)
        count = max(1, round(length/12))
        step = length/count
        for i in range(count):
            t = (i+.5)/count
            segment(f"box({step*.81:.2f},.20,7.5)", "mallglass" if i%3==0 else "snow", t, 16.4)
            segment(f"box(.33,.32,19)", "mallframe", i/count, 11.3)
            # Graphic triangles echo the red/blue/green facade without
            # embedding any third-party advertising or brand artwork.
            colour = ["mallred", "mallblue", "mallgreen", "mallaqua"][(i//3)%4]
            triangle = [(round(-step*.40,2),0),(round(step*.40,2),0),(0,4.2)]
            segment(f"extrude2d({triangle},-.06,.06) | rot(90,0,0)", colour, t, 4.7, .22)
    # Main river-facing edge is the longest surveyed side.
    length, p, q, angle, nx, ny = max(edges)
    dx, dy = q[0]-p[0], q[1]-p[1]
    cx, cy = p[0]+dx*.51+nx*.8, p[1]+dy*.51+ny*.8
    def atfront(shape, colour, x, z, out=0):
        a = math.radians(angle)
        tx, ty = math.cos(a), math.sin(a)
        m.part(f"{shape} | rot(0,0,{angle:.3f})", colour,
               (round(cx+tx*x+nx*out,3), round(cy+ty*x+ny*out,3), z))
    atfront("box(29,.8,17.5)", "raildark", 0, 12.6)
    atfront("box(23,.18,7)", "mallglass", 0, 6.3, .54)
    atfront("box(25,.2,.4)", "aluminium", 0, 10.0, .66)
    for x in (-9,-6,-3,0,3,6,9):
        atfront("box(.18,.22,6.6)", "aluminium", x, 6.3, .68)
    # The bright, multi-coloured M emblem uses original simple geometry,
    # rather than republishing a third-party image or advertising banner.
    for x, colour, sign in ((-4,"mallorange",1),(-1,"mallgreen",-1),(2,"mallaqua",1)):
        path=[(x,-.15,0),(x+1.6,-.15,2.5*sign),(x+3.2,-.15,0)]
        atfront(f"tube({path},r=.30)", colour, 0, 19.2, .95)
    # Simple geometric Cyrillic lettering, created here rather than copying
    # a logo or using Sculta's ASCII-only built-in font.
    glyphs = {
        "М": [((0,0),(0,2)),((0,2),(.8,.85)),((.8,.85),(1.6,2)),((1.6,2),(1.6,0))],
        "О": [((0,0),(0,2)),((0,2),(1.5,2)),((1.5,2),(1.5,0)),((1.5,0),(0,0))],
        "Р": [((0,0),(0,2)),((0,2),(1.4,2)),((1.4,2),(1.4,1)),((1.4,1),(0,1))],
        "Е": [((0,0),(0,2)),((0,2),(1.4,2)),((0,1),(1.1,1)),((0,0),(1.4,0))],
        "Л": [((0,0),(.38,2)),((.38,2),(1.5,2)),((1.5,2),(1.5,0))],
    }
    for i, char in enumerate("МОРЕМОЛЛ"):
        for (x1,z1),(x2,z2) in glyphs[char]:
            path=[(round(-8.1+i*2.15+x1,3),-.15,z1),
                  (round(-8.1+i*2.15+x2,3),-.15,z2)]
            atfront(f"tube({path},r=.13)", "mallaqua", 0, 13.2, 1)
    # Three long glass roof lights, held beneath the published overall height.
    for y in (-30,-6,18):
        a = math.radians(74.15)
        x0, y0 = -y*math.sin(a), y*math.cos(a)
        roof = "loft([(0,[(-130,-5),(130,-5),(130,5),(-130,5)]),(3.1,[(-126,-2),(126,-2),(126,2),(-126,2)])])"
        m.part(roof+" | rot(0,0,74.15)", "mallglass", (round(x0,3),round(y0,3),height-3.1))
        for j in range(18):
            x = -120+j*14
            m.part("box(.24,10.5,.18) | rot(0,0,74.15)", "aluminium",
                   (round(x0+x*math.cos(a),3),round(y0+x*math.sin(a),3),height-1.42))


# OSM building ways, centred at the corresponding city.bin anchors. Keep
# the surveyed rounded corners and the scalloped outline of the Iceberg.
ARENAS = {
    54521223: ("sirius", 39.952929, 43.408734),
    54521975: ("iceberg", 39.958359, 43.407438),
    207619048: ("shayba", 39.951923, 43.402390),
}


class Arenas(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.plans = {}

    def way(self, way):
        if way.id not in ARENAS and way.id != MALL[0]:
            return
        name, lng, lat = ARENAS[way.id] if way.id in ARENAS else MALL[1:]
        east = 111320 * math.cos(math.radians(43.7))
        # Sculta is Z up with +Y north; glTF export turns north into -Z.
        xy = [((n.lon-lng)*east, (n.lat-lat)*111132) for n in way.nodes][:-1]
        area = sum(x*b-y*a for (x, y), (a, b) in zip(xy, xy[1:]+xy[:1]))
        if area < 0:
            xy.reverse()
        height = float(way.tags["height"].split()[0])
        self.plans[name] = (xy, height)


def arena(m, name, plan):
    xy, height = plan

    def skin(colour, *sections):
        rings = [(round(z, 2), [(round(x*k, 2), round(y*k, 2)) for x, y in xy]) for z, k in sections]
        m.part(f"loft({rings},segs={len(xy)})", colour)

    # Recessed curtain wall below the cantilever; fascia and coping cover
    # the joins. Each stadium gets a different shoulder and roof section.
    bottom = {"sirius": 6, "iceberg": 7.8, "shayba": 5.3}[name]
    skin("glass", (-16, .91), (bottom+.12, .91))
    for z in (1, bottom/2, bottom-.3):
        skin("zinc", (z, .914), (z+.21, .914))
    skin("aluminium", (bottom-.24, .93), (bottom+.38, .979))
    if name == "sirius":
        skin("curtain", (bottom+.34, .976), (height-5, 1))
        skin("snow", (height-5.3, 1.002), (height-4, 1.004), (height-3, .926), (height, .48))
    elif name == "iceberg":
        skin("curtain", (bottom+.31, .978), (height-4, 1))
        skin("aluminium", (height-4.1, 1.003), (height-3.55, 1.003))
        skin("zinc", (height-3.6, .988), (height-3.47, .988))
    else:
        skin("curtain", (bottom+.34, .978), (height-3, 1), (height-2, .99))
        skin("snow", (height-2.2, .997), (height-1.6, .98), (height, .63))
    # Paired intake and exhaust housings, set back from the parapet.
    if name != "shayba":
        for i in range(0, len(xy), 4):
            x, y = xy[i]
            angle = 20 if name == "sirius" else 34
            k = .74 if name == "sirius" else .85
            z = height - (2.9 if name == "sirius" else 3.5)
            colour = "window" if name == "sirius" else "glass"
            w, h = (4, 2.2) if name == "sirius" else (7, 3.45)
            m.part(f"box({w},3,{h}) | rot(0,0,{angle})", colour, (k*x, k*y, z+h/2))
            m.part(f"box({w+.25},3.25,.1) | rot(0,0,{angle})", "aluminium", (k*x, k*y, z+h))


def bake(name, create):
    model = Model()
    create(model)
    src = BUILD / f"{name}.sculta"
    src.write_text("\n".join(model.lines)+"\n", encoding="utf-8")
    glb = src.with_suffix(".glb")
    result = subprocess.run(["node", CLI, "eval", "--strict", "--scene", "--out", glb,
                             "--render", src.with_suffix(".png"), "--view", "iso", "--size", "900", src],
                            capture_output=True, text=True, encoding="utf-8")
    if result.returncode:
        raise ValueError(f"{name}: {result.stderr[:1200]} {result.stdout[:350]}")
    raw = glb.read_bytes()
    end = 20 + struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:end])
    binary = memoryview(raw)[end+8:]

    def values(index, kind, cols):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        assert not view.get("byteStride")
        return np.frombuffer(binary, kind, a["count"]*cols,
                             view.get("byteOffset", 0)+a.get("byteOffset", 0)).reshape(-1, cols)

    # Each part has its own hard-normal vertices. Keep them split for correct
    # creases but merge all materials into a single draw per assembly.
    vertices, indices, colours = [], [], []
    start = 0
    for node in doc["nodes"]:
        assert set(node) <= {"mesh", "name", "translation", "scale", "rotation"}
        for prim in doc["meshes"][node["mesh"]]["primitives"]:
            scale = node.get("scale", [1]*3)
            pos = values(prim["attributes"]["POSITION"], "<f4", 3) * np.array(scale)
            if "rotation" in node:
                pos = Rotation.from_quat(node["rotation"]).apply(pos)
            pos += np.array(node.get("translation", [0]*3))
            kind = {5123: "<u2", 5125: "<u4"}[doc["accessors"][prim["indices"]]["componentType"]]
            ix = values(prim["indices"], kind, 1).astype(np.uint32)
            if np.prod(scale) < 0:
                ix = ix.reshape(-1, 3)[:, ::-1].reshape(-1, 1)
            assert ix.max() < len(pos) and len(ix) % 3 == 0 and np.abs(pos).max() < 327
            mat = doc["materials"][prim["material"]]
            rgb = mat["pbrMetallicRoughness"]["baseColorFactor"][:3]
            light = {"lamp": 255, "gold": 74, "glass": 38, "window": 69,
                     "tail": 112, "curtain": 128, "mallglass": 48,
                     "mallblue": 28, "mallaqua": 28}.get(mat["name"], 0)
            quantised = np.rint(pos*100).astype("<i2")
            # A narrow blade tip can collapse when snapped to centimetres.
            a, b, c = quantised.astype(np.int64)[ix.reshape(-1, 3)].transpose(1, 0, 2)
            keep = np.any(np.cross(b-a, c-a), axis=1)
            ix = ix.reshape(-1, 3)[keep].reshape(-1, 1)
            vertices.append(quantised)
            colours.append(np.tile([*np.rint(np.array(rgb)*255), light], (len(pos), 1)).astype("u1"))
            indices.append(ix+start)
            start += len(pos)
    assert 0 < start < 65536
    triangles = np.concatenate(indices).astype("<u2")
    print(name, len(model.lines), "parts,", start, "vertices,", len(triangles)//3, "triangles", flush=True)
    return (struct.pack("<12sII", name.encode(), start, len(triangles)) + np.concatenate(vertices).tobytes()
            + np.concatenate(colours).tobytes() + triangles.tobytes())


if __name__ == "__main__":
    assets = [terminal, akhun, launch, saloon, balcony, palm]
    venues = Arenas()
    venues.apply_file(str(ROOT / "infra/data/osm/sochi.osm.pbf"), locations=True)
    parts = [bake(f.__name__, f) for f in assets]
    for name, _, _ in ARENAS.values():
        parts.append(bake(name, lambda m: arena(m, name, venues.plans[name])))
    parts.append(bake("railway", railway))
    parts.append(bake("moremall", lambda m: moremall(m, venues.plans["moremall"])))
    packed = zlib.compress(b"SC01" + b"".join(parts), 9)
    LIBRARY.write_bytes(packed)
    print(len(packed), "bytes")
