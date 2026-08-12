import type maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import type { LineString } from 'geojson';

// Draws MANY routes at once - the komoot/discover mechanic, where the map shows
// every candidate in the area and the list on the side is just an index into it.
//
// This is deliberately NOT the same machinery as the single active route in
// CityMap (`route-line` / `route-casing`). That layer carries an elevation
// gradient over `line-progress`, which requires `lineMetrics: true` and a
// per-feature paint expression MapLibre can only evaluate for one line at a
// time. An overview of fifteen routes needs the opposite trade: flat per-feature
// colour, no gradient, one source, one draw.
//
// Layer id prefix stays `route-` to honour the naming contract in
// docs/design/02 (route-* / poi-* / iso-* / place-label-* / road-label).

export const OVERVIEW_SOURCE = 'route-overview';
export const OVERVIEW_CASING_LAYER = 'route-overview-casing';
export const OVERVIEW_LINE_LAYER = 'route-overview-line';
export const OVERVIEW_ACTIVE_CASING_LAYER = 'route-overview-active-casing';
export const OVERVIEW_ACTIVE_LINE_LAYER = 'route-overview-active-line';

export type OverviewRoute = {
  readonly id: string;
  readonly geometry: LineString;
  readonly color: string;
  readonly isActive: boolean;
};

// Inactive routes are context, not content: they must read as "there is more
// here" without competing with the selection. Measured against the schematic
// basemap at z10 (where the whole region fits), 0.45 was too faint to trace and
// the map looked like it held one route; 0.7 keeps them clearly present while
// the active route still wins on width and full opacity.
const DIM_OPACITY = 0.7;
const DIM_WIDTH: maplibregl.ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  8,
  2,
  12,
  3,
  16,
  4.5,
];
const ACTIVE_WIDTH: maplibregl.ExpressionSpecification = [
  'interpolate',
  ['linear'],
  ['zoom'],
  8,
  3,
  12,
  4.5,
  16,
  7,
];

function toFeatureCollection(routes: readonly OverviewRoute[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: routes.map((r) => ({
      type: 'Feature' as const,
      id: r.id,
      properties: { id: r.id, color: r.color, active: r.isActive },
      geometry: r.geometry,
    })),
  };
}

export function ensureOverviewLayers(map: maplibregl.Map): void {
  if (map.getSource(OVERVIEW_SOURCE)) {
    return;
  }
  map.addSource(OVERVIEW_SOURCE, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });

  // Four layers rather than two so the active route is always painted last.
  // A single layer pair cannot express "this one on top": MapLibre draws
  // features in source order, and re-sorting the source on every selection
  // would re-upload the whole geometry buffer just to change z-order.
  map.addLayer({
    id: OVERVIEW_CASING_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    filter: ['!', ['get', 'active']],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#ffffff',
      'line-opacity': DIM_OPACITY,
      'line-width': ['+', DIM_WIDTH, 2.5],
    },
  });
  map.addLayer({
    id: OVERVIEW_LINE_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    filter: ['!', ['get', 'active']],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-opacity': DIM_OPACITY,
      'line-width': DIM_WIDTH,
    },
  });
  map.addLayer({
    id: OVERVIEW_ACTIVE_CASING_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    filter: ['get', 'active'],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#ffffff',
      'line-width': ['+', ACTIVE_WIDTH, 3],
    },
  });
  map.addLayer({
    id: OVERVIEW_ACTIVE_LINE_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    filter: ['get', 'active'],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': ACTIVE_WIDTH,
    },
  });
}

export function setOverviewRoutes(
  map: maplibregl.Map,
  routes: readonly OverviewRoute[],
): void {
  ensureOverviewLayers(map);
  const source = map.getSource(OVERVIEW_SOURCE) as GeoJSONSource | undefined;
  source?.setData(toFeatureCollection(routes));
}

// True once the source exists, after which setOverviewRoutes is safe to call at
// any time. Only the initial addSource/addLayer needs a settled style; setData
// on an existing source does not.
//
// This distinction matters more than it looks: `isStyleLoaded()` can sit false
// indefinitely when an external source never settles (the hillshade DEM is
// fetched from a third-party host, so an offline or throttled network keeps it
// pending forever). Gating every update on a fully loaded style therefore
// freezes the overlay permanently on such a network.
export function hasOverviewLayers(map: maplibregl.Map): boolean {
  return Boolean(map.getSource(OVERVIEW_SOURCE));
}

export const OVERVIEW_CLICK_LAYERS = [
  OVERVIEW_ACTIVE_LINE_LAYER,
  OVERVIEW_LINE_LAYER,
] as const;

// A 2-3 px line is a hard click target. MapLibre queries the exact rendered
// pixels, so hitting a route means hitting the stroke - fine with a mouse on a
// desktop, unusable on touch. Querying a small box around the pointer instead
// gives the line a forgiving hit area without drawing an invisible fat line.
const HIT_SLOP_PX = 8;

export function overviewRouteAt(
  map: maplibregl.Map,
  point: maplibregl.Point,
): string | null {
  const layers = OVERVIEW_CLICK_LAYERS.filter((l) => map.getLayer(l));
  if (layers.length === 0) {
    return null;
  }
  const box: [maplibregl.PointLike, maplibregl.PointLike] = [
    [point.x - HIT_SLOP_PX, point.y - HIT_SLOP_PX],
    [point.x + HIT_SLOP_PX, point.y + HIT_SLOP_PX],
  ];
  const hit = map.queryRenderedFeatures(box, { layers })[0];
  const id = hit?.properties?.id;
  return typeof id === 'string' ? id : null;
}
