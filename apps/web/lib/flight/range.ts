import { airPath, insideRegion } from '../airway.js';
import { REGION, sceneSize } from './grid.js';
import { SOCHI } from './sun.js';

type Pin = { lng: number; lat: number };
type Point = { x: number; z: number };
type Pair = [number, number];

export const RANGE_KM = 400;
export const BLEND_KM = 2;
const { widthKm, depthKm } = sceneSize();
export const eastKm = widthKm / (REGION.east - REGION.west);
export const southKm = depthKm / (REGION.north - REGION.south);
const rad = Math.PI / 180;
const home: Pair = [SOCHI.lonDeg, SOCHI.latDeg];

export function project(lng: number, lat: number): Point {
  return { x: (lng - 39.7) * eastKm, z: (43.7 - lat) * southKm };
}

export function unproject({ x, z }: Point): Pin {
  return { lng: 39.7 + x / eastKm, lat: 43.7 - z / southKm };
}

function greatCircle([a, b]: Pair, [x, y]: Pair): number {
  const h = Math.sin((b - y) * rad / 2) ** 2
    + Math.cos(b * rad) * Math.cos(y * rad) * Math.sin((a - x) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function kmFromSochi({ lng, lat }: Pin): number {
  return greatCircle(home, [lng, lat]);
}

export function insideFlight(p: Pin): boolean {
  return Math.abs(p.lng) <= 180 && Math.abs(p.lat) <= 90 && kmFromSochi(p) <= RANGE_KM;
}

// Only intermediate spline samples can overshoot the disk. Intersect the ray
// in lon/lat with the geodesic boundary without moving the user's waypoints.
function constrain(p: Pair): Pair {
  if (greatCircle(home, p) <= RANGE_KM) return p;
  const at = (t: number): Pair => [home[0] + t * (p[0] - home[0]), home[1] + t * (p[1] - home[1])];
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (greatCircle(home, at(mid)) > RANGE_KM) hi = mid;
    else lo = mid;
  }
  return at(lo);
}

export function regionalPath(pins: readonly Pin[]) {
  if (pins.every(insideRegion)) return airPath(pins);
  return airPath(pins, constrain, greatCircle);
}

/** Match the smoothstep in the terrain node, including at the four corners. */
export function localWeight(x: number, z: number): number {
  const inset = Math.min(widthKm / 2 - Math.abs(x), depthKm / 2 - Math.abs(z));
  const t = Math.min(1, Math.max(0, inset / BLEND_KM));
  return t * t * (3 - 2 * t);
}
