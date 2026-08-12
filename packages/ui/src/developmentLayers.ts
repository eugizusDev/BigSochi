import type maplibregl from 'maplibre-gl';
import type { GeoJSONSource, ExpressionSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, Point } from 'geojson';
import type { DevelopmentWithDeveloper, PropertyClass, PropertyType } from '@bigsochi/domain';

// The "застройщики" overlay: new-build projects, drawn as an INDEPENDENT layer
// pair alongside the POI layers rather than as another POI category.
//
// Visual separation is the whole point of a second layer, so nothing here
// borrows the POI vocabulary:
//   POI          -> rounded-square pin, cool tone by category (water/nature/built)
//   development  -> circular pin with a tail, warm ramp by price class
// A user glancing at the map must be able to tell "place to visit" from
// "building under construction" without reading a legend.

export const DEVELOPMENT_SOURCE = 'development-src';
export const DEVELOPMENT_LAYER_CLUSTER = 'development-cluster';
export const DEVELOPMENT_LAYER_POINT = 'development-point';

// Warm value ramp, cheapest to dearest. Deliberately disjoint from the POI
// palette (teal / sky / slate) so the two layers never read as one set.
const CLASS_HEX: Readonly<Record<PropertyClass, string>> = {
  comfort: '#7c3aed',
  business: '#a21caf',
  premium: '#be123c',
  elite: '#c2410c',
  luxury: '#a16207',
};

const CLUSTER_HEX = '#831843';

export const developmentClassColor = (klass: PropertyClass): string => CLASS_HEX[klass];

// Property-type glyphs on the same 24-unit stroke grid the category icons use,
// so the two icon families stay visually consistent even though their pin
// shapes differ.
const TYPE_GLYPH: Readonly<Record<PropertyType, string>> = {
  apartment:
    'M5 21 V4 H19 V21 M3 21 H21 M8 7 H11 M13 7 H16 M8 11 H11 M13 11 H16 M8 15 H11 M13 15 H16',
  apart_hotel: 'M5 21 V7 H19 V21 M3 21 H21 M5 7 Q12 3 19 7 M9 12 H11 M13 12 H15 M10 21 V16 H14 V21',
  hotel:
    'M4 21 V9 H20 V21 M2 21 H22 M12 2.5 L13 5 L15.6 5.4 L13.8 7.2 L14.2 9 L12 7.8 L9.8 9 L10.2 7.2 L8.4 5.4 L11 5 Z M8 13 H10 M14 13 H16 M11 21 V17 H13 V21',
  townhouse:
    'M2 21 V12 L6.5 8 L11 12 V21 M11 21 V12 L15.5 8 L20 12 V21 M1 21 H22 M4 21 V16.5 H7.5 V21 M13 21 V16.5 H16.5 V21',
};

const PROPERTY_TYPES: readonly PropertyType[] = ['apartment', 'apart_hotel', 'hotel', 'townhouse'];
const PROPERTY_CLASSES: readonly PropertyClass[] = [
  'comfort',
  'business',
  'premium',
  'elite',
  'luxury',
];

const ICON_LOGICAL_PX = 46;
const ICON_PIXEL_RATIO = 2;

export const developmentIconName = (klass: string, type: string): string =>
  `dev-icon-${klass}-${type}`;

type DevelopmentFeature = Feature<
  Point,
  {
    id: string;
    name: string;
    propertyClass: string;
    propertyType: string;
    developerName: string;
    // Street-level pins are a weaker claim than building hits and are drawn
    // with a dashed keyline, so the flag has to reach the style.
    approximate: boolean;
  }
>;

const toFeatures = (items: readonly DevelopmentWithDeveloper[]): FeatureCollection<Point> => ({
  type: 'FeatureCollection',
  features: items.map((d): DevelopmentFeature => ({
    type: 'Feature',
    id: d.id,
    properties: {
      id: d.id,
      name: d.name,
      propertyClass: d.propertyClass,
      propertyType: d.propertyType,
      developerName: d.developerName,
      approximate: d.geoPrecision !== 'exact',
    },
    geometry: d.location,
  })),
});

