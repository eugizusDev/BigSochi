import { describe, expect, it } from 'vitest';
import { flightLink } from './flightLink';

const track = {
  mode: 'foot' as const,
  geometry: { type: 'LineString' as const, coordinates: [[40, 43.6], [40.2, 43.6]] as [number, number][] },
  distanceM: 16_000,
  durationS: 3600,
  ascentM: 0,
  descentM: 0,
  heights: [] as [number, number][],
};
const trip = {
  points: [{ lng: 40, lat: 43.6 }, { lng: 40.2, lat: 43.6 }],
  mode: 'foot' as const,
  track,
};
const query = (href: string | null) => new URL(href ?? '', 'https://example.test').searchParams;

describe('flightLink', () => {
  it('opens the whole route before the preview has moved, and after it ends', () => {
    for (const progress of [0, 1]) {
      const params = query(flightLink(trip, progress));
      expect(params.get('wp')).toContain('43.6');
      expect(params.get('mode')).toBe('foot');
      expect(params.has('trip')).toBe(false);
    }
  });

  it('continues from the place the preview has reached, facing along the route', () => {
    const params = query(flightLink(trip, 0.5));
    const [lng, lat] = (params.get('at') ?? '').split(',').map(Number);
    expect(params.get('trip')).toBe('free');
    expect(lng).toBeCloseTo(40.1, 3);
    expect(lat).toBeCloseTo(43.6, 3);
    expect(params.get('heading')).toBe('90');
  });

  it('offers nothing for a route the game cannot show', () => {
    const far = { lng: 41.9, lat: 43.6 };
    expect(flightLink({ ...trip, points: [trip.points[0]!, far] }, 0)).toBeNull();
    expect(flightLink({ ...trip, points: Array(11).fill(trip.points[0]) }, 0)).toBeNull();
  });
});
