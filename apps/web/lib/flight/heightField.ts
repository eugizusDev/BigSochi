// CPU twin of the GPU height function: what the physics, camera and labels see
// must be exactly what the terrain shader draws. The rule (mirrored in TSL):
// bilinear over the four fine taps around a point, where each tap is the fine
// sample blended over the coarse one by its tile's fade-in weight, or the
// coarse value alone when the tap's tile is not resident. Per-tap fallback is
// what keeps a missing neighbour tile from opening a spike along a tile edge.

import { FINE, sceneSize } from './grid.js';

export type HeightField = {
  detailedAt(xKm: number, zKm: number): boolean;
  setFocus(xKm: number, zKm: number, radiusKm: number): void;
  setTile(tx: number, ty: number, metres: Float32Array): void;
  setWeight(tx: number, ty: number, weight: number): void;
  dropTile(tx: number, ty: number): void;
  edgeWeights(tx: number, ty: number): Float32Array;
  /** Unexaggerated ground height in km at a scene point; sea level is 0. */
  heightKm(xKm: number, zKm: number): number;
};

type Resident = { readonly metres: Float32Array; readonly weight: number };

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
export type Survey = {
  cols: number; rows: number; tile: number; stepX: number; stepY: number;
  x: number; z: number; dx: number; dz: number;
  blendSamples?: number;
};
const { widthKm, depthKm } = sceneSize();
export const LOCAL: Survey = {
  ...FINE, stepX: 2, stepY: 3, x: -widthKm / 2, z: -depthKm / 2,
  dx: widthKm / (FINE.cols - 1), dz: depthKm / (FINE.rows - 1),
};

