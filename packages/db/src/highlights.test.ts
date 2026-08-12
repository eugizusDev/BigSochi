import { describe, it, expect } from 'vitest';
import { isEmptyInputGuard } from './highlights';
import type { LineString } from '@bigsochi/domain';

const validLine: LineString = {
  type: 'LineString',
  coordinates: [
    [39.72, 43.57],
    [39.75, 43.58],
  ],
};

describe('isEmptyInputGuard', () => {
  it('returns false for valid inputs', () => {
    expect(isEmptyInputGuard(validLine, 500, 10)).toBe(false);
  });

  it('returns true when the line has fewer than 2 coordinates', () => {
    const degenerate: LineString = {
      type: 'LineString',
      // lineStringSchema requires min(2) but we cast here to test the guard
      // in isolation - the domain layer validates before we reach the DB.
      coordinates: [[39.72, 43.57]] as unknown as [number, number][],
    };
    expect(isEmptyInputGuard(degenerate, 500, 10)).toBe(true);
  });

  it('returns true when radiusM is zero', () => {
    expect(isEmptyInputGuard(validLine, 0, 10)).toBe(true);
  });

  it('returns true when radiusM is negative', () => {
    expect(isEmptyInputGuard(validLine, -1, 10)).toBe(true);
  });

  it('returns true when limit is zero', () => {
    expect(isEmptyInputGuard(validLine, 500, 0)).toBe(true);
  });

  it('returns true when limit is negative', () => {
    expect(isEmptyInputGuard(validLine, 500, -5)).toBe(true);
  });

  it('returns false for a multi-vertex line', () => {
    const long: LineString = {
      type: 'LineString',
      coordinates: [
        [39.72, 43.57],
        [39.73, 43.575],
        [39.74, 43.58],
      ],
    };
    expect(isEmptyInputGuard(long, 1000, 20)).toBe(false);
  });
});
