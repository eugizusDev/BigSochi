import { describe, it, expect } from 'vitest';
import { newPoiSchema } from './poi';
import { SOCHI_BOUNDS, isWithinBounds } from './geo';

const validNewPoi = {
  slug: 'orlinye-skaly',
  name: 'Orlinye skaly',
  category: 'viewpoint' as const,
  location: { type: 'Point' as const, coordinates: [39.874, 43.554] as [number, number] },
  elevationM: 380,
  description: null,
  factualAttrs: { heightM: 380 },
  // Required since migration 0005 added them to poiSchema. The fixture was not
  // updated at the time, so both assertions below had been failing on a schema
  // mismatch rather than on anything they actually test.
  photos: [],
  relatedRouteIds: [],
  tier: 'standard' as const,
  status: 'published' as const,
  source: 'seed',
};

describe('poi schema', () => {
  it('accepts a valid new POI', () => {
    expect(newPoiSchema.safeParse(validNewPoi).success).toBe(true);
  });

  it('accepts every marker tier and rejects unknown ones', () => {
    for (const tier of ['anchor', 'standard', 'gem'] as const) {
      expect(newPoiSchema.safeParse({ ...validNewPoi, tier }).success).toBe(true);
    }
    expect(newPoiSchema.safeParse({ ...validNewPoi, tier: 'featured' }).success).toBe(false);
  });

  it('rejects an out-of-range latitude', () => {
    const bad = {
      ...validNewPoi,
      location: { type: 'Point' as const, coordinates: [39.874, 200] as [number, number] },
    };
    expect(newPoiSchema.safeParse(bad).success).toBe(false);
  });
});

describe('geo bounds', () => {
  it('places the sample POI inside Greater Sochi', () => {
    expect(isWithinBounds({ lng: 39.874, lat: 43.554 }, SOCHI_BOUNDS)).toBe(true);
  });
});
