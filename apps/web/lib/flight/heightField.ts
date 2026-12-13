// CPU twin of the GPU height function: what the physics, camera and labels see
// must be exactly what the terrain shader draws. The rule (mirrored in GLSL):
// bilinear over the four fine taps around a point, where each tap is the fine
// sample blended over the coarse one by its tile's fade-in weight, or the
// coarse value alone when the tap's tile is not resident. Per-tap fallback is
// what keeps a missing neighbour tile from opening a spike along a tile edge.

import { COARSE, FINE, fineCoord } from './grid.js';

export type HeightField = {
  setTile(tx: number, ty: number, metres: Float32Array): void;
  setWeight(tx: number, ty: number, weight: number): void;
  dropTile(tx: number, ty: number): void;
  /** Unexaggerated ground height in km at a scene point; sea level is 0. */
  heightKm(xKm: number, zKm: number): number;
};

type Resident = { readonly metres: Float32Array; readonly weight: number };

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
// Coarse samples sit on every 2nd fine column and every 3rd fine row.
const COARSE_STEP_X = (FINE.cols - 1) / (COARSE.cols - 1);
const COARSE_STEP_Y = (FINE.rows - 1) / (COARSE.rows - 1);

export function createHeightField(coarseMetres: Int16Array | Float32Array): HeightField {
  const tiles = new Map<number, Resident>();
  const key = (tx: number, ty: number) => ty * FINE.tilesX + tx;
  const coarseSample = (i: number, j: number) => Math.max(0, coarseMetres[j * COARSE.cols + i] ?? 0);

  function coarseAt(fx: number, fy: number): number {
    const cx = clamp(fx / COARSE_STEP_X, 0, COARSE.cols - 1);
    const cy = clamp(fy / COARSE_STEP_Y, 0, COARSE.rows - 1);
    const i = Math.min(COARSE.cols - 2, Math.floor(cx)), j = Math.min(COARSE.rows - 2, Math.floor(cy));
    const u = cx - i, v = cy - j;
    const top = coarseSample(i, j) * (1 - u) + coarseSample(i + 1, j) * u;
    const bottom = coarseSample(i, j + 1) * (1 - u) + coarseSample(i + 1, j + 1) * u;
    return top * (1 - v) + bottom * v;
  }

  function tap(ix: number, iy: number): number {
    const x = clamp(ix, 0, FINE.cols - 1), y = clamp(iy, 0, FINE.rows - 1);
    const base = coarseAt(x, y);
    const tile = tiles.get(key(Math.floor(x / FINE.tile), Math.floor(y / FINE.tile)));
    if (!tile || tile.weight <= 0) return base;
    const fine = Math.max(0, tile.metres[(y % FINE.tile) * FINE.tile + (x % FINE.tile)] ?? 0);
    return base + (fine - base) * tile.weight;
  }

  return {
    setTile(tx, ty, metres) {
      tiles.set(key(tx, ty), { metres, weight: tiles.get(key(tx, ty))?.weight ?? 0 });
    },
    setWeight(tx, ty, weight) {
      const tile = tiles.get(key(tx, ty));
      if (tile) tiles.set(key(tx, ty), { ...tile, weight: clamp(weight, 0, 1) });
    },
    dropTile(tx, ty) {
      tiles.delete(key(tx, ty));
    },
    heightKm(xKm, zKm) {
      const { fx, fy } = fineCoord(xKm, zKm);
      const x = clamp(fx, 0, FINE.cols - 1), y = clamp(fy, 0, FINE.rows - 1);
      const i = Math.floor(x), j = Math.floor(y);
      const u = x - i, v = y - j;
      const top = tap(i, j) * (1 - u) + tap(i + 1, j) * u;
      const bottom = tap(i, j + 1) * (1 - u) + tap(i + 1, j + 1) * u;
      return (top * (1 - v) + bottom * v) / 1000;
    },
  };
}
