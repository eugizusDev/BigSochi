import { describe, it, expect } from 'vitest';
import { rowToPoi } from './geo';

const baseRow = {
  id: '11111111-1111-1111-1111-111111111111',
  slug: 'agurskie-vodopady',
  name: 'Agurskie vodopady',
  category: 'waterfall',
  geom: JSON.stringify({ type: 'Point', coordinates: [39.897, 43.541] }),
  elevation_m: 30,
  description: null,
  factual_attrs: { heightM: 30 },
  status: 'published',
  source: 'seed',
  created_at: new Date('2026-08-01T00:00:00.000Z'),
};

describe('rowToPoi', () => {
  it('maps a DB row with GeoJSON-string geom into a validated Poi', () => {
    const poi = rowToPoi({ ...baseRow });
    expect(poi.slug).toBe('agurskie-vodopady');
    expect(poi.category).toBe('waterfall');
    expect(poi.location.coordinates[0]).toBeCloseTo(39.897);
  });

  it('rejects a row whose coordinates are out of range', () => {
    expect(() =>
      rowToPoi({
        ...baseRow,
        geom: JSON.stringify({ type: 'Point', coordinates: [999, 999] }),
      }),
    ).toThrow();
  });

  // Regression: under Next.js the row crosses a module realm, so `instanceof
  // Date` is false for a real Date. The old code fell back to String(date) and
  // produced a locale string that failed zod, silently emptying the POI list.
  it('accepts a cross-realm Date (getTime present, instanceof false)', () => {
    const real = new Date('2026-08-01T10:20:30.000Z');
    const crossRealm = {
      getTime: () => real.getTime(),
      toISOString: () => real.toISOString(),
    };
    expect(crossRealm instanceof Date).toBe(false);
    const poi = rowToPoi({ ...baseRow, created_at: crossRealm });
    expect(poi.createdAt).toBe('2026-08-01T10:20:30.000Z');
  });

  it('accepts a raw postgres timestamp string', () => {
    const poi = rowToPoi({ ...baseRow, created_at: '2026-08-01 10:20:30+00' });
    expect(poi.createdAt).toBe('2026-08-01T10:20:30.000Z');
  });

  it('throws a clear error on an unparseable timestamp', () => {
    expect(() => rowToPoi({ ...baseRow, created_at: 'not-a-date' })).toThrow(
      /Cannot convert database timestamp/,
    );
  });
});
