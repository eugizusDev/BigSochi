import type { PoiCategory } from '@bigsochi/domain';

// Single source of truth for the per-category glyph. These are abstract,
// purely geometric stroke paths on a 0 0 24 24 viewBox (fill none, round caps).
// Consumed in two places that must never drift apart:
//   - CategoryGrid (the landing "explore by category" tiles)
//   - the map markers (rasterized to a MapLibre image in poiLayers)
// Keeping the data here, not in either consumer, is what stops the tile icon and
// the marker icon from diverging.
export const CATEGORY_ICON_PATH: Record<PoiCategory, string> = {
  waterfall:
    'M12 3 C12 3 8 8 8 13 C8 18 10 20 12 22 C14 20 16 18 16 13 C16 8 12 3 12 3Z M9 14 C9 14 6 16 5 19 M15 14 C15 14 18 16 19 19',
  viewpoint: 'M12 5 L22 19 H2 Z M12 5 V3 M7 19 V22 M17 19 V22 M2 19 H22',
  trail: 'M3 20 Q8 14 12 16 Q16 18 21 12 M5 17 L3 20 M19 9 L21 12',
  beach: 'M2 17 Q12 10 22 17 M12 10 V6 M8 5 Q12 2 16 5 M4 20 H20',
  park: 'M12 3 L12 21 M6 10 Q12 5 18 10 M5 15 Q12 10 19 15',
  museum: 'M3 9 L12 3 L21 9 V10 H3 V9Z M5 10 V19 M9 10 V19 M15 10 V19 M19 10 V19 M3 19 H21',
  restaurant: 'M8 3 V11 C8 13.2 9.8 15 12 15 C14.2 15 16 13.2 16 11 V3 M12 15 V21 M8 21 H16 M6 3 V7',
  cave: 'M3 21 Q6 10 12 8 Q18 10 21 21 H3Z M9 21 Q10 16 12 15 Q14 16 15 21',
  glamping: 'M12 3 L22 18 H2 L12 3Z M8 18 V21 M16 18 V21 M7 12 H17',
  resort:
    'M4 21 V12 Q4 5 12 5 Q20 5 20 12 V21 M1 21 H23 M10 21 V16 Q10 14 12 14 Q14 14 14 16 V21',
  other: 'M12 12 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0-16 0 M12 8 V12 L15 14',
};

// Every category slug, stable order. Used to pre-register all marker images so a
// basemap switch (which wipes the style's image set) can re-add them in one pass.
export const POI_CATEGORIES = Object.keys(CATEGORY_ICON_PATH) as PoiCategory[];
