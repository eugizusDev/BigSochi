'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MotionValue } from 'motion/react';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import {
  cumulativeDistances,
  pointAtProgress,
  formatPriceRub,
  PROPERTY_CLASS_LABEL,
  isDarkBasemap,
  type Poi,
  type PoiCategory,
  type LngLat,
  type ComputedRoute,
  type BasemapId,
  type Isochrone,
  type DevelopmentWithDeveloper,
} from '@bigsochi/domain';
import {
  gradientStops,
  revealGradient,
  casingRevealGradient,
  routeGradient,
  telemetryAtProgress,
} from './elevation';
import { buildBasemapStyle } from './basemapStyle';
import { regionControl } from './regionControl';
import { createStyleGate } from './styleGate';
import { trackPlayback, type PlaybackTelemetry } from './trackPlayback';
import { createTelemetryBadge, type TelemetryBadgeHandle } from './mapTelemetryBadge';
import { poiTone } from './poiVisual';
import { CAMERA } from './motionTokens';
import { ensureIsochroneLayers, showIsochrone, clearIsochrone } from './isochroneLayers';
import {
  ensurePoiLayers,
  setPoiHighlight,
  POI_SOURCE_STANDARD,
  POI_LAYER_CLUSTER,
  POI_LAYER_STANDARD,
  POI_LAYER_ANCHOR,
} from './poiLayers';
import {
  ensureDevelopmentLayers,
  setDevelopmentHighlight,
  setDevelopmentVisibility,
  DEVELOPMENT_SOURCE,
  DEVELOPMENT_LAYER_CLUSTER,
  DEVELOPMENT_LAYER_POINT,
  developmentClassColor,
} from './developmentLayers';
import {
  setOverviewRoutes,
  hasOverviewLayers,
  overviewRouteAt,
  type OverviewRoute,
} from './overviewRoutes';
import { registerDemProtocol } from './relief/demProtocol';
import { NO_RELIEF, useRelief, type ReliefView } from './relief/useRelief';
import type { SunState } from './relief/useSunShade';
import type { SectionEnds } from './relief/section';
import { startRouteFlight } from './flight/routeFlight';

// Register the pmtiles:// protocol once per module, not per mount: MapLibre
// keeps a global protocol registry, and re-adding it on every map instance
// leaks handlers. Tiles are read from a single archive via HTTP Range.
let protocolRegistered = false;
function ensurePmtilesProtocol(): void {
  registerDemProtocol();
  if (protocolRegistered) {
    return;
  }
  maplibregl.addProtocol('pmtiles', new Protocol().tile);
  protocolRegistered = true;
}

const ROUTE_SOURCE = 'route';
const GLOW_LAYER = 'route-glow';
const CASING_LAYER = 'route-casing';
const LINE_LAYER = 'route-line';
const REVEAL_MS = 1200;
// Casing leads the colored line so the "context" draws first (docs/design/03).
const CASING_LEAD = 0.08;

// Deliberately NO maxBounds / minZoom. The satellite (Esri) and terrain
// (OpenTopoMap) basemaps are GLOBAL, so pinning the camera to the Sochi extract
// walls the user off from panning out to look around - the exact restriction we
// do not want. The schematic includes a second, regional overview. maxZoom just
// caps zoom-in at the deepest tile detail; FIT_MAX_ZOOM caps fitBounds so a
// short route does not slam the camera to street level.
const MAX_ZOOM = 18;
const FIT_MAX_ZOOM = 15;

const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

// Gate for adding sources and layers.
//
// Two wrong gates were tried here first, both of which produced an overlay that
// drew once and then froze:
//
//   map.once('load', fn) - `load` fires exactly ONCE per map. Any effect
//   re-running after it registers a listener that can never fire, so the update
//   is dropped silently and permanently.
//
//   map.isStyleLoaded() - this reports whether every SOURCE has settled, not
//   whether the style can accept layers. The schematic basemap pulls its
//   hillshade DEM from a third-party host, so on a slow or offline network the
//   flag can stay false forever and gate away every update.
//
// What addSource/addLayer actually require is that the style has been parsed,
// which is what `style.load` signals. `load` also waits for every tile in view:
// ten seconds and more on a slow network with no route on the map. After that
// the map accepts layers indefinitely, and setData needs no gate at all.
// So: createStyleGate opens on `style.load`, closes while a basemap switch rebuilds
// the style, and `run` applies directly whenever it is open.
// It returns a canceller for the still-waiting case. Whether to use it depends on
// what the callback closes over: a callback reading a ref is safe to let run
// late (it will pick up the newest data), while one capturing a value must be
// cancelled or it would apply superseded data.
const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function setBaseVisibility(map: maplibregl.Map, hidden: readonly string[]) {
  const sets = [
    ['roads', 'road', 'road-casing', 'road-label', 'trails', 'region-roads'],
    ['rivers', 'waterway', 'water', 'region-lakes', 'region-rivers'],
    ['buildings', 'building'],
    [
      'labels',
      'place-label-city',
      'place-label-town',
      'place-label-village',
      'place-label-hamlet',
      'place-label-suburb',
      'sea-label',
    ],
    ['relief', 'ridge', 'hillshade'],
  ];
  for (const [key, ...ids] of sets) {
    const visibility = key && hidden.includes(key) ? 'none' : 'visible';
    for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
  }
}