// --- Icon rasterization -----------------------------------------------------
//
// Same approach as the POI icons: no static sprite ships yet, so each
// class x type combination is drawn to a canvas once and registered with
// map.addImage. Images live on the STYLE, so a basemap switch wipes them -
// ensureDevelopmentIcons guards on hasImage and is safe to re-run.
//
// 5 classes x 4 types = 20 images, each 92x92 px. That is ~0,7 MB of texture,
// paid once per style, which is well inside budget for an overlay the user
// toggles on deliberately.

// Circular head with a pointed tail - a classic map pin. Chosen because its
// silhouette differs from the POI rounded square at every zoom, including the
// sizes where the glyph inside is no longer legible.
function pinPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  tail: number,
): void {
  // Where the tail meets the circle. Derived from the tangent so the join is
  // smooth rather than a visible notch.
  const theta = Math.asin(Math.min(1, r / (r + tail)));
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI / 2 - theta, Math.PI / 2 + theta, true);
  ctx.lineTo(cx, cy + r + tail);
  ctx.closePath();
}

function renderDevelopmentIcon(klass: PropertyClass, type: PropertyType): ImageData | null {
  const size = ICON_LOGICAL_PX * ICON_PIXEL_RATIO;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  const cx = size / 2;
  const r = size * 0.31;
  const tail = size * 0.17;
  // Push the head up so the pin's TIP sits near the bottom of the image, which
  // is what icon-anchor: 'bottom' will pin to the coordinate.
  const cy = size * 0.36;

  pinPath(ctx, cx, cy, r, tail);
  ctx.fillStyle = CLASS_HEX[klass];
  ctx.fill();
  ctx.lineWidth = ICON_PIXEL_RATIO * 1.6;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  const glyph = new Path2D(TYPE_GLYPH[type]);
  const glyphScale = (r * 1.22) / 24;
  ctx.save();
  ctx.translate(cx - 12 * glyphScale, cy - 12 * glyphScale);
  ctx.scale(glyphScale, glyphScale);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke(glyph);
  ctx.restore();

  return ctx.getImageData(0, 0, size, size);
}

export function ensureDevelopmentIcons(map: maplibregl.Map): void {
  for (const klass of PROPERTY_CLASSES) {
    for (const type of PROPERTY_TYPES) {
      const name = developmentIconName(klass, type);
      if (map.hasImage(name)) {
        continue;
      }
      const image = renderDevelopmentIcon(klass, type);
      if (image) {
        map.addImage(name, image, { pixelRatio: ICON_PIXEL_RATIO });
      }
    }
  }
}

// Resolve the per-feature icon from its class and type, falling back to the
// business/apartment pin so an unexpected value can never render blank.
const ICON_IMAGE: ExpressionSpecification = [
  'coalesce',
  ['image', ['concat', 'dev-icon-', ['get', 'propertyClass'], '-', ['get', 'propertyType']]],
  ['image', developmentIconName('business', 'apartment')],
] as ExpressionSpecification;

// CRITICAL - the zoom `interpolate` MUST be the OUTERMOST function of any
// icon-size expression. MapLibre SILENTLY drops a symbol layer whose size
// nests a zoom expression inside a data `case`: addLayer neither throws nor
// logs, and no icons ever render. The hover bump therefore lives INSIDE each
// zoom stop, exactly as poiLayers.ts does it. Do not "simplify" this into a
// case that wraps the interpolate.
const hoverStop = (
  highlightId: string | null,
  base: number,
  hot: number,
): ExpressionSpecification =>
  ['case', ['==', ['get', 'id'], highlightId ?? '__none__'], hot, base] as ExpressionSpecification;

