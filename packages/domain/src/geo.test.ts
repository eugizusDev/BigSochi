import { describe, it, expect } from 'vitest';
import { haversineM, cumulativeDistances, pointAtProgress } from './geo';
import type { LineString } from './geo';

const line: LineString = {
  type: 'LineString',
  coordinates: [
    [39.9, 43.5],
    [39.9, 43.51],
    [39.9, 43.52],
  ],
};

describe('haversineM', () => {
  it('measures a ~1.1 km latitude step', () => {
    const d = haversineM([39.9, 43.5], [39.9, 43.51]);
    expect(d).toBeGreaterThan(1050);
    expect(d).toBeLessThan(1180);
  });

  it('is zero for identical points', () => {
    expect(haversineM([39.9, 43.5], [39.9, 43.5])).toBe(0);
  });
});

describe('cumulativeDistances', () => {
  it('starts at zero and increases monotonically', () => {
    const { distances, totalM } = cumulativeDistances(line);
    expect(distances[0]).toBe(0);
    expect(distances[1]).toBeGreaterThan(0);
    expect(distances[2]).toBeCloseTo(totalM, 6);
    expect(distances[2]).toBeGreaterThan(distances[1] as number);
  });
});

describe('pointAtProgress', () => {
  it('returns the endpoints at 0 and 1', () => {
    expect(pointAtProgress(line, 0)).toEqual([39.9, 43.5]);
    const end = pointAtProgress(line, 1);
    expect(end?.[1]).toBeCloseTo(43.52, 6);
  });

  it('interpolates inside a segment', () => {
    const mid = pointAtProgress(line, 0.5);
    expect(mid?.[1]).toBeCloseTo(43.51, 4);
  });

  it('interpolates a quarter of the way', () => {
    const q = pointAtProgress(line, 0.25);
    expect(q?.[1]).toBeGreaterThan(43.5);
    expect(q?.[1]).toBeLessThan(43.51);
  });

  it('clamps out-of-range progress', () => {
    expect(pointAtProgress(line, -5)).toEqual([39.9, 43.5]);
    expect(pointAtProgress(line, 5)?.[1]).toBeCloseTo(43.52, 6);
  });

  it('handles degenerate lines without throwing', () => {
    expect(pointAtProgress({ type: 'LineString', coordinates: [] }, 0.5)).toBeNull();
    const single: LineString = { type: 'LineString', coordinates: [[39.9, 43.5]] };
    expect(pointAtProgress(single, 0.5)).toEqual([39.9, 43.5]);
  });
});
