import { describe, it, expect } from 'vitest';
import { haversineM } from '@bigsochi/domain';
import { requestRoute, splitGeometry } from './graphhopper';

const ghJson = {
  paths: [
    {
      distance: 1234.5,
      time: 900000,
      ascend: 210,
      descend: 90,
      points: {
        type: 'LineString',
        coordinates: [
          [39.9, 43.5, 10],
          [39.91, 43.51, 30],
          [39.92, 43.52, 50],
        ],
      },
    },
  ],
};

const mockFetch = (json: unknown, okFlag = true, status = 200): typeof fetch =>
  (async () =>
    ({
      ok: okFlag,
      status,
      json: async () => json,
      text: async () => '',
    }) as unknown as Response) as unknown as typeof fetch;

describe('haversineM', () => {
  it('computes a plausible distance for a ~1km step', () => {
    // ~0.01 deg latitude ~= 1.11 km
    const d = haversineM([39.9, 43.5], [39.9, 43.51]);
    expect(d).toBeGreaterThan(1050);
    expect(d).toBeLessThan(1180);
  });
});

describe('splitGeometry', () => {
  it('produces 2D geometry plus a monotonic progress profile', () => {
    const { geometry, profile } = splitGeometry([
      [39.9, 43.5, 10],
      [39.91, 43.51, 30],
      [39.92, 43.52, 50],
    ]);
    expect(geometry.coordinates).toHaveLength(3);
    expect(geometry.coordinates[0]).toHaveLength(2);
    expect(profile).toHaveLength(3);
    expect(profile[0]?.progress).toBe(0);
    expect(profile[2]?.progress).toBe(1);
    const progresses = profile.map((p) => p.progress);
    expect([...progresses].sort((a, b) => a - b)).toEqual(progresses);
    expect(profile[1]?.elevationM).toBe(30);
  });

  it('returns an empty profile when elevation is absent', () => {
    const { geometry, profile } = splitGeometry([
      [39.9, 43.5],
      [39.92, 43.52],
    ]);
    expect(geometry.coordinates).toHaveLength(2);
    expect(profile).toEqual([]);
  });
});

describe('requestRoute', () => {
  it('maps a two-point GraphHopper path to a ComputedRoute with profile and duration', async () => {
    const r = await requestRoute(
      'http://localhost:8989',
      {
        points: [
          { lng: 39.9, lat: 43.5 },
          { lng: 39.92, lat: 43.52 },
        ],
        mode: 'foot',
      },
      mockFetch(ghJson),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.distanceM).toBeCloseTo(1234.5);
      expect(r.value.ascentM).toBe(210);
      expect(r.value.durationS).toBe(900);
      expect(r.value.geometry.coordinates[0]).toHaveLength(2);
      expect(r.value.profile).toHaveLength(3);
      expect(r.value.profile[2]?.progress).toBe(1);
    }
  });

  it('returns an engine error on a non-ok response', async () => {
    const r = await requestRoute(
      'http://localhost:8989',
      {
        points: [
          { lng: 0, lat: 0 },
          { lng: 1, lat: 1 },
        ],
        mode: 'car',
      },
      mockFetch({}, false, 400),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe('engine');
    }
  });

  it('rejects fewer than two points without calling the engine', async () => {
    // fetchImpl must NOT be called; passing a rejecting fetch proves it.
    const neverFetch: typeof fetch = () => Promise.reject(new Error('should not call fetch'));
    const r = await requestRoute(
      'http://localhost:8989',
      { points: [{ lng: 39.9, lat: 43.5 }], mode: 'foot' },
      neverFetch,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe('invalid_response');
    }
  });

  it('accepts three waypoints and returns a ComputedRoute', async () => {
    // GraphHopper stitches all legs into one path - same response shape as two-point.
    const r = await requestRoute(
      'http://localhost:8989',
      {
        points: [
          { lng: 39.9, lat: 43.5 },
          { lng: 39.91, lat: 43.51 },
          { lng: 39.92, lat: 43.52 },
        ],
        mode: 'bike',
      },
      mockFetch(ghJson),
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.mode).toBe('bike');
      expect(r.value.profile).toHaveLength(3);
    }
  });
});
