import type maplibregl from 'maplibre-gl';
import type { GeoJSONSource, ExpressionSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, Point } from 'geojson';
import type { Poi, PoiCategory } from '@bigsochi/domain';
import { poiTone } from './poiVisual';
import { CATEGORY_ICON_PATH, POI_CATEGORIES } from './categoryIcons';

// Marker tiers from docs/design/02 section 4.
//   standard -> symbol layer (category icon), clustered below zoom 10
//   anchor   -> symbol layer (category icon), never clustered, visible from zoom 9
//   gem      -> HTML markers with a pulse halo (handled in CityMap, max 12)
//
// Each place carries its CATEGORY glyph - the same icons as the landing
// "explore by category" tiles - rasterized once to a MapLibre image and drawn by
// a symbol layer. Clusters stay circles: a cluster is a count, not a category.

export const POI_SOURCE_STANDARD = 'poi-standard-src';
export const POI_SOURCE_ANCHOR = 'poi-anchor-src';

export const POI_LAYER_CLUSTER = 'poi-cluster';
export const POI_LAYER_STANDARD = 'poi-standard';
export const POI_LAYER_ANCHOR = 'poi-anchor';

const TONE_HEX = {
  water: '#0284c7',
  nature: '#0d9488',
  built: '#334155',
} as const;

const CLUSTER_HEX = '#475569';

type PoiFeature = Feature<Point, { id: string; name: string; tone: string; category: string }>;

const toFeatures = (pois: readonly Poi[]): FeatureCollection<Point> => ({
  type: 'FeatureCollection',
  features: pois.map((poi): PoiFeature => ({
    type: 'Feature',
    id: poi.id,
    properties: {
      id: poi.id,
      name: poi.name,
      tone: poiTone(poi.category),
      category: poi.category,
    },
    geometry: poi.location,
  })),
});

// --- Category marker icons --------------------------------------------------
//
// MapLibre draws symbol icons from named images on the style. We ship no static
// sprite yet (Phase-1 asset work), so each category glyph is rasterized in the
// browser to a small rounded-square pin (tone-coloured fill, white keyline, white
// stroke glyph) and registered with map.addImage. Images live on the style, so a
// basemap switch (setStyle) wipes them; ensurePoiIcons is idempotent (guards on
// hasImage) and re-runs whenever the layers are rebuilt.

const ICON_LOGICAL_PX = 42;
const ICON_PIXEL_RATIO = 2;

export const poiIconName = (category: string): string => `poi-icon-${category}`;

// Rounded rectangle via arcTo only - ctx.roundRect is newer than our TS DOM lib
// and is not worth a type shim for one call.
function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderCategoryIcon(category: PoiCategory): ImageData | null {
  const size = ICON_LOGICAL_PX * ICON_PIXEL_RATIO;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  const inset = ICON_PIXEL_RATIO * 2;
  const box = size - inset * 2;
  const radius = box * 0.3;

  // Tone-coloured pin with a white keyline so it reads on any basemap.
  roundRectPath(ctx, inset, inset, box, box, radius);
  ctx.fillStyle = TONE_HEX[poiTone(category)];
  ctx.fill();
  ctx.lineWidth = ICON_PIXEL_RATIO * 1.5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Glyph: the 24-unit path, centred at ~56% of the pin, stroked white.
  const glyph = new Path2D(CATEGORY_ICON_PATH[category]);
  const glyphScale = (size * 0.56) / 24;
  ctx.save();
  ctx.translate((size - 24 * glyphScale) / 2, (size - 24 * glyphScale) / 2);
  ctx.scale(glyphScale, glyphScale);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(glyph);
  ctx.restore();

  return ctx.getImageData(0, 0, size, size);
}

export function ensurePoiIcons(map: maplibregl.Map): void {
  for (const category of POI_CATEGORIES) {
    const name = poiIconName(category);
    if (map.hasImage(name)) {
      continue;
    }
    const image = renderCategoryIcon(category);
    if (image) {
      map.addImage(name, image, { pixelRatio: ICON_PIXEL_RATIO });
    }
  }
}

// Resolve the per-feature glyph by category, falling back to the generic "other"
// pin so a stray category can never render a blank marker.
const ICON_IMAGE: ExpressionSpecification = [
  'coalesce',
  ['image', ['concat', 'poi-icon-', ['get', 'category']]],
  ['image', poiIconName('other')],
] as ExpressionSpecification;

// Size carries hover emphasis: the highlighted place grows a step.
//
// CRITICAL: for size properties (icon-size / text-size) the zoom `interpolate`
// MUST be the OUTERMOST function. MapLibre rejects a data `case` that wraps a
// zoom `interpolate` (a zoom expression nested inside a data expression) - and
// it does so SILENTLY: addLayer neither throws to the caller nor logs, the
// symbol layer is simply dropped and no icons ever render. So the zoom curve is
// the outer function and the hover bump lives inside each stop. (Verified live:
// the case-wrapping-interpolate form is dropped; this zoom-outer form is added.)
const hoverStop = (
  highlightId: string | null,
  base: number,
  hot: number,
): ExpressionSpecification =>
  ['case', ['==', ['get', 'id'], highlightId ?? '__none__'], hot, base] as ExpressionSpecification;

