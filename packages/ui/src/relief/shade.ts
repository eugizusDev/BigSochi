// Shadows that the relief casts on itself. Parallel rays run across a height
// grid away from the sun, each carrying the top of the shadow it is in: the
// highest ground passed so far, lowered by the slope of the light. One pass,
// so the cost is that of reading the grid once, however long the shadows are.
import type { Sun } from './sun';

/** Square cells, rows from the north. */
export type HeightGrid = {
  readonly width: number;
  readonly height: number;
  readonly cellM: number;
  readonly heights: Float32Array;
};

/** Top of the shadow at grid coordinates outside the grid itself. */
export type ShadowEntry = (x: number, y: number) => number;

const NOTHING = -1e5;
/** Depth at which a cell counts as fully shaded; hides the grain of the survey. */
const SOFT_M = 2;

const clampTo = (value: number, max: number) => (value < 0 ? 0 : value > max ? max : value);

/**
 * Height of the shadow over every cell, cast by the ground towards the sun but
 * not by the cell itself. `entry` brings in shadows from beyond the grid.
 */
export function shadowTops(grid: HeightGrid, sun: Sun, entry?: ShadowEntry): Float32Array {
  const { width, height, cellM, heights } = grid;
  // Away from the sun, in grid axes: x east, y south.
  const dx = -Math.sin(sun.azimuth);
  const dy = Math.cos(sun.azimuth);
  const alongX = Math.abs(dx) >= Math.abs(dy);
  const major = alongX ? dx : dy;
  const steps = alongX ? width : height;
  const lanes = alongX ? height : width;
  const majorStride = alongX ? 1 : width;
  const laneStride = alongX ? width : 1;
  const forward = major > 0;
  const drift = (alongX ? dy : dx) / Math.abs(major);
  const fall = (cellM / Math.abs(major)) * Math.tan(sun.elevation);

  // Ray k crosses lane k + drift * step. Enough rays to cover every step.
  const shift = drift * (steps - 1);
  const first = Math.floor(Math.min(0, -shift));
  const count = Math.ceil(Math.max(0, -shift)) + lanes + 1 - first;
  const carried = new Float32Array(count).fill(NOTHING);
  const outside = (step: number, lane: number) => {
    if (!entry) return NOTHING;
    const at = forward ? step : steps - 1 - step;
    return alongX ? entry(at, lane) : entry(lane, at);
  };
  if (entry) {
    for (let k = 0; k < count; k++) carried[k] = outside(-1, first + k - drift) - fall;
  }

  const tops = new Float32Array(width * height);
  for (let step = 0; step < steps; step++) {
    const base = (forward ? step : steps - 1 - step) * majorStride;
    const offset = drift * step;
    for (let lane = 0; lane < lanes; lane++) {
      const ray = lane - offset - first;
      const k = Math.floor(ray);
      const t = ray - k;
      tops[base + lane * laneStride] = carried[k]! * (1 - t) + carried[k + 1]! * t;
    }
    for (let k = 0; k < count; k++) {
      const lane = first + k + offset;
      const beyond = lane < 0 || lane > lanes - 1;
      if (beyond && entry) {
        carried[k] = outside(step, lane) - fall;
        continue;
      }
      const inside = clampTo(lane, lanes - 1);
      const low = Math.min(lanes - 2, Math.floor(inside));
      const t = inside - low;
      const at = base + low * laneStride;
      const ground = heights[at]! * (1 - t) + heights[at + laneStride]! * t;
      carried[k] = Math.max(carried[k]!, ground) - fall;
    }
  }
  return tops;
}

/** 0 in the sun, 255 in the shade. */
export function shadeMask(grid: HeightGrid, tops: Float32Array, sun: Sun): Uint8ClampedArray {
  const mask = new Uint8ClampedArray(tops.length);
  if (sun.elevation <= 0) return mask.fill(255);
  for (let i = 0; i < mask.length; i++) {
    mask[i] = ((tops[i]! - grid.heights[i]!) / SOFT_M) * 255;
  }
  return mask;
}