function ensureRouteLayers(map: maplibregl.Map, dark: boolean): void {
  if (map.getSource(ROUTE_SOURCE)) {
    if (map.getLayer(GLOW_LAYER)) {
      map.setPaintProperty(GLOW_LAYER, 'line-opacity', dark ? 0.36 : 0);
    }
    if (map.getLayer('route-direction')) {
      map.setPaintProperty('route-direction', 'text-halo-color', dark ? '#080d11' : '#134150');
    }
    return;
  }
  map.addSource(ROUTE_SOURCE, {
    type: 'geojson',
    // lineMetrics is REQUIRED for line-gradient / line-progress (docs/design/02).
    lineMetrics: true,
    data: { type: 'FeatureCollection', features: [] },
  });
  map.addLayer({
    id: GLOW_LAYER,
    type: 'line',
    source: ROUTE_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-width': 18, 'line-blur': 7, 'line-opacity': dark ? 0.36 : 0 },
  });
  map.addLayer({
    id: CASING_LAYER,
    type: 'line',
    source: ROUTE_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-width': 10, 'line-opacity': 0.97 },
  });
  map.addLayer({
    id: LINE_LAYER,
    type: 'line',
    source: ROUTE_SOURCE,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-width': 6 },
  });
  if (map.getStyle().glyphs) {
    map.addLayer({
      id: 'route-direction',
      type: 'symbol',
      source: ROUTE_SOURCE,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 95,
        'text-field': '›',
        'text-font': ['Klokantech Noto Sans Bold'],
        'text-size': 24,
        'text-keep-upright': false,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': '#ffffff',
        'text-halo-color': dark ? '#080d11' : '#134150',
        'text-halo-width': 1.7,
      },
    });
  }
}

// Returns the subset of pois that pass the category whitelist. When cats is
// undefined (no filter active) the full array is returned without copying.
function applyPoiCategoryFilter(
  all: readonly Poi[],
  cats: readonly PoiCategory[] | undefined,
): readonly Poi[] {
  if (cats === undefined) {
    return all;
  }
  const set = new Set<PoiCategory>(cats);
  return all.filter((p) => set.has(p.category));
}

// HTML markers are reserved for the "gem" tier only - a handful of deliberately
// promoted places that need a pulsing halo. Everything else lives in GPU layers
// (docs/design/02 section 4 caps visible HTML markers at 12).
function makePoiElement(poi: Poi, onSelect?: (id: string) => void): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `poi-marker poi-marker--gem poi-marker--${poiTone(poi.category)}`;
  el.setAttribute('aria-label', poi.name);
  el.dataset.poiId = poi.id;
  el.innerHTML = '<span class="poi-marker__dot"></span>';
  el.addEventListener('click', (e) => {
    // Keep a marker click from also registering as a map click, which would
    // start a route pick underneath the user.
    e.stopPropagation();
    onSelect?.(poi.id);
  });
  return el;
}

// Content for the POI popup: name, its editorial description, and a button to
// add the place to the route. Built as real DOM (not an HTML string) so the
// button carries a live listener, and every text field is set via textContent -
// never innerHTML - so admin-authored copy can never inject markup.
function buildPoiPopupEl(poi: Poi, onAdd: () => void): HTMLElement {
  const root = document.createElement('div');
  root.className = 'poi-popup';

  const title = document.createElement('h3');
  title.className = 'poi-popup__title';
  title.textContent = poi.name;
  root.appendChild(title);

  const desc = document.createElement('p');
  desc.className = 'poi-popup__desc';
  if (poi.description && poi.description.trim() !== '') {
    desc.textContent = poi.description;
  } else {
    desc.textContent = 'Описание пока не добавлено.';
    desc.classList.add('poi-popup__desc--empty');
  }
  root.appendChild(desc);

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'poi-popup__add';
  add.textContent = 'Добавить в маршрут';
  add.addEventListener('click', onAdd);
  root.appendChild(add);

  return root;
}

// Popup for a development pin. Built as real DOM, never innerHTML: every field
// here is editor- or research-sourced text, and a name containing markup must
// render as characters rather than as elements.
function buildDevelopmentPopupEl(
  item: DevelopmentWithDeveloper,
  onOpen: (() => void) | undefined,
): HTMLElement {
  const root = document.createElement('div');
  root.className = 'dev-popup';

  const badge = document.createElement('span');
  badge.className = 'dev-popup__badge';
  badge.textContent = PROPERTY_CLASS_LABEL[item.propertyClass];
  badge.style.setProperty('--dev-tone', developmentClassColor(item.propertyClass));
  root.appendChild(badge);

  const title = document.createElement('h3');
  title.className = 'dev-popup__title';
  title.textContent = item.name;
  root.appendChild(title);

  const developer = document.createElement('p');
  developer.className = 'dev-popup__developer';
  developer.textContent = item.developerName;
  root.appendChild(developer);

  const price = formatPriceRub(item.priceFromRub);
  const meta = document.createElement('p');
  meta.className = 'dev-popup__meta';
  meta.textContent = price ? `от ${price}` : 'Цена по запросу';
  root.appendChild(meta);

  const address = document.createElement('p');
  address.className = 'dev-popup__address';
  address.textContent = item.address;
  root.appendChild(address);

  // An approximate pin says so. Silently drawing a street-level geocode as if
  // it were the building is the failure mode this whole flag exists to avoid.
  if (item.geoPrecision !== 'exact') {
    const note = document.createElement('p');
    note.className = 'dev-popup__approx';
    note.textContent = 'Координата приблизительная - точность до улицы';
    root.appendChild(note);
  }

  if (onOpen) {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'dev-popup__open';
    open.textContent = 'Подробнее';
    open.addEventListener('click', onOpen);
    root.appendChild(open);
  }

  return root;
}

