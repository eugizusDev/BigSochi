// Pure route arithmetic shared by MapLibre and the standalone flight renderer.
// Longitude/latitude is the interchange format; local +Z points south.
type LngLat = { readonly lng: number; readonly lat: number };
type Vertex = [number, number];
type Grid = {
  west: number; east: number; north: number; south: number; cols: number; rows: number;
};

const km = 111.132;
const eastKm = 111.32 * Math.cos(43.7 * Math.PI / 180);
const bound = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const length = (a: Vertex, b: Vertex) => Math.hypot((b[0] - a[0]) * eastKm, (b[1] - a[1]) * km);

export function elevation(grid: Grid, heights: Int16Array, [lng, lat]: Vertex): number {
  const { west, east, north, south, cols, rows } = grid;
  const x = bound((lng - west) / (east - west), 0, 1) * (cols - 1);
  const y = bound((north - lat) / (north - south), 0, 1) * (rows - 1);
  const i = Math.min(cols - 2, Math.floor(x)), j = Math.min(rows - 2, Math.floor(y));
  const u = x - i, v = y - j, idx = j * cols + i;
  const get = (at: number) => Math.max(0, heights[at] ?? 0);
  const a = get(idx), b = get(idx + 1), c = get(idx + cols), d = get(idx + cols + 1);
  return u + v <= 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d);
}

// Cubic Hermite segments pass through the pins, including the ones in tight
// switchbacks. Limiting tangents by the shorter leg avoids long overshoots.
function tangent(before: Vertex, at: Vertex, after: Vertex): Vertex {
  const span = length(before, after);
  const left = length(before, at), right = length(at, after);
  const factor = Math.min(1, (Math.min(left, right) || Math.max(left, right)) / Math.max(span, 1e-8));
  return [(after[0] - before[0]) * factor, (after[1] - before[1]) * factor];
}

function plannerBounds([lng, lat]: Vertex): Vertex {
  return [bound(lng, 39, 40.4), bound(lat, 43.3, 44.1)];
}

export function airPath(points: readonly LngLat[], constrain = plannerBounds, measure = length) {
  const pins: Vertex[] = points.map(p => [+p.lng.toFixed(5), +p.lat.toFixed(5)]);
  const coordinates: Vertex[] = [];
  const stopIndices: number[] = [];
  const metres: number[] = [];
  let distanceM = 0;
  function push(p: Vertex) {
    const last = coordinates.at(-1);
    if (last) distanceM += measure(last, p) * 1000;
    coordinates.push(p);
    metres.push(distanceM);
  }
  for (const [i, a] of pins.entries()) {
    push(a);
    stopIndices.push(coordinates.length - 1);
    const b = pins[i + 1];
    if (!b) break;
    const m = tangent(pins[i - 1] ?? a, a, b);
    const n = tangent(a, b, pins[i + 2] ?? b);
    const count = bound(Math.ceil(length(a, b) * 12), 12, 1500);
    for (let j = 1; j < count; ++j) {
      const t = j / count, u = 1 - t;
      const value = (k: 0 | 1) => a[k] * (1 + 2 * t) * u * u + b[k] * (1 + 2 * u) * t * t
        + m[k] * t * u * u - n[k] * t * t * u;
      push(constrain([value(0), value(1)]));
    }
  }
  return { coordinates, stopIndices, distanceM, metres };
}

export function insideRegion({lat, lng}: LngLat) {
  return lng >= 39 && lng <= 40.4 && lat >= 43.3 && lat <= 44.1;
}

// The planner runs without the flight engine. Use its unboosted cruise speed
// for the same x1 estimate, including short hops and cross-mountain routes.
export function flightSeconds(distanceM: number, cruiseMs = 140) {
  return distanceM / cruiseMs;
}

async function loadHeights(path: string) {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error('DEM unavailable');
  return response.arrayBuffer();
}

export async function readTerrain(base: string, load = loadHeights) {
  const [meta, raw] = await Promise.all([
    fetch(`${base}terrain.json`, { cache: 'no-cache' }),
    load(`${base}terrain.i16`),
  ]);
  if (!meta.ok) throw new Error('DEM unavailable');
  const grid: Grid = await meta.json();
  const heights = new Int16Array(raw);
  if (heights.length !== grid.cols * grid.rows) throw new Error('Invalid DEM length');
  return { grid, heights };
}