const developmentIconSize = (highlightId: string | null): ExpressionSpecification =>
  [
    'interpolate',
    ['linear'],
    ['zoom'],
    9,
    hoverStop(highlightId, 0.42, 0.62),
    13,
    hoverStop(highlightId, 0.6, 0.84),
    17,
    hoverStop(highlightId, 0.78, 1.02),
  ] as ExpressionSpecification;

export function ensureDevelopmentLayers(
  map: maplibregl.Map,
  items: readonly DevelopmentWithDeveloper[],
): void {
  ensureDevelopmentIcons(map);

  const data = toFeatures(items);
  const existing = map.getSource(DEVELOPMENT_SOURCE) as GeoJSONSource | undefined;
  if (existing) {
    existing.setData(data);
  } else {
    map.addSource(DEVELOPMENT_SOURCE, {
      type: 'geojson',
      data,
      cluster: true,
      // Tighter than the POI cluster (z10). Developments concentrate on a few
      // streets - Курортный проспект alone carries several - so they must
      // separate at a zoom where the user is still looking at the whole city.
      clusterMaxZoom: 12,
      clusterRadius: 38,
    });
  }

  if (!map.getLayer(DEVELOPMENT_LAYER_CLUSTER)) {
    map.addLayer({
      id: DEVELOPMENT_LAYER_CLUSTER,
      type: 'circle',
      source: DEVELOPMENT_SOURCE,
      filter: ['has', 'point_count'],
      paint: {
        'circle-radius': ['step', ['get', 'point_count'], 14, 4, 18, 8, 23],
        'circle-color': CLUSTER_HEX,
        'circle-opacity': 0.92,
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff',
      },
    });
  }

  if (!map.getLayer(DEVELOPMENT_LAYER_POINT)) {
    map.addLayer({
      id: DEVELOPMENT_LAYER_POINT,
      type: 'symbol',
      source: DEVELOPMENT_SOURCE,
      filter: ['!', ['has', 'point_count']],
      layout: {
        'icon-image': ICON_IMAGE,
        'icon-size': developmentIconSize(null),
        // The pin's tip marks the coordinate, not its centre.
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: {
        // Street-level geocodes are drawn slightly translucent. It is a quiet
        // signal, but it means the map never presents an approximate pin with
        // the same confidence as a building-level one.
        'icon-opacity': ['case', ['get', 'approximate'], 0.72, 1],
      },
    });
  }
}

// Card hover <-> map highlight, mirroring setPoiHighlight.
export function setDevelopmentHighlight(map: maplibregl.Map, highlightId: string | null): void {
  if (map.getLayer(DEVELOPMENT_LAYER_POINT)) {
    map.setLayoutProperty(DEVELOPMENT_LAYER_POINT, 'icon-size', developmentIconSize(highlightId));
  }
}

// Layer toggle. Sets visibility rather than removing the layers: rebuilding
// them on every toggle would re-rasterize twenty icons and re-upload the
// source for what the user experiences as a checkbox.
export function setDevelopmentVisibility(map: maplibregl.Map, visible: boolean): void {
  const value = visible ? 'visible' : 'none';
  for (const layer of [DEVELOPMENT_LAYER_CLUSTER, DEVELOPMENT_LAYER_POINT]) {
    if (map.getLayer(layer)) {
      map.setLayoutProperty(layer, 'visibility', value);
    }
  }
}

export function removeDevelopmentLayers(map: maplibregl.Map): void {
  for (const layer of [DEVELOPMENT_LAYER_CLUSTER, DEVELOPMENT_LAYER_POINT]) {
    if (map.getLayer(layer)) {
      map.removeLayer(layer);
    }
  }
  if (map.getSource(DEVELOPMENT_SOURCE)) {
    map.removeSource(DEVELOPMENT_SOURCE);
  }
}

export const DEVELOPMENT_INTERACTIVE_LAYERS = [
  DEVELOPMENT_LAYER_POINT,
  DEVELOPMENT_LAYER_CLUSTER,
] as const;