export type CityMapProps = {
  readonly tilesUrl: string;
  readonly basemap?: BasemapId;
  // Many-routes overview (komoot/discover). Independent of `route`, which stays
  // the single elevation-gradient track used by the planner.
  readonly overviewRoutes?: readonly OverviewRoute[];
  readonly overviewCursor?: MotionValue<number | null>;
  readonly overviewTelemetry?: PlaybackTelemetry;
  readonly onSelectOverviewRoute?: (id: string) => void;
  // Bumping this refits the camera to the overview set. A plain array-identity
  // dep would refit on every hover (the array is rebuilt when `isActive`
  // changes), yanking the map away from where the user had panned it.
  readonly overviewFitKey?: string;
  // Follow the eagle along the single overview route. Needs `relief.tilt`.
  readonly overviewFlight?: boolean;
  readonly initialCenter?: readonly [number, number];
  readonly initialZoom?: number;
  readonly onRegionChange?: (active: boolean) => maplibregl.PaddingOptions;
  readonly pois?: readonly Poi[];
  // Developments overlay ("застройщики"). Independent of `pois`: a separate
  // source, a separate icon family and its own toggle, so a page can show
  // either, both, or neither.
  readonly developments?: readonly DevelopmentWithDeveloper[];
  readonly showDevelopments?: boolean;
  readonly onSelectDevelopment?: (slug: string) => void;
  readonly highlightDevelopmentId?: string | null;
  readonly route?: ComputedRoute | null;
  readonly aerial?: boolean;
  readonly hiddenLayers?: readonly string[];
  readonly waypoints?: readonly LngLat[];
  readonly focusPoint?: LngLat;
  readonly onClickPoint?: (point: LngLat) => void;
  readonly onSelectPoi?: (poiId: string) => void;
  readonly highlightPoiId?: string | null;
  // 0..1 along the route; drives the marker synced with the elevation ribbon.
  readonly scrubProgress?: number | null;
  readonly isochrone?: Isochrone | null;
  // When provided, only POIs whose category appears in the set are shown.
  // undefined means all categories are visible (no filter applied).
  readonly visibleCategories?: readonly PoiCategory[];
  // Inset for the route fit so a fixed side panel does not cover the fitted
  // track (MapLibre camera padding). A plain number pads all sides equally; an
  // object pads asymmetrically. The planner passes a large `left` because its
  // control panel floats over the map's left edge.
  readonly fitPadding?: number | maplibregl.PaddingOptions;
  // 3D terrain, contour lines and the free A-B section (relief/).
  readonly relief?: ReliefView;
  readonly onCutChange?: (cut: SectionEnds) => void;
  readonly onSunState?: (state: SunState) => void;
};

// Leave space for the layer switch, zoom buttons and attribution.
function overviewPadding(map: maplibregl.Map) {
  return map.getContainer().clientHeight < 240
    ? { top: 72, right: 61, bottom: 40, left: 22 }
    : { top: 84, right: 68, bottom: 58, left: 28 };
}

// The width at which the credits of the region, city and terrain data fit on one
// line. On a narrower map they cover the scale and the last bend of the route.
// Let the native disclosure open them on demand.
const CREDITS_PX = 860;
function fitCredits(map: maplibregl.Map) {
  const container = map.getContainer();
  let narrow = false;
  const update = () => {
    const next = container.clientWidth < CREDITS_PX;
    if (next === narrow) return;
    const credits = container.querySelector<HTMLDetailsElement>('details.maplibregl-ctrl-attrib');
    if (!credits) return;
    narrow = next;
    credits.open = !narrow;
    credits.classList.toggle(
      'maplibregl-compact-show',
      !narrow && credits.classList.contains('maplibregl-compact'),
    );
  };
  map.once('load', update);
  map.on('resize', update);
}

/** Puts a single place in the middle of the map that the panels leave free. */
function framePlace(
  map: maplibregl.Map,
  place: LngLat,
  padding: NonNullable<CityMapProps['fitPadding']>,
  camera: { readonly zoom?: number; readonly duration: number },
): void {
  const offset: [number, number] =
    typeof padding === 'number'
      ? [0, 0]
      : [
          ((padding.left ?? 0) - (padding.right ?? 0)) / 2,
          ((padding.top ?? 0) - (padding.bottom ?? 0)) / 2,
        ];
  map.easeTo({ center: [place.lng, place.lat], offset, ...camera });
}

function frameTracks(
  map: maplibregl.Map,
  tracks: readonly (ComputedRoute | OverviewRoute)[],
  padding: number | maplibregl.PaddingOptions,
  animate: boolean,
  level = false,
) {
  const bounds = new maplibregl.LngLatBounds();
  for (const track of tracks) {
    for (const point of track.geometry.coordinates) bounds.extend(point as [number, number]);
  }
  if (bounds.isEmpty()) return;
  map.fitBounds(bounds, {
    padding,
    maxZoom: FIT_MAX_ZOOM,
    ...(level && { pitch: 0, bearing: 0 }),
    duration:
      animate && !prefersReducedMotion() ? CAMERA.easeFocus.duration : CAMERA.reduced.duration,
    essential: CAMERA.easeFocus.essential,
  });
}

