import { describe, it, expect } from 'vitest';
import type { ComputedRoute } from '@bigsochi/domain';
import {
  deriveDifficulty,
  overviewColor,
  formatDistanceKm,
  formatDuration,
} from './routeDifficulty';

// Only the four fields deriveDifficulty reads are meaningful here; the rest of
// ComputedRoute is filled with valid-but-irrelevant values.
function route(distanceM: number, durationS: number, ascentM: number): ComputedRoute {
  return {
    mode: 'foot',
    geometry: { type: 'LineString', coordinates: [] },
    distanceM,
    durationS,
    ascentM,
    descentM: 0,
    profile: [],
  } as unknown as ComputedRoute;
}

describe('deriveDifficulty', () => {
  it('calls a short flat walk easy', () => {
    // 4.4 km, 63 min, 145 m -> 33 m/km ... just over the medium cut
    expect(deriveDifficulty(route(4400, 63 * 60, 100))).toBe('easy');
  });

  it('escalates to hard on ascent density alone, even when short', () => {
    // 2 km with 200 m of climb = 100 m/km: steep, but only 40 minutes.
    expect(deriveDifficulty(route(2000, 40 * 60, 200))).toBe('hard');
  });

  it('escalates to hard on duration alone, even when flat', () => {
    // A 4-hour flat coastal ride climbs almost nothing but is still a big day.
    expect(deriveDifficulty(route(60000, 240 * 60, 100))).toBe('hard');
  });

  it('uses medium for the band between the two cuts', () => {
    // 10 km, 100 min, 400 m -> 40 m/km: above the easy cut, below the hard one.
    expect(deriveDifficulty(route(10000, 100 * 60, 400))).toBe('medium');
  });

  it('does not divide by zero on a degenerate zero-length route', () => {
    expect(() => deriveDifficulty(route(0, 0, 0))).not.toThrow();
    expect(deriveDifficulty(route(0, 0, 0))).toBe('easy');
  });

  it('is stable exactly on the hard threshold', () => {
    // 10 km with 800 m = exactly 80 m/km, which the rule defines as hard.
    expect(deriveDifficulty(route(10000, 60 * 60, 800))).toBe('hard');
  });
});

describe('overviewColor', () => {
  it('gives adjacent routes different colours', () => {
    expect(overviewColor(0)).not.toBe(overviewColor(1));
    expect(overviewColor(1)).not.toBe(overviewColor(2));
  });

  it('wraps around the palette instead of returning undefined', () => {
    expect(overviewColor(0)).toBe(overviewColor(6));
    expect(typeof overviewColor(999)).toBe('string');
    expect(overviewColor(999)).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('formatting', () => {
  it('renders distance with a Russian decimal separator', () => {
    expect(formatDistanceKm(26711)).toBe('26,7');
    expect(formatDistanceKm(4400)).toBe('4,4');
  });

  // Pinned deliberately. toFixed rounds the stored double, and 0.95 is held as
  // 0.94999...; the result is "0.9", not the "1.0" that half-up rounding would
  // give. That is acceptable at 100 m granularity - this test exists so the
  // next reader does not "fix" it into a rounding helper nobody needs.
  it('rounds on the binary value, not the decimal half', () => {
    expect(formatDistanceKm(950)).toBe('0,9');
  });

  it('drops the hour part under an hour and the minute part on a round hour', () => {
    expect(formatDuration(45 * 60)).toBe('45 мин');
    expect(formatDuration(2 * 3600)).toBe('2 ч');
    expect(formatDuration(2 * 3600 + 27 * 60)).toBe('2 ч 27 мин');
  });
});
