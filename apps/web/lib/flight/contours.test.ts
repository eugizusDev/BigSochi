import { describe, expect, it } from 'vitest';
import { traceContours } from './contours.js';

const tile = (...samples: number[]) => ({ heights: new Float32Array(samples) });

describe('terrain contours', () => {
  it('joins a diagonal across the last DEM column, without inventing a missing neighbour', () => {
    const west = tile(20, 40, 100, 120), east = tile(60, 80, 140, 160);
    const segments: number[][] = [];
    traceContours(west, 2, { east }, (...s) => segments.push(s));
    traceContours(east, 2, {}, (h, x, y, u, v) => segments.push([h, x + 2, y, u + 2, v]));
    expect(segments).toEqual([
      [100, 0, 1, 1, .75], [100, 1, .75, 2, .5], [100, 2, .5, 3, .25],
    ]);
  });

  it('keeps depressions separate across a high saddle and skips flat lake beds', () => {
    const segments: number[][] = [];
    traceContours(tile(130, 90, 90, 130), 2, {}, (...s) => segments.push(s));
    traceContours(tile(900, 900, 900, 900), 2, {}, (...s) => segments.push(s));
    expect(segments).toEqual([[100, .75, 0, 1, .25], [100, .25, 1, 0, .75]]);
  });
});
