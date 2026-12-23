import type maplibregl from 'maplibre-gl';
import type { GeoJSONSource } from 'maplibre-gl';
import type { ComputedRoute } from '@bigsochi/domain';

// Draws MANY routes at once - the komoot/discover mechanic, where the map shows
// every candidate in the area and the list on the side is just an index into it.
//
// This is deliberately NOT the same machinery as the single active route in
// CityMap (`route-line` / `route-casing`). That layer carries an elevation
// gradient over `line-progress`, which requires `lineMetrics: true` and a
// per-feature paint expression MapLibre can only evaluate for one line at a
// time. An overview of the catalogue needs the opposite trade: flat per-feature
// colour, no gradient, one source, one draw.
//
// Layer id prefix stays `route-` to honour the naming contract in
// docs/design/02 (route-* / poi-* / iso-* / place-label-* / road-label).

export const OVERVIEW_SOURCE = 'route-overview';
export const OVERVIEW_CASING_LAYER = 'route-overview-casing';
export const OVERVIEW_LINE_LAYER = 'route-overview-line';
export const OVERVIEW_ACTIVE_GLOW_LAYER = 'route-overview-active-glow';
export const OVERVIEW_ACTIVE_CASING_LAYER = 'route-overview-active-casing';
export const OVERVIEW_ACTIVE_LINE_LAYER = 'route-overview-active-line';

export type OverviewRoute = {
  readonly id: string;
  readonly geometry: ComputedRoute['geometry'];
  readonly color: string;
  readonly isActive: boolean;
};

export type OverviewTheme = 'light' | 'dark';

// Inactive routes are context, not content: they must read as "there is more
// here" without competing with the selection.
const DIM_OPACITY_LIGHT = 0.7;
const DIM_OPACITY_DARK = 0.56;

// MapLibre requires zoom to be the input of the outermost expression.
// Add the outline at the stops so both strokes scale in lockstep.
function lineWidth(active: boolean, outline = 0): maplibregl.ExpressionSpecification {
  const [low, mid, high] = active ? ([3, 4.5, 7] as const) : ([1.8, 2.8, 4.2] as const);
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    8,
    low + outline,
    12,
    mid + outline,
    16,
    high + outline,
  ];
}

function toFeatureCollection(routes: readonly OverviewRoute[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: routes.map((r) => ({
      type: 'Feature' as const,
      id: r.id,
      properties: { id: r.id, color: r.color },
      geometry: r.geometry,
    })),
  };
}

export function applyOverviewTheme(map: maplibregl.Map, theme: OverviewTheme): void {
  const dark = theme === 'dark';
  if (map.getLayer(OVERVIEW_CASING_LAYER)) {
    map.setPaintProperty(OVERVIEW_CASING_LAYER, 'line-color', dark ? '#060a0d' : '#fffaf0');
    map.setPaintProperty(OVERVIEW_CASING_LAYER, 'line-opacity', dark ? 0.65 : DIM_OPACITY_LIGHT);
  }
  if (map.getLayer(OVERVIEW_LINE_LAYER)) {
    map.setPaintProperty(
      OVERVIEW_LINE_LAYER,
      'line-opacity',
      dark ? DIM_OPACITY_DARK : DIM_OPACITY_LIGHT,
    );
  }
  if (map.getLayer(OVERVIEW_ACTIVE_GLOW_LAYER)) {
    map.setPaintProperty(OVERVIEW_ACTIVE_GLOW_LAYER, 'line-opacity', dark ? 0.34 : 0);
  }
  if (map.getLayer(OVERVIEW_ACTIVE_CASING_LAYER)) {
    map.setPaintProperty(OVERVIEW_ACTIVE_CASING_LAYER, 'line-color', dark ? '#060a0d' : '#ffda91');
  }
  if (map.getLayer(OVERVIEW_ACTIVE_LINE_LAYER)) {
    map.setPaintProperty(
      OVERVIEW_ACTIVE_LINE_LAYER,
      'line-color',
      dark ? '#fffaf0' : ['get', 'color'],
    );
  }
}

export function ensureOverviewLayers(map: maplibregl.Map, theme: OverviewTheme = 'light'): void {
  if (map.getSource(OVERVIEW_SOURCE)) {
    applyOverviewTheme(map, theme);
    return;
  }
  map.addSource(OVERVIEW_SOURCE, {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
  });

  // Five layers rather than two so the active route is always painted last
  // with an optional dark-mode luminance aura underneath.
  map.addLayer({
    id: OVERVIEW_CASING_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#fffaf0',
      'line-opacity': DIM_OPACITY_LIGHT,
      'line-width': lineWidth(false, 2.5),
    },
  });
  map.addLayer({
    id: OVERVIEW_LINE_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-opacity': DIM_OPACITY_LIGHT,
      'line-width': lineWidth(false),
    },
  });
  map.addLayer({
    id: OVERVIEW_ACTIVE_GLOW_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#ffda91',
      'line-blur': 6,
      'line-opacity': 0,
      'line-width': lineWidth(true, 8),
    },
  });
  map.addLayer({
    id: OVERVIEW_ACTIVE_CASING_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#ffda91',
      'line-width': lineWidth(true, 3),
    },
  });
  map.addLayer({
    id: OVERVIEW_ACTIVE_LINE_LAYER,
    type: 'line',
    source: OVERVIEW_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': lineWidth(true),
    },
  });
  applyOverviewTheme(map, theme);
}

const drawn = new WeakMap<GeoJSONSource, readonly OverviewRoute[]>();

export function setOverviewRoutes(
  map: maplibregl.Map,
  routes: readonly OverviewRoute[],
  theme: OverviewTheme = 'light',
): void {
  ensureOverviewLayers(map, theme);
  const source = map.getSource(OVERVIEW_SOURCE) as GeoJSONSource | undefined;
  if (!source) return;
  const previous = drawn.get(source);
  if (
    previous?.length !== routes.length ||
    routes.some(
      ({ geometry, id, color }, i) =>
        previous[i]?.geometry !== geometry ||
        previous[i]?.id !== id ||
        previous[i]?.color !== color,
    )
  ) {
    source.setData(toFeatureCollection(routes));
  }
  // Hover changes filters only. Sending all vertices back to the tile worker
  // on every row boundary causes the highlighted line to lag behind the pointer.
  const active = routes.find((route) => route.isActive)?.id ?? '';
  if (!previous || active !== (previous.find((route) => route.isActive)?.id ?? '')) {
    for (const layer of [OVERVIEW_LINE_LAYER, OVERVIEW_CASING_LAYER]) {
      map.setFilter(layer, ['!=', ['get', 'id'], active]);
    }
    for (const layer of [
      OVERVIEW_ACTIVE_GLOW_LAYER,
      OVERVIEW_ACTIVE_LINE_LAYER,
      OVERVIEW_ACTIVE_CASING_LAYER,
    ]) {
      map.setFilter(layer, ['==', ['get', 'id'], active]);
    }
  }
  drawn.set(source, routes);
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

export const OVERVIEW_CLICK_LAYERS = [OVERVIEW_ACTIVE_LINE_LAYER, OVERVIEW_LINE_LAYER] as const;

// A 2-3 px line is a hard click target. MapLibre queries the exact rendered
// pixels, so hitting a route means hitting the stroke - fine with a mouse on a
// desktop, unusable on touch. Querying a small box around the pointer instead
// gives the line a forgiving hit area without drawing an invisible fat line.
const HIT_SLOP_PX = 8;

export function overviewRouteAt(map: maplibregl.Map, point: maplibregl.Point): string | null {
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