export function CityMap({
  tilesUrl,
  basemap = 'schematic',
  overviewRoutes,
  overviewCursor,
  overviewTelemetry,
  onSelectOverviewRoute,
  overviewFitKey,
  overviewFlight = false,
  initialCenter = [39.92, 43.6],
  initialZoom = 10,
  onRegionChange,
  pois = [],
  developments = [],
  showDevelopments = false,
  onSelectDevelopment,
  highlightDevelopmentId = null,
  route = null,
  aerial = false,
  hiddenLayers,
  waypoints = [],
  focusPoint,
  onClickPoint,
  onSelectPoi,
  highlightPoiId = null,
  scrubProgress = null,
  isochrone = null,
  visibleCategories,
  fitPadding = 80,
  relief = NO_RELIEF,
  onCutChange,
  onSunState,
}: CityMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  // Set when WebGL is unavailable. Every other effect already guards on
  // mapRef.current being null, so they become no-ops without further changes.
  const [unavailable, setUnavailable] = useState(false);
  // Opened by the map's `style.load`. See createStyleGate for why this exists
  // rather than calling map.isStyleLoaded() at each use site.
  const [styleGate] = useState(createStyleGate);
  const scaleBar = useRef<maplibregl.ScaleControl | null>(null);
  const hiddenRef = useRef(hiddenLayers);
  hiddenRef.current = hiddenLayers;
  const revealFrame = useRef<number>(0);
  const poiElements = useRef<Map<string, HTMLElement>>(new Map());
  const scrubMarker = useRef<maplibregl.Marker | null>(null);
  const scrubBadge = useRef<TelemetryBadgeHandle | null>(null);
  // At most one POI description popup is open at a time.
  const poiPopup = useRef<maplibregl.Popup | null>(null);
  // Which development the open popup belongs to, or null when the popup is
  // showing a POI (or nothing). Needed so a filter change can retract a popup
  // whose pin has just been filtered off the map without also closing an
  // unrelated POI popup on a page that shows both layers.
  const openDevelopmentId = useRef<string | null>(null);
  const routeMetrics = useRef<{ distances: number[]; totalM: number } | null>(null);
  const routeRef = useRef<ComputedRoute | null>(route);
  routeRef.current = route;
  const aerialRef = useRef(aerial);
  aerialRef.current = aerial;
  const poisRef = useRef<readonly Poi[]>(pois);
  poisRef.current = pois;
  const developmentsRef = useRef<readonly DevelopmentWithDeveloper[]>(developments);
  developmentsRef.current = developments;
  const showDevelopmentsRef = useRef<boolean>(showDevelopments);
  showDevelopmentsRef.current = showDevelopments;
  const developmentSelectRef = useRef<typeof onSelectDevelopment>(onSelectDevelopment);
  developmentSelectRef.current = onSelectDevelopment;
  const developmentHighlightRef = useRef<string | null>(highlightDevelopmentId);
  const highlightRef = useRef<string | null>(highlightPoiId);
  const basemapRef = useRef<BasemapId>(basemap);
  const clickRef = useRef<typeof onClickPoint>(onClickPoint);
  clickRef.current = onClickPoint;
  const selectRef = useRef<typeof onSelectPoi>(onSelectPoi);
  selectRef.current = onSelectPoi;
  // Kept in a ref so the filter effect can read it without re-subscribing.
  const visibleCategoriesRef = useRef<readonly PoiCategory[] | undefined>(visibleCategories);
  visibleCategoriesRef.current = visibleCategories;
  // Read through a ref: applyRoute is a mount-time useRef closure, so reading the
  // live value here lets a page change its panel inset without remounting.
  const fitPaddingRef = useRef(fitPadding);
  fitPaddingRef.current = fitPadding;
  const focusPointRef = useRef(focusPoint);
  focusPointRef.current = focusPoint;
  const overviewRef = useRef<readonly OverviewRoute[] | undefined>(overviewRoutes);
  overviewRef.current = overviewRoutes;
  const overviewSelectRef = useRef<typeof onSelectOverviewRoute>(onSelectOverviewRoute);
  overviewSelectRef.current = onSelectOverviewRoute;

  // Draws the route into the current style. `animate` is false when we are
  // merely restoring layers after a basemap switch - replaying the reveal there
  // would look like the route was rebuilt.
  const applyRoute = useRef((map: maplibregl.Map, animate: boolean) => {
    cancelAnimationFrame(revealFrame.current);
    const dark = isDarkBasemap(basemapRef.current);
    ensureRouteLayers(map, dark);
    const current = routeRef.current;
    const source = map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined;
    if (!current) {
      routeMetrics.current = null;
      source?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    source?.setData({ type: 'Feature', properties: {}, geometry: current.geometry });
    // Cached once per route so scrubbing never re-walks the geometry.
    routeMetrics.current = cumulativeDistances(current.geometry);

    const air = aerialRef.current;
    const stops: [number, string][] = air
      ? [
          [0, '#ffe58e'],
          [0.55, '#ffb338'],
          [1, '#ff7d24'],
        ]
      : gradientStops(current.profile);
    const halo = (p: number) =>
      air
        ? revealGradient(
            [
              [0, '#153c4c'],
              [1, '#153c4c'],
            ],
            p,
          )
        : casingRevealGradient(p, dark ? '#070c10' : '#ffffff');
    const glow = (p: number) => revealGradient(stops, p);
    if (animate) frameTracks(map, [current], fitPaddingRef.current, true);

    if (!animate || prefersReducedMotion()) {
      const fullLine = air ? revealGradient(stops, 1) : routeGradient(current.profile);
      map.setPaintProperty(LINE_LAYER, 'line-gradient', fullLine);
      if (map.getLayer(GLOW_LAYER)) map.setPaintProperty(GLOW_LAYER, 'line-gradient', fullLine);
      map.setPaintProperty(CASING_LAYER, 'line-gradient', halo(1));
      return;
    }
    const start = performance.now();
    const frame = (now: number) => {
      const t = Math.min((now - start) / REVEAL_MS, 1);
      const eased = easeOutCubic(t);
      const lineExpr = revealGradient(stops, eased);
      map.setPaintProperty(CASING_LAYER, 'line-gradient', halo(Math.min(eased + CASING_LEAD, 1)));
      if (map.getLayer(GLOW_LAYER)) {
        map.setPaintProperty(GLOW_LAYER, 'line-gradient', glow(eased));
      }
      map.setPaintProperty(LINE_LAYER, 'line-gradient', lineExpr);
      if (t < 1) {
        revealFrame.current = requestAnimationFrame(frame);
      }
    };
    revealFrame.current = requestAnimationFrame(frame);
  });

  // Open (replacing any prior) the description popup for a POI. The "add" button
  // inside it is the ONLY way a POI click now joins the route - the click itself
  // just reveals the description, which is what the planner asks for.
  const openPoiPopup = useRef((map: maplibregl.Map, poi: Poi) => {
    poiPopup.current?.remove();
    // The shared popup slot now holds a POI, so a later development filter
    // change must not treat it as a development popup and retract it.
    openDevelopmentId.current = null;
    const el = buildPoiPopupEl(poi, () => {
      selectRef.current?.(poi.id);
      poiPopup.current?.remove();
      poiPopup.current = null;
    });
    const [lng, lat] = poi.location.coordinates;
    poiPopup.current = new maplibregl.Popup({
      className: 'poi-popup-shell',
      closeButton: true,
      closeOnClick: true,
      offset: 14,
      maxWidth: '280px',
    })
      .setLngLat([lng, lat])
      .setDOMContent(el)
      .addTo(map);
  });

  // Development popup. Shares the single `poiPopup` slot deliberately: only one
  // popup should ever be open, and opening a development card while a place
  // card is still up would leave two overlapping panels on the map.
  const openDevelopmentPopup = useRef((map: maplibregl.Map, item: DevelopmentWithDeveloper) => {
    poiPopup.current?.remove();
    openDevelopmentId.current = item.id;
    const onOpen = developmentSelectRef.current
      ? () => {
          developmentSelectRef.current?.(item.slug);
          poiPopup.current?.remove();
          poiPopup.current = null;
          openDevelopmentId.current = null;
        }
      : undefined;
    const el = buildDevelopmentPopupEl(item, onOpen);
    const [lng, lat] = item.location.coordinates;
    poiPopup.current = new maplibregl.Popup({
      className: 'poi-popup-shell dev-popup-shell',
      closeButton: true,
      closeOnClick: true,
      // Larger than the POI offset: the development pin is anchored at its tip,
      // so the popup has to clear the whole pin height rather than a centred icon.
      offset: 34,
      maxWidth: '300px',
    })
      .setLngLat([lng, lat])
      .setDOMContent(el)
      .addTo(map);
  });

  const whenReady = useCallback(
    (_map: maplibregl.Map, run: () => void) => styleGate.run(run),
    [styleGate],
  );

  // Create the map once. MapLibre touches WebGL/DOM, so this only runs client-side.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }
    ensurePmtilesProtocol();

    // MapLibre THROWS from the constructor when it cannot get a WebGL context -
    // an old GPU, hardware acceleration switched off, a driver on the browser's
    // blocklist, or simply too many live contexts on the machine. Uncaught, that
    // exception escapes into React and the nearest error boundary replaces the
    // WHOLE page with "Application error", taking the waypoint list, the search
    // and the route stats down with a map the user might not even have needed.
    // Catching it here keeps the failure the size of the component that failed.
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        style: buildBasemapStyle(tilesUrl, basemapRef.current),
        center: [initialCenter[0], initialCenter[1]],
        zoom: initialZoom,
        maxZoom: MAX_ZOOM,
        locale: {
          'Map.Title': 'Карта Большого Сочи',
          'AttributionControl.ToggleAttribution': 'Источники карты',
          'NavigationControl.ZoomIn': 'Приблизить',
          'NavigationControl.ZoomOut': 'Отдалить',
          'NavigationControl.ResetBearing': 'Повернуть на север',
          'GeolocateControl.FindMyLocation': 'Моё местоположение',
          'GeolocateControl.LocationNotAvailable': 'Местоположение недоступно',
          'ScaleControl.Meters': 'м',
          'ScaleControl.Kilometers': 'км',
        },
      });
    } catch (err) {
      console.error('[CityMap] WebGL unavailable, map disabled:', err);
      setUnavailable(true);
      return;
    }

    // Centralize MapLibre's 'error' events. Its default is to console.error
    // EVERY error, and one offline pan fires one per missing DEM tile - a flood
    // that buries real failures. Registering a listener suppresses that default;
    // we dedupe by message so each distinct problem is logged once and the
    // expected hillshade-offline case does not spam. These events are non-fatal
    // (a tile that will not load, a source that 404s) - the map keeps rendering.
    const seenErrors = new Set<string>();
    map.on('error', (e) => {
      const msg = e.error?.message ?? String(e.error ?? 'unknown map error');
      if (seenErrors.has(msg)) {
        return;
      }
      seenErrors.add(msg);
      console.error('[CityMap] map error:', msg);
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    scaleBar.current = new maplibregl.ScaleControl({ unit: 'metric' });
    map.addControl(scaleBar.current, 'bottom-left');
    fitCredits(map);

    // GeolocateControl tracks the user's position. Permission denial is handled
    // by MapLibre internally (the button enters an error state and stops
    // requesting). The 'error' event is suppressed here so a denial does not
    // bubble an uncaught GeolocationPositionError to the console.
    const geolocate = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      trackUserLocation: true,
    });
    geolocate.on('error', () => {
      // Permission denied or position unavailable - map stays usable.
    });
    map.addControl(geolocate, 'top-right');
    let regionActive = false;
    if (onRegionChange)
      map.addControl(
        regionControl((active) => {
          regionActive = active;
          return onRegionChange(active);
        }),
        'top-right',
      );

    map.on('click', (e) => {
      // A click that landed on a POI is handled by the layer listeners below;
      // without this guard it would ALSO drop a route waypoint under the user.
      const layers = [
        POI_LAYER_STANDARD,
        POI_LAYER_ANCHOR,
        POI_LAYER_CLUSTER,
        DEVELOPMENT_LAYER_POINT,
        DEVELOPMENT_LAYER_CLUSTER,
      ].filter((l) => map.getLayer(l));
      if (layers.length > 0 && map.queryRenderedFeatures(e.point, { layers }).length > 0) {
        return;
      }
      // Selecting a route from the overview takes precedence over dropping a
      // waypoint: on /routes there is no waypoint to drop, and on any page that
      // has both, clicking a visible line means "this one", not "start here".
      const routeId = overviewRouteAt(map, e.point);
      if (routeId !== null) {
        overviewSelectRef.current?.(routeId);
        return;
      }
      clickRef.current?.({ lng: e.lngLat.lng, lat: e.lngLat.lat });
    });

    // Pointer feedback for overview lines. Bound to mousemove on the map rather
    // than mouseenter on the layer so the generous hit-slop box in
    // overviewRouteAt governs the cursor too - otherwise the cursor would only
    // change on the exact 2px stroke while the click still worked 8px away.
    //
    // queryRenderedFeatures (inside overviewRouteAt) is expensive and mousemove
    // fires many times per frame; MapLibre's own guidance is not to hit-test per
    // event. Coalesce to one query per animation frame so dragging the pointer
    // across fifteen lines stays cheap while the cursor still feels immediate.
    let hoverRaf = 0;
    let lastHoverPoint: maplibregl.Point | null = null;
    const runHoverHit = () => {
      hoverRaf = 0;
      if (!lastHoverPoint || !overviewRef.current || overviewRef.current.length === 0) {
        return;
      }
      const over = overviewRouteAt(map, lastHoverPoint) !== null;
      map.getCanvas().style.cursor = over ? 'pointer' : '';
    };
    map.on('mousemove', (e) => {
      if (!overviewRef.current || overviewRef.current.length === 0) {
        return;
      }
      lastHoverPoint = e.point;
      if (hoverRaf === 0) {
        hoverRaf = requestAnimationFrame(runHoverHit);
      }
    });

    for (const layer of [POI_LAYER_STANDARD, POI_LAYER_ANCHOR]) {
      map.on('click', layer, (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (typeof id !== 'string') {
          return;
        }
        const poi = poisRef.current.find((p) => p.id === id);
        if (poi) {
          openPoiPopup.current(map, poi);
        }
      });
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = '';
      });
    }

    // Clicking a cluster zooms to where it breaks apart - the standard
    // affordance; without it a cluster is a dead end.
    map.on('click', POI_LAYER_CLUSTER, (e) => {
      const feature = e.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      const source = map.getSource(POI_SOURCE_STANDARD) as GeoJSONSource | undefined;
      if (typeof clusterId !== 'number' || !source) {
        return;
      }
      void source.getClusterExpansionZoom(clusterId).then((zoom) => {
        const geometry = feature?.geometry;
        if (geometry?.type === 'Point') {
          map.easeTo({ center: geometry.coordinates as [number, number], zoom });
        }
      });
    });
    map.on('mouseenter', POI_LAYER_CLUSTER, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', POI_LAYER_CLUSTER, () => {
      map.getCanvas().style.cursor = '';
    });

    // --- Development layer interactions ---
    map.on('click', DEVELOPMENT_LAYER_POINT, (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id !== 'string') {
        return;
      }
      const item = developmentsRef.current.find((d) => d.id === id);
      if (item) {
        openDevelopmentPopup.current(map, item);
      }
    });
    map.on('mouseenter', DEVELOPMENT_LAYER_POINT, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', DEVELOPMENT_LAYER_POINT, () => {
      map.getCanvas().style.cursor = '';
    });

    map.on('click', DEVELOPMENT_LAYER_CLUSTER, (e) => {
      const feature = e.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      const source = map.getSource(DEVELOPMENT_SOURCE) as GeoJSONSource | undefined;
      if (typeof clusterId !== 'number' || !source) {
        return;
      }
      void source.getClusterExpansionZoom(clusterId).then((zoom) => {
        const geometry = feature?.geometry;
        if (geometry?.type === 'Point') {
          map.easeTo({ center: geometry.coordinates as [number, number], zoom });
        }
      });
    });
    map.on('mouseenter', DEVELOPMENT_LAYER_CLUSTER, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', DEVELOPMENT_LAYER_CLUSTER, () => {
      map.getCanvas().style.cursor = '';
    });

    // Rotation swaps the sheet for a side panel. Refit once MapLibre has
    // resized, without replaying the line reveal or reacting to the keyboard.
    let width = container.clientWidth;
    let height = container.clientHeight;
    let resizeFrame = 0;
    map.on('resize', (event) => {
      const plateResized = overviewRef.current && height !== container.clientHeight;
      if (width === container.clientWidth && !plateResized) return;
      width = container.clientWidth;
      height = container.clientHeight;
      cancelAnimationFrame(resizeFrame);
      if ('plateFit' in event) return;
      resizeFrame = requestAnimationFrame(() => {
        if (regionActive || flying.current) return;
        const current = routeRef.current;
        if (current) frameTracks(map, [current], fitPaddingRef.current, false);
        else if (overviewRef.current)
          frameTracks(map, overviewRef.current, overviewPadding(map), false);
        else if (focusPointRef.current)
          framePlace(map, focusPointRef.current, fitPaddingRef.current, { duration: 0 });
      });
    });
    map.on('style.load', styleGate.open);
    // A phone drops the WebGL context of a page it puts in the background. The
    // map then has no style until it restores the context, and brings its own back.
    map.on('webglcontextlost', styleGate.close);
    mapRef.current = map;
    return () => {
      styleGate.reset();
      cancelAnimationFrame(resizeFrame);
      cancelAnimationFrame(revealFrame.current);
      cancelAnimationFrame(hoverRaf);
      poiPopup.current?.remove();
      poiPopup.current = null;
      map.remove();
      mapRef.current = null;
    };
    // Intentionally mount-once; the basemap is swapped by the effect below.
  }, []);

  // After the effect that creates the map, so the first run already sees it.
  const restoreRelief = useRelief({
    mapRef,
    whenReady,
    isReady: styleGate.isOpen,
    scaleBar,
    basemap,
    relief,
    padding: fitPadding,
    onCutChange,
    onSunState,
  });

  // Basemap switch. setStyle discards every custom source and layer, so the
  // route has to be re-applied once the new style is live.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || basemapRef.current === basemap) {
      return;
    }
    basemapRef.current = basemap;
    styleGate.close();
    // The style cannot be diffed while terrain still holds one of its sources.
    map.setTerrain(null);
    map.setStyle(buildBasemapStyle(tilesUrl, basemap));
    map.once('styledata', () => {
      // setStyle wipes every custom source and layer, so BOTH overlays have to
      // be rebuilt - forgetting the POI half here leaves an empty map.
      const visibleOnSwitch = applyPoiCategoryFilter(poisRef.current, visibleCategoriesRef.current);
      ensurePoiLayers(map, visibleOnSwitch);
      setPoiHighlight(map, highlightRef.current);
      // setStyle also discards the 20 rasterized development icons, so this
      // rebuild is what re-registers them - omitting it leaves the overlay
      // blank after a basemap switch even though the source data is unchanged.
      if (developmentsRef.current.length > 0) {
        ensureDevelopmentLayers(map, developmentsRef.current);
        setDevelopmentVisibility(map, showDevelopmentsRef.current);
        setDevelopmentHighlight(map, developmentHighlightRef.current);
      }
      applyRoute.current(map, false);
      if (hiddenRef.current) setBaseVisibility(map, hiddenRef.current);
      if (overviewRef.current) {
        setOverviewRoutes(
          map,
          overviewRef.current,
          isDarkBasemap(basemapRef.current) ? 'dark' : 'light',
        );
      }
      restoreRelief(map, basemapRef.current);
      styleGate.open();
    });
  }, [basemap, tilesUrl, restoreRelief]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && hiddenLayers) {
      return styleGate.run(() => setBaseVisibility(map, hiddenLayers));
    }
  }, [hiddenLayers]);

  // Standard and anchor tiers live in GPU layers; only "gem" POIs get HTML
  // markers (pulse halo), which keeps the DOM-marker count within budget.
  // visibleCategories is included in deps so that both gem markers and GPU
  // layers react to category toggles without rebuilding the map instance.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    const visible = applyPoiCategoryFilter(pois, visibleCategoriesRef.current);
    const gems = visible.filter((p) => p.tier === 'gem');
    const elements = poiElements.current;
    const markers = gems.map((poi) => {
      const el = makePoiElement(poi, () => openPoiPopup.current(map, poi));
      elements.set(poi.id, el);
      const [lng, lat] = poi.location.coordinates;
      return new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
    });
    let hidden: boolean | undefined;
    const showGems = () => {
      const next = map.getZoom() < 9;
      if (next === hidden) return;
      hidden = next;
      for (const el of elements.values()) el.hidden = next;
    };
    showGems();
    map.on('zoom', showGems);

    const run = () => {
      // Pass only the filtered subset so the GeoJSON sources hold exactly the
      // visible features. This keeps cluster counts accurate (a cluster showing
      // N=5 with categories hidden would mislead the user).
      ensurePoiLayers(map, visible);
      setPoiHighlight(map, highlightRef.current);
    };
    // The pending listener MUST be deregistered on cleanup. Without it, a data
    // change before 'load' fires leaves the stale closure queued: it would then
    // run ensurePoiLayers with superseded data and call setPoiHighlight after
    // the newer effect already cleared the marker map.
    const cancelPendingLoad = styleGate.run(run);

    return () => {
      cancelPendingLoad();
      map.off('zoom', showGems);
      for (const marker of markers) {
        marker.remove();
      }
      elements.clear();
    };
  }, [pois, visibleCategories]);

  // Developments overlay. Kept in its own effect so toggling it never touches
  // the POI sources, and so a page that passes no developments pays nothing.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || developments.length === 0) {
      return;
    }
    // A popup pinned to a development that the new filter excludes would hover
    // over empty map, its pin gone. Retract it before redrawing the layer.
    const openId = openDevelopmentId.current;
    if (openId !== null && (!showDevelopments || !developments.some((d) => d.id === openId))) {
      poiPopup.current?.remove();
      poiPopup.current = null;
      openDevelopmentId.current = null;
    }

    const run = () => {
      ensureDevelopmentLayers(map, developments);
      setDevelopmentVisibility(map, showDevelopments);
      setDevelopmentHighlight(map, developmentHighlightRef.current);
    };
    // Cancelled on cleanup for the same reason as the POI effect: a queued
    // callback capturing a superseded `developments` array would otherwise
    // apply stale data after a newer effect has already run.
    const cancelPendingLoad = styleGate.run(run);
    return cancelPendingLoad;
  }, [developments, showDevelopments]);

  useEffect(() => {
    developmentHighlightRef.current = highlightDevelopmentId;
    const map = mapRef.current;
    if (map && map.isStyleLoaded()) {
      setDevelopmentHighlight(map, highlightDevelopmentId);
    }
  }, [highlightDevelopmentId, developments]);

  // Card hover <-> map highlight (docs/design/05: the link between a card and
  // its coordinate must be visible, not implied). Layer tiers are repainted;
  // gem markers toggle a class.
  useEffect(() => {
    highlightRef.current = highlightPoiId;
    for (const [id, el] of poiElements.current) {
      el.classList.toggle('poi-marker--active', id === highlightPoiId);
    }
    const map = mapRef.current;
    if (map && map.isStyleLoaded()) {
      setPoiHighlight(map, highlightPoiId);
    }
  }, [highlightPoiId, pois]);

  // A single named place has no route bounds. Centre it in the visible area
  // between the panel and map controls without moving the camera on map taps.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusPoint) return;
    // The padding is read, not watched: opening a panel changes it, not the place.
    framePlace(map, focusPoint, fitPaddingRef.current, {
      zoom: Math.max(14, map.getZoom()),
      duration: map.loaded() && !prefersReducedMotion() ? CAMERA.easeFocus.duration : 0,
    });
  }, [focusPoint]);

  // Keep the preview cursor and its waypoint badges on the same lifecycle.
  const preview = overviewRoutes?.length === 1 ? overviewRoutes[0]?.geometry : undefined;
  useEffect(() => {
    const map = mapRef.current;
    // Over terrain each HTML marker reads the depth buffer back on every camera
    // step, which stalls the GPU. The flight draws the same stops itself.
    if (!map || overviewFlight) {
      return;
    }
    const markers = waypoints.map((w, i) => {
      const el = document.createElement('div');
      el.className = `waypoint waypoint--${i === 0 ? 'start' : 'end'}`;
      el.textContent = String.fromCharCode(65 + i);
      return new maplibregl.Marker({ element: el }).setLngLat([w.lng, w.lat]).addTo(map);
    });
    const stopPlayback =
      preview && overviewCursor
        ? trackPlayback(map, preview, overviewCursor, markers, overviewTelemetry)
        : undefined;
    return () => {
      stopPlayback?.();
      for (const marker of markers) {
        marker.remove();
      }
    };
  }, [waypoints, preview, overviewCursor, overviewTelemetry, overviewFlight]);

  const flying = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !overviewFlight || !preview || !overviewCursor) return;
    let land: (() => void) | undefined;
    flying.current = true;
    const immediate = !styleGate.isOpen();
    const cancel = styleGate.run(() => {
      land = startRouteFlight(map, {
        track: preview,
        telemetry: overviewTelemetry,
        cursor: overviewCursor,
        stops: waypoints,
        immediate,
      });
    });
    return () => {
      cancel();
      land?.();
    };
  }, [overviewFlight, preview, overviewCursor, overviewTelemetry, waypoints, styleGate]);

  // Route rendering + reveal ("transparent gradient tail" - MapLibre has no
  // line-trim-offset; see docs/design/02 section 3).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    const run = () => applyRoute.current(map, true);
    const cancel = styleGate.run(run);
    return () => {
      cancel();
      cancelAnimationFrame(revealFrame.current);
    };
  }, [route, aerial]);

  // Overview routes: the whole candidate set drawn at once.
  //
  // Deliberately NOT cancelled on re-run. The overview array gets a new identity
  // on every hover, so a cleanup that unsubscribed the pending style-ready
  // callback cancelled it before it ever fired - the overlay drew once and then
  // froze. The waiter reads overviewRef instead of a captured value, so letting
  // it survive re-renders cannot apply stale data.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !overviewRoutes) {
      return;
    }
    // Once the source exists, setData needs nothing from the style - so only
    // the very first application has to wait.
    const theme = isDarkBasemap(basemapRef.current) ? 'dark' : 'light';
    if (styleGate.isOpen() && hasOverviewLayers(map)) {
      setOverviewRoutes(map, overviewRoutes, theme);
      return;
    }
    styleGate.run(() =>
      setOverviewRoutes(
        map,
        overviewRef.current ?? [],
        isDarkBasemap(basemapRef.current) ? 'dark' : 'light',
      ),
    );
  }, [overviewRoutes]);

  // Camera fit for the chosen set. Hover never changes the fit key.
  useEffect(() => {
    const map = mapRef.current;
    const routes = overviewRef.current;
    if (!map || overviewFitKey === undefined || !routes || routes.length === 0) {
      return;
    }
    if (overviewFlight) return;
    const landing = flying.current;
    flying.current = false;
    // The profile appearing/disappearing changes the canvas height. Flush the
    // new size before fitting, rather than centring on the old canvas.
    if (map.getCanvas().clientHeight !== map.getContainer().clientHeight)
      map.resize({ plateFit: true });
    frameTracks(map, routes, overviewPadding(map), true, landing);
  }, [overviewFitKey, overviewFlight]);

  // Isochrone overlay: fade-in plus a two-cycle edge pulse (motion scenario B).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    let cancelPulse: (() => void) | undefined;
    const run = () => {
      ensureIsochroneLayers(map);
      if (!isochrone) {
        clearIsochrone(map);
        return;
      }
      cancelPulse = showIsochrone(map, isochrone, prefersReducedMotion());
    };
    styleGate.run(run);
    return () => {
      cancelPulse?.();
    };
  }, [isochrone]);

  // Elevation-ribbon scrub -> marker gliding along the track. Direct follow
  // (no spring): a lag between finger and marker reads as a bug.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    if (!route || scrubProgress === null) {
      scrubMarker.current?.remove();
      scrubMarker.current = null;
      scrubBadge.current = null;
      return;
    }
    const point = pointAtProgress(route.geometry, scrubProgress, routeMetrics.current ?? undefined);
    if (!point) {
      return;
    }
    if (!scrubMarker.current || !scrubBadge.current) {
      const badge = createTelemetryBadge('scrub-marker');
      scrubBadge.current = badge;
      scrubMarker.current = new maplibregl.Marker({
        element: badge.root,
        subpixelPositioning: true,
      })
        .setLngLat(point)
        .addTo(map);
    } else {
      scrubMarker.current.setLngLat(point);
    }
    const sample = telemetryAtProgress(route.profile, scrubProgress);
    if (sample) {
      scrubBadge.current.update(sample);
    } else {
      scrubBadge.current.update({ distanceM: scrubProgress * route.distanceM });
    }
  }, [route, scrubProgress]);

  if (unavailable) {
    return (
      <div className="map-unavailable" role="status" data-testid="city-map-unavailable">
        <p className="map-unavailable__title">Карта недоступна</p>
        <p className="map-unavailable__text">
          Браузер не смог запустить WebGL - без него векторная карта не работает. Включите
          аппаратное ускорение в настройках браузера или откройте сайт на другом устройстве.
          Остальные функции планировщика доступны.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="city-map"
      // MapLibre renders to a bare <canvas> with no semantics. role=application
      // tells assistive tech to forward arrow/zoom keys to the map (MapLibre
      // enables keyboard pan/zoom by default) instead of intercepting them.
      role="application"
      aria-label="Интерактивная карта Большого Сочи: маршруты и места"
      style={{ width: '100%', height: '100%' }}
    />
  );
}
