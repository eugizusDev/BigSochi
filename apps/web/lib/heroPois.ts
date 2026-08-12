import { findFeaturedPois } from '@bigsochi/db';
import { getDb } from './db';

// The POI payload for the 3D hero.
//
// This is deliberately NOT the domain `Poi` type. A `Poi` carries description,
// photos, factualAttrs, relatedRouteIds and slugs - hundreds of bytes each that
// the hero never reads but which would all be serialised into the RSC flight
// payload and shipped to every visitor. At ~150 markers that is the difference
// between a ~6 KB and a ~120 KB payload on the site's most-visited page.
//
// So: five numeric/enum fields, nothing else. The name is kept only because it
// is what makes the scene meaningful rather than decorative - a marker the
// reader can recognise ("Ачишхо") is a place; an anonymous dot is a particle.

export type HeroPoi = {
  readonly lng: number;
  readonly lat: number;
  /** Metres above sea level. null when the catalogue has no measurement. */
  readonly elevationM: number | null;
  readonly category: string;
  /** 'anchor' places are landmarks; 'gem' places get the pulse treatment. */
  readonly tier: string;
  readonly name: string;
};

// 150, not the 200 cap: past ~150 markers the scene reads as noise rather than
// as a constellation of places, and the instanced draw is already trivial at
// this size. The query orders by tier (anchor, then gem) and elevation desc, so
// truncating keeps the most significant places.
const HERO_POI_LIMIT = 150;

// Fail-soft by contract: the hero is decoration layered over a page whose real
// job is prose and live catalogue counts. A dead DB must degrade to the CSS
// atmosphere, never to a 500 on the marketing front door.
export async function loadHeroPois(): Promise<HeroPoi[]> {
  try {
    const pois = await findFeaturedPois(getDb(), HERO_POI_LIMIT);
    return pois.map((poi) => {
      const [lng, lat] = poi.location.coordinates;
      return {
        lng,
        lat,
        elevationM: poi.elevationM,
        category: poi.category,
        tier: poi.tier,
        name: poi.name,
      };
    });
  } catch (err) {
    console.error('[hero3d] findFeaturedPois failed:', err);
    return [];
  }
}