export function createHeightField(coarseMetres: Int16Array | Float32Array, survey = LOCAL): HeightField {
  const { cols, rows, stepX, stepY, tile: side } = survey;
  const w = Math.ceil(cols / stepX), h = Math.ceil(rows / stepY);
  const tiles = new Map<number, Resident>();
  const borders = new Map<number, Float32Array>();
  let focusX = 0, focusZ = 0, radius = Infinity;
  const tilesX = Math.ceil(cols / side);
  const key = (tx: number, ty: number) => ty * tilesX + tx;
  const coarseSample = (i: number, j: number) => Math.max(0, coarseMetres[j * w + i] ?? 0);

  // Where the overview is much coarser than the survey, a single missing
  // neighbour could otherwise cause a cliff hundreds of metres high. Both
  // sides of each edge (and all four owners of a corner) use the lesser
  // weight. Upload this same 3x3 stencil to the GPU's slot texture.
  function edgeWeights(tx: number, ty: number): Float32Array {
    const id = key(tx, ty), existing = borders.get(id);
    if (existing) return existing;
    const weight = (dx: number, dy: number) => tx + dx < 0 || tx + dx >= tilesX
      ? 0 : tiles.get(key(tx + dx, ty + dy))?.weight ?? 0;
    const centre = weight(0, 0), values = new Float32Array(9);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      values[4 + i + 3 * j] = Math.min(centre, weight(i, 0), weight(0, j), weight(i, j));
    }
    borders.set(id, values);
    return values;
  }

  function weightAt(tx: number, ty: number, x: number, y: number, weight: number): number {
    const band = survey.blendSamples;
    if (!band || !weight) return weight;
    const a = x - tx * side, b = y - ty * side;
    if (Math.min(a, b, side - 1 - a, side - 1 - b) >= band) return weight;
    const coord = (v: number) => clamp(v / band, 0, 1) + clamp(1 - (side - 1 - v) / band, 0, 1);
    const u = coord(a), v = coord(b), i = Math.min(1, Math.floor(u)), j = Math.min(1, Math.floor(v));
    const grid = edgeWeights(tx, ty);
    const row = (k: number) => grid[k]! * (1 - (u - i)) + grid[k + 1]! * (u - i);
    return row(i + j * 3) * (1 - (v - j)) + row(i + j * 3 + 3) * (v - j);
  }

  function coarseAt(fx: number, fy: number): number {
    const cx = clamp(fx / stepX, 0, w - 1);
    const cy = clamp(fy / stepY, 0, h - 1);
    const i = Math.min(w - 2, Math.floor(cx)), j = Math.min(h - 2, Math.floor(cy));
    const u = cx - i, v = cy - j;
    const top = coarseSample(i, j) * (1 - u) + coarseSample(i + 1, j) * u;
    const bottom = coarseSample(i, j + 1) * (1 - u) + coarseSample(i + 1, j + 1) * u;
    return top * (1 - v) + bottom * v;
  }

  function tap(ix: number, iy: number, fx: number, fy: number): number {
    const x = clamp(ix, 0, cols - 1), y = clamp(iy, 0, rows - 1);
    const base = coarseAt(x, y);
    const tx = Math.floor(x / side), ty = Math.floor(y / side);
    const tile = tiles.get(key(tx, ty));
    if (!tile || tile.weight <= 0) return base;
    const fine = Math.max(0, tile.metres[(y % side) * side + (x % side)] ?? 0);
    return base + (fine - base) * weightAt(tx, ty, fx, fy, tile.weight);
  }

  return {
    edgeWeights,
    detailedAt(xKm, zKm) {
      const x = (xKm - survey.x) / survey.dx, y = (zKm - survey.z) / survey.dz;
      if (x < 0 || y < 0 || x >= cols || y >= rows) return false;
      if (Math.hypot(xKm - focusX, zKm - focusZ) > radius * .75) return false;
      const tx = Math.floor(x / side), ty = Math.floor(y / side);
      return weightAt(tx, ty, x, y, tiles.get(key(tx, ty))?.weight ?? 0) === 1;
    },
    setFocus(xKm, zKm, radiusKm) {
      focusX = xKm;
      focusZ = zKm;
      radius = radiusKm;
    },
    setTile(tx, ty, metres) {
      borders.clear();
      tiles.set(key(tx, ty), { metres, weight: tiles.get(key(tx, ty))?.weight ?? 0 });
    },
    setWeight(tx, ty, weight) {
      borders.clear();
      const tile = tiles.get(key(tx, ty));
      if (tile) tiles.set(key(tx, ty), { ...tile, weight: clamp(weight, 0, 1) });
    },
    dropTile(tx, ty) {
      borders.clear();
      tiles.delete(key(tx, ty));
    },
    heightKm(xKm, zKm) {
      const x = clamp((xKm - survey.x) / survey.dx, 0, cols - 1);
      const y = clamp((zKm - survey.z) / survey.dz, 0, rows - 1);
      // The outer quarter fades back to the overview *before* ring eviction.
      // Keep this smoothstep in sync with surveyNode in reliefPasses.js.
      const d = Math.hypot(xKm - focusX, zKm - focusZ) / radius;
      if (d >= 1) return coarseAt(x, y) / 1000;
      const i = Math.floor(x), j = Math.floor(y);
      const u = x - i, v = y - j;
      const tx = Math.floor(i / side), ty = Math.floor(j / side);
      const px = i % side, py = j % side, resident = tiles.get(key(tx, ty));
      let top: number, bottom: number;
      // The four samples overwhelmingly belong to one fully faded-in tile.
      // Their coarse terms cancel at weight 1, so do not bilinearly sample
      // the overview four times. Boundaries, incomplete fade and missing
      // neighbours still use the exact per-tap path mirrored by the shader.
      if (resident?.weight === 1 && px < side - 1 && py < side - 1 &&
          i + 1 < cols && j + 1 < rows && weightAt(tx, ty, x, y, 1) === 1) {
        const values = resident.metres, k = py * side + px;
        top = Math.max(0, values[k] ?? 0) * (1 - u) + Math.max(0, values[k + 1] ?? 0) * u;
        bottom = Math.max(0, values[k + side] ?? 0) * (1 - u) + Math.max(0, values[k + side + 1] ?? 0) * u;
      } else {
        top = tap(i, j, x, y) * (1 - u) + tap(i + 1, j, x, y) * u;
        bottom = tap(i, j + 1, x, y) * (1 - u) + tap(i + 1, j + 1, x, y) * u;
      }
      const height = top * (1 - v) + bottom * v;
      if (d <= .75) return height / 1000;
      const t = (d - .75) * 4;
      return (height + (coarseAt(x, y) - height) * t * t * (3 - 2 * t)) / 1000;
    },
  };
}
