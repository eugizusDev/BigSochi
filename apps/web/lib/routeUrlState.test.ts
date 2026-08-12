import { describe, it, expect } from 'vitest';
import { encodeRouteState, decodeRouteState } from './routeUrlState';

const A = { lng: 39.8788, lat: 43.65203 };
const B = { lng: 39.9852, lat: 43.6003 };

describe('encodeRouteState', () => {
  it('encodes stops as lat,lng joined by underscore', () => {
    const encoded = encodeRouteState({ points: [A, B], mode: 'foot' });
    expect(encoded).toContain('wp=43.65203%2C39.87880_43.60030%2C39.98520');
    expect(encoded).toContain('mode=foot');
  });

  it('omits the stop parameter when there are no points', () => {
    const encoded = encodeRouteState({ points: [], mode: 'bike' });
    expect(encoded).not.toContain('wp=');
    expect(encoded).toContain('mode=bike');
  });

  it('drops non-finite points instead of emitting NaN', () => {
    const encoded = encodeRouteState({
      points: [A, { lng: Number.NaN, lat: 1 }],
      mode: 'car',
    });
    expect(encoded).not.toContain('NaN');
  });
});

describe('decodeRouteState', () => {
  it('round-trips an encoded plan', () => {
    const state = decodeRouteState(`?${encodeRouteState({ points: [A, B], mode: 'bike' })}`);
    expect(state?.mode).toBe('bike');
    expect(state?.points).toHaveLength(2);
    expect(state?.points[0]?.lat).toBeCloseTo(A.lat, 5);
    expect(state?.points[0]?.lng).toBeCloseTo(A.lng, 5);
  });

  it('returns null when no stops are present', () => {
    expect(decodeRouteState('?mode=foot')).toBeNull();
    expect(decodeRouteState('')).toBeNull();
  });

  it('falls back to foot for an unknown mode', () => {
    expect(decodeRouteState('?wp=43.6,39.8&mode=teleport')?.mode).toBe('foot');
  });

  it('rejects the whole plan when any stop is malformed', () => {
    expect(decodeRouteState('?wp=43.6,39.8_broken')).toBeNull();
    expect(decodeRouteState('?wp=43.6,39.8,12')).toBeNull();
    expect(decodeRouteState('?wp=999,39.8')).toBeNull();
  });

  it('rejects more stops than the routing cap allows', () => {
    const many = Array.from({ length: 11 }, () => '43.6,39.8').join('_');
    expect(decodeRouteState(`?wp=${many}`)).toBeNull();
  });

  it('accepts a single stop - a half-built plan is still shareable', () => {
    expect(decodeRouteState('?wp=43.6,39.8')?.points).toHaveLength(1);
  });
});