const standardIconSize = (highlightId: string | null): ExpressionSpecification =>
  [
    'interpolate',
    ['linear'],
    ['zoom'],
    8,
    hoverStop(highlightId, 0.42, 0.66),
    12,
    hoverStop(highlightId, 0.58, 0.86),
    16,
    hoverStop(highlightId, 0.72, 1.0),
  ] as ExpressionSpecification;

const anchorIconSize = (highlightId: string | null): ExpressionSpecification =>
  [
    'interpolate',
    ['linear'],
    ['zoom'],
    9,
    hoverStop(highlightId, 0.6, 0.84),
    14,
    hoverStop(highlightId, 0.8, 1.05),
    18,
    hoverStop(highlightId, 0.95, 1.2),
  ] as ExpressionSpecification;

export function ensurePoiLayers(map: maplibregl.Map, pois: readonly Poi[]): void {
  ensurePoiIcons(map);

  const standard = pois.filter((p) => p.tier === 'standard');
  const anchors = pois.filter((p) => p.tier === 'anchor');

  const standardData = toFeatures(standard);
  const anchorData = toFeatures(anchors);

  const existingStandard = map.getSource(POI_SOURCE_STANDARD) as GeoJSONSource | undefined;
  if (existingStandard) {
    existingStandard.setData(standardData);
  } else {
    map.addSource(POI_SOURCE_STANDARD, {
      type: 'geojson',
      data: standardData,
      cluster: true,
      clusterMaxZoom: 13,
      clusterRadius: 48,
    });
  }

  const existingAnchor = map.getSource(POI_SOURCE_ANCHOR) as GeoJSONSource | undefined;
  if (existingAnchor) {
    existingAnchor.setData(anchorData);
  } else {
    map.addSource(POI_SOURCE_ANCHOR, { type: 'geojson', data: anchorData });
  }

  if (!map.getLayer(POI_LAYER_CLUSTER)) {
    map.addLayer({
      id: POI_LAYER_CLUSTER,
      minzoom: 8.5,
      type: 'circle',
      source: POI_SOURCE_STANDARD,
      filter: ['has', 'point_count'],
      paint: {
        'circle-radius': ['step', ['get', 'point_count'], 11, 10, 14, 100, 17],
        'circle-color': CLUSTER_HEX,
        'circle-opacity': 0.85,
        'circle-stroke-width': 1.5,
        'circle-stroke-color': '#ffffff',
      },
    });
  }

  if (map.getStyle().glyphs && !map.getLayer('poi-cluster-count')) {
    map.addLayer({
      id: 'poi-cluster-count', type: 'symbol', source: POI_SOURCE_STANDARD,
      minzoom: 8.5,
      filter: ['has', 'point_count'],
      layout: { 'text-field': ['to-string', ['get', 'point_count_abbreviated']],
        'text-font': ['Klokantech Noto Sans Bold'], 'text-size': 11,
        'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': '#ffffff' },
    });
  }
  if (!map.getLayer(POI_LAYER_STANDARD)) {
    map.addLayer({
      id: POI_LAYER_STANDARD,
      minzoom: 8.5,
      type: 'symbol',
      source: POI_SOURCE_STANDARD,
      filter: ['!', ['has', 'point_count']],
      layout: {
        'icon-image': ICON_IMAGE,
        'icon-size': standardIconSize(null),
        // Show every place's icon rather than decluttering: the category glyph
        // IS the content here. Clustering below z10 keeps density in check.
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
  }

  if (!map.getLayer(POI_LAYER_ANCHOR)) {
    map.addLayer({
      id: POI_LAYER_ANCHOR,
      type: 'symbol',
      // Anchors are hubs: they never cluster and stay legible from zoom 9.
      minzoom: 9,
      source: POI_SOURCE_ANCHOR,
      layout: {
        'icon-image': ICON_IMAGE,
        'icon-size': anchorIconSize(null),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
  }
}

// Card hover <-> map highlight. icon-size is a layout property, so this re-lays
// out the symbol layer; hover is not high-frequency (it follows a list pointer),
// so the cost is acceptable and no extra highlight layer is needed.
export function setPoiHighlight(map: maplibregl.Map, highlightId: string | null): void {
  if (map.getLayer(POI_LAYER_STANDARD)) {
    map.setLayoutProperty(POI_LAYER_STANDARD, 'icon-size', standardIconSize(highlightId));
  }
  if (map.getLayer(POI_LAYER_ANCHOR)) {
    map.setLayoutProperty(POI_LAYER_ANCHOR, 'icon-size', anchorIconSize(highlightId));
  }
}

export const POI_INTERACTIVE_LAYERS = [POI_LAYER_STANDARD, POI_LAYER_ANCHOR] as const;
