// The single source of heights for the map. Shaded relief, 3D terrain, contour
// lines and sections all read these tiles, so they can never disagree.
//
// The archive holds zooms 7-9 for the whole 400 km region and 10-12 for Greater
// Sochi. A tile missing at a fine zoom is upsampled from its nearest ancestor:
// a tilted camera then sees mountains to the horizon instead of a cliff where
// the detailed survey ends.
import type { LngLat } from '@bigsochi/domain';

export const TILE_SIZE = 256;
const MAX_CACHED = 80; // 256 KB each

/** Heights of a stored tile in metres, row by row from the north, or null. */
export type TileReader = (
  z: number,
  x: number,
  y: number,
  signal?: AbortSignal,
) => Promise<Float32Array | null>;

export type DemArchive = {
  readonly heights: (z: number, x: number, y: number) => Promise<Float32Array>;
  readonly sample: (points: readonly LngLat[], z: number) => Promise<number[]>;
};

export function createDemArchive(read: TileReader): DemArchive {
  const cache = new Map<string, Promise<Float32Array | null>>();

  function stored(z: number, x: number, y: number) {
    const key = `${z}/${x}/${y}`;
    const hit = cache.get(key);
    if (hit) {
      // Re-insert: Map keeps insertion order, so the first key is the oldest.
      cache.delete(key);
      cache.set(key, hit);
      return hit;
    }
    const pending = read(z, x, y).catch((error: unknown) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, pending);
    const oldest = cache.size > MAX_CACHED ? cache.keys().next().value : undefined;
    if (oldest !== undefined) cache.delete(oldest);
    return pending;
  }

  async function heights(z: number, x: number, y: number): Promise<Float32Array> {
    for (let up = 0; up <= z; up++) {
      const ancestor = await stored(z - up, x >> up, y >> up);
      if (ancestor) return up === 0 ? ancestor : upsample(ancestor, up, x, y);
    }
    return new Float32Array(TILE_SIZE * TILE_SIZE);
  }

  async function sample(points: readonly LngLat[], z: number): Promise<number[]> {
    const world = 2 ** z * TILE_SIZE;
    const pixels = points.map((p) => toPixel(p, world));
    // A sun ray asks for tens of thousands of points: no strings in this loop.
    const wanted = new Map<number, readonly [number, number]>();
    const keyOf = (x: number, y: number) => x * 2 ** 16 + y;
    for (const [px, py] of pixels) {
      for (const cx of [Math.floor(px), Math.floor(px) + 1]) {
        for (const cy of [Math.floor(py), Math.floor(py) + 1]) {
          const x = Math.floor(cx / TILE_SIZE);
          const y = Math.floor(cy / TILE_SIZE);
          if (!wanted.has(keyOf(x, y))) wanted.set(keyOf(x, y), [x, y]);
        }
      }
    }
    const tiles = new Map(
      await Promise.all(
        [...wanted].map(async ([key, [x, y]]) => [key, await heights(z, x, y)] as const),
      ),
    );
    let lastKey = -1;
    let lastTile: Float32Array | undefined;
    const at = (cx: number, cy: number) => {
      const x = Math.floor(cx / TILE_SIZE);
      const y = Math.floor(cy / TILE_SIZE);
      const key = keyOf(x, y);
      if (key !== lastKey) {
        lastKey = key;
        lastTile = tiles.get(key);
      }
      return lastTile?.[(cy - y * TILE_SIZE) * TILE_SIZE + (cx - x * TILE_SIZE)] ?? 0;
    };
    return pixels.map(([px, py]) => {
      const i = Math.floor(px);
      const j = Math.floor(py);
      const u = px - i;
      const v = py - j;
      const top = at(i, j) * (1 - u) + at(i + 1, j) * u;
      const bottom = at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u;
      return top * (1 - v) + bottom * v;
    });
  }

  return { heights, sample };
}

// Heights belong to pixel centres, hence the half-pixel shift.
function toPixel({ lng, lat }: LngLat, world: number): readonly [number, number] {
  const y = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
  return [((lng + 180) / 360) * world - 0.5, y * world - 0.5];
}

function upsample(source: Float32Array, up: number, x: number, y: number): Float32Array {
  const scale = 2 ** up;
  const left = ((x % scale) * TILE_SIZE) / scale;
  const top = ((y % scale) * TILE_SIZE) / scale;
  const out = new Float32Array(TILE_SIZE * TILE_SIZE);
  // Extrapolating half a pixel at the ancestor's rim keeps slopes continuous.
  const cell = (value: number) => Math.min(TILE_SIZE - 2, Math.max(0, Math.floor(value)));
  for (let j = 0; j < TILE_SIZE; j++) {
    const sy = top + (j + 0.5) / scale - 0.5;
    const row = cell(sy);
    const v = sy - row;
    for (let i = 0; i < TILE_SIZE; i++) {
      const sx = left + (i + 0.5) / scale - 0.5;
      const col = cell(sx);
      const u = sx - col;
      const k = row * TILE_SIZE + col;
      const a = source[k] ?? 0;
      const b = source[k + 1] ?? 0;
      const c = source[k + TILE_SIZE] ?? 0;
      const d = source[k + TILE_SIZE + 1] ?? 0;
      out[j * TILE_SIZE + i] = Math.max(
        0,
        (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v,
      );
    }
  }
  return out;
}
