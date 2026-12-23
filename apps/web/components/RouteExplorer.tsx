'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  isDarkBasemap,
  type LngLat,
  type TravelMode,
  type ComputedRoute,
  type Poi,
  type BasemapId,
  type Isochrone,
  type Waypoint,
  type GemSuggestion,
  type DevelopmentWithDeveloper,
} from '@bigsochi/domain';
import {
  ElevationRibbon,
  AnimatedNumber,
  WaypointList,
  PlaceSearch,
  HighlightSuggestions,
  MAP_CONTENT_REGISTRY,
  MOTION,
} from '@bigsochi/ui';
import { useReliefTools } from '../lib/useReliefTools';
import { useSunTools } from '../lib/useSunTools';
import { useWaypointHistory } from '../lib/useWaypointHistory';
import { encodeRouteState, decodeRouteState } from '../lib/routeUrlState';
import { formatDistanceKm, formatDuration } from '../lib/routeDifficulty';
import { airPath, elevation, flightSeconds, insideRegion, readTerrain } from '../lib/airway';
import { MapView } from './MapView';
import { MapControls } from './MapControls';
import { ReliefTools } from './ReliefTools';
import { SectionPanel } from './SectionPanel';
import { SunPanel } from './SunPanel';
import { PlannerPanel, plannerPeekTop, plannerSheetTop } from './PlannerPanel';
import { RouteBriefing } from './RouteBriefing';
import { OfflineRoutes } from './OfflineRoutes';
import type { SavedRoutePack } from '../lib/offlineRoutes';

const routeKey = (points: readonly LngLat[], mode: TravelMode, air: boolean) =>
  ['route', points, mode, air] as const;
function observeNetwork(update: () => void) {
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  return () => {
    window.removeEventListener('online', update);
    window.removeEventListener('offline', update);
  };
}

const MODES: { value: TravelMode; label: string }[] = [
  { value: 'foot', label: 'Пешком' },
  { value: 'bike', label: 'Вело' },
  { value: 'car', label: 'Авто' },
];

const ADDRESS_DELAY_MS = 160;

// Reachability budgets offered in the UI, in minutes (docs/design/02 s.5).
const ISO_MINUTES = [15, 30, 60] as const;
const BASE_LAYERS = [
  ['roads', 'Дороги и тропы'],
  ['rivers', 'Реки и озёра'],
  ['buildings', 'Здания при приближении'],
  ['labels', 'Названия мест'],
  ['relief', 'Тени рельефа'],
] as const;

const SCENIC = [
  { point: { lng: 39.721, lat: 43.5789 }, label: 'Морской вокзал' },
  { point: { lng: 39.84354, lat: 43.55028 }, label: 'Большой Ахун' },
  { point: { lng: 40.2065, lat: 43.6797 }, label: 'Красная Поляна' },
];

async function flyover(points: readonly LngLat[], mode: TravelMode): Promise<ComputedRoute> {
  if (!points.every(insideRegion)) throw new Error('outside_dem');
  const { coordinates, distanceM, metres } = airPath(points);
  if (distanceM < 1) throw new Error('same_point');
  const { grid, heights } = await readTerrain('/polet/');
  let ascentM = 0,
    descentM = 0,
    last = 0;
  const profile = coordinates.map((xy, i) => {
    const height = elevation(grid, heights, xy);
    if (i > 0) {
      ascentM += Math.max(0, height - last);
      descentM += Math.max(0, last - height);
    }
    last = height;
    const at = metres[i] ?? 0;
    return { progress: at / distanceM, distanceM: at, elevationM: height };
  });
  return {
    mode,
    geometry: { type: 'LineString', coordinates },
    profile,
    distanceM,
    durationS: flightSeconds(distanceM),
    ascentM,
    descentM,
  };
}

type FitPad = {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
};

// Desktop: pad away from the floating glass panel on the left and the elevation
// dock on the bottom. Left = panel (340) + offset (16) + shadow bleed (~44).
const DESKTOP_FIT_PADDING: FitPad = { top: 138, right: 198, bottom: 188, left: 400 };

/** The sun panel stands on the folded sheet of a phone, or on the profile. */
const SUN_PANEL_PX = { phone: 200, desktop: 108 } as const;

function plannerInsets(sunny: boolean): FitPad {
  const pad = panelInsets();
  // A phone on its side has no height left to give: a route squeezed above the
  // panel would shrink to a dot.
  const flat = window.matchMedia('(min-width: 781px) and (max-height: 525px)').matches;
  if (!sunny || flat) return pad;
  if (!window.matchMedia('(max-width: 780px)').matches) {
    return { ...pad, bottom: pad.bottom + SUN_PANEL_PX.desktop };
  }
  const h = window.innerHeight;
  return { ...pad, top: 128, bottom: Math.round(h - plannerPeekTop(h)) + SUN_PANEL_PX.phone };
}

function panelInsets(): FitPad {
  const h = window.innerHeight;
  // The geolocation control ends 40px from the right edge. Allow for the
  // whole waypoint circle and a gap, not just its centre.
  if (window.matchMedia('(max-width: 780px)').matches) {
    return { top: 86, right: 60, bottom: Math.round(h - plannerSheetTop(h)) + 28, left: 28 };
  }
  // Compact layouts move the development switch into the panel and, on
  // short landscape screens, remove the floating elevation dock.
  if (window.matchMedia('(max-width: 1040px), (max-height: 525px)').matches) {
    return { ...DESKTOP_FIT_PADDING, right: 60, left: 382, bottom: h <= 525 ? 52 : 188 };
  }
  if (window.matchMedia('(min-width: 1180px) and (min-height: 620px)').matches) {
    return { ...DESKTOP_FIT_PADDING, right: 296 };
  }
  return DESKTOP_FIT_PADDING;
}

const panelMotion = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: MOTION.duration.normal, ease: MOTION.ease.out },
};

async function fetchRoute(points: readonly LngLat[], mode: TravelMode): Promise<ComputedRoute> {
  const res = await fetch('/api/routing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ points, mode }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? 'route_failed');
  }
  const body = (await res.json()) as { route: ComputedRoute };
  return body.route;
}

async function fetchIsochrone(
  center: LngLat,
  minutes: number,
  mode: TravelMode,
): Promise<Isochrone> {
  const res = await fetch('/api/isochrone', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ center, timeLimitS: minutes * 60, mode }),
  });
  if (!res.ok) {
    throw new Error('isochrone_failed');
  }
  const body = (await res.json()) as { isochrone: Isochrone };
  return body.isochrone;
}

async function fetchHighlights(
  waypoints: readonly LngLat[],
  mode: TravelMode,
  excludePoiIds: readonly string[],
): Promise<GemSuggestion[]> {
  const res = await fetch('/api/highlights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ waypoints, mode, excludePoiIds }),
  });
  if (!res.ok) {
    throw new Error('highlights_failed');
  }
  const body = (await res.json()) as { suggestions: GemSuggestion[] };
  return body.suggestions;
}

const errorMessage = (error: unknown): string => {
  const code = error instanceof Error ? error.message : '';
  if (code === 'outside_dem') return 'Для полёта выберите точки в пределах рельефа Большого Сочи';
  if (code === 'same_point') return 'Выберите две разные точки';
  return code === 'no_route'
    ? 'Маршрут не найден - выберите точки ближе к дорогам и тропам'
    : 'Сервис маршрутов недоступен, попробуйте ещё раз';
};

export type RouteExplorerProps = {
  readonly pois: Poi[];
  readonly tilesUrl: string;
  // Developments overlay, off by default. The planner's job is routing between
  // places; new-build projects are a separate concern the user opts into, so
  // they must never compete with POIs for attention unasked.
  readonly developments?: readonly DevelopmentWithDeveloper[];
  // False when the POI catalogue query failed. The planner keeps working
  // (routing + tiles are independent), but we surface a subtle notice so a
  // silent degraded state does not read as "everything is fine".
  readonly catalogAvailable?: boolean;
};

export function RouteExplorer({
  pois: initialPois,
  tilesUrl,
  developments = [],
  catalogAvailable = true,
}: RouteExplorerProps) {
  const plan = useWaypointHistory();
  const client = useQueryClient();
  const online = useSyncExternalStore(
    observeNetwork,
    () => navigator.onLine,
    () => true,
  );
  const catalog = useQuery({
    queryKey: ['planner-catalog'],
    networkMode: 'offlineFirst',
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/pois', { signal });
      if (!response.ok) throw new Error('catalog_unavailable');
      const data: { pois: Poi[] } = await response.json();
      return data.pois;
    },
    staleTime: 300_000,
  });
  // Keep the twelve featured DOM pins; the rest still participate in the
  // filtered, clustered GPU layer, with all coordinates and descriptions.
  const pois = useMemo(() => {
    let featured = 0;
    return (catalog.data ?? initialPois).map((p): Poi =>
      p.tier === 'gem' && ++featured > 12 ? { ...p, tier: 'standard' } : p,
    );
  }, [catalog.data, initialPois]);
  const [mode, setMode] = useState<TravelMode>('foot');
  const [air, setAir] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [groups, setGroups] = useState(() => MAP_CONTENT_REGISTRY.map((g) => g.id));
  const categories = useMemo(
    () => MAP_CONTENT_REGISTRY.filter((g) => groups.includes(g.id)).flatMap((g) => g.categories),
    [groups],
  );
  const [scrub, setScrub] = useState<number | null>(null);
  // POI hover-highlight used to be driven by the PoiGrid below the map. The
  // grid is now owned by /places, so the planner has no hover source. Left as
  // null; can be re-wired from WaypointList hover if that becomes valuable.
  const [basemap, setBasemap] = useState<BasemapId>('schematic');
  const [playing, setPlaying] = useState(false);
  const [briefingCollapsed, setBriefingCollapsed] = useState(false);
  const [isoMinutes, setIsoMinutes] = useState<number | null>(null);
  // Waypoints carry coordinates, not POI ids, so accepted gems are tracked here
  // to keep them out of later suggestion rounds.
  const [acceptedGemIds, setAcceptedGemIds] = useState<readonly string[]>([]);
  // Responsive fitPadding so route framing follows the mode of the planner
  // (desktop card vs mobile bottom-sheet). Initial value covers SSR + first
  // paint on desktop; the effect below corrects on mount and any resize.
  const [fitPadding, setFitPadding] = useState<FitPad>(DESKTOP_FIT_PADDING);
  const [region, setRegion] = useState(false);
  const changeRegion = useCallback((active: boolean): FitPad => {
    setRegion(active);
    const height = window.innerHeight;
    if (window.matchMedia('(max-width: 780px)').matches) {
      return {
        top: 82,
        right: 50,
        bottom: Math.ceil(height - plannerPeekTop(height)) + 20,
        left: 22,
      };
    }
    if (height <= 525) return { top: 24, right: 314, bottom: 46, left: 30 };
    return { top: 98, right: 64, bottom: 82, left: 380 };
  }, []);
  const [showDevelopments, setShowDevelopments] = useState(false);
  const relief = useReliefTools();
  const cutting = relief.view.section;
  const sunny = relief.view.sun !== null;

  useEffect(() => {
    const update = () => setFitPadding(plannerInsets(sunny));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [sunny]);

  const points = useMemo(() => plan.waypoints.map((w) => w.point), [plan.waypoints]);
  const flightQuery = new URLSearchParams(encodeRouteState({ points, mode }));
  if (air) flightQuery.set('air', '1');
  if (hidden.length) flightQuery.set('hide', hidden.join(','));
  flightQuery.set('surface', basemap);
  if (plan.waypoints.some((w) => w.label)) {
    for (const w of plan.waypoints) flightQuery.append('label', w.label?.slice(0, 70) ?? '');
  }
  // The game reads the same link but has its own relief, so these stay out of it.
  const query = [flightQuery, new URLSearchParams(relief.query)]
    .map(String)
    .filter(Boolean)
    .join('&');
  const origin = points[0] ?? null;

  // Restore a shared plan AFTER mount rather than during render: seeding state
  // from window.location on the first render would not match the server output
  // and React would report a hydration mismatch.
  const hydratedRef = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setAir(params.get('air') === '1');
    const off = params.get('hide')?.split(',') ?? [];
    setHidden(BASE_LAYERS.filter(([k]) => off.includes(k)).map(([k]) => k));
    const surface = params.get('surface');
    if (surface === 'hud') setBasemap('hud');
    else if (navigator.onLine && (surface === 'satellite' || surface === 'terrain'))
      setBasemap(surface);
    const shared = decodeRouteState(window.location.search);
    if (shared) {
      const labels = params.getAll('label');
      plan.hydrate(
        shared.points.map((point, i) => ({ point, label: labels[i]?.slice(0, 70) || null })),
      );
      setMode(shared.mode);
    }
    hydratedRef.current = true;
    // Mount-only: later URL edits are ours, and re-reading them would fight the
    // writer effect below.
  }, []);

  // Mirror the plan into the URL so it can be shared. replaceState instead of
  // router.replace: every stop added would otherwise push a Next navigation and
  // a history entry, making the back button walk the edit log.
  useEffect(() => {
    if (!hydratedRef.current) {
      return;
    }
    // Safari allows 100 calls per 30 seconds, and the time slider makes more.
    const timer = window.setTimeout(
      () => window.history.replaceState(null, '', `${window.location.pathname}?${query}`),
      ADDRESS_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [query]);

  // TanStack Query rather than fetch-in-effect: it dedupes, aborts superseded
  // requests and owns the loading/error state, which a hand-rolled effect
  // reliably gets wrong.
  const routeQuery = useQuery({
    queryKey: routeKey(points, mode, air),
    queryFn: () => (air ? flyover(points, mode) : fetchRoute(points, mode)),
    enabled: online && points.length >= 2,
    retry: false,
  });

  const isoQuery = useQuery({
    queryKey: ['isochrone', origin, isoMinutes, mode],
    queryFn: () => fetchIsochrone(origin as LngLat, isoMinutes as number, mode),
    enabled: online && !air && origin !== null && isoMinutes !== null,
    retry: false,
  });

  // Gem suggestions depend on the plan, not on the computed route object, so
  // the key stays stable while the route query refetches. acceptedGemIds is in
  // the key so an accepted gem stops being re-suggested.
  const highlightsQuery = useQuery({
    queryKey: ['highlights', points, mode, acceptedGemIds],
    queryFn: () => fetchHighlights(points, mode, acceptedGemIds),
    enabled: online && !air && points.length >= 2,
    retry: false,
  });

  const route = points.length >= 2 ? (routeQuery.data ?? null) : null;
  const hasProfile = route !== null && route.profile.length > 1;
  // A flight passes above the shade.
  const walked = air ? null : route;
  const sun = useSunTools(relief.view.sun, relief.setSun, walked);
  const isochrone = air || isoMinutes === null ? null : (isoQuery.data ?? null);
  const isHud = isDarkBasemap(basemap);
  const activeModeLabel = air ? 'Полёт' : (MODES.find((m) => m.value === mode)?.label ?? 'Пешком');

  useEffect(() => {
    if (!route) {
      setPlaying(false);
      setScrub(null);
    }
  }, [route]);

  const addPoint = useCallback(
    (point: LngLat, label: string | null) => {
      setPlaying(false);
      setScrub(null);
      if (plan.waypoints.length >= 10) return;
      plan.add(point, label);
    },
    [plan],
  );

  const handleSelectPoi = useCallback(
    (poiId: string) => {
      const poi = pois.find((p) => p.id === poiId);
      if (!poi) {
        return;
      }
      const [lng, lat] = poi.location.coordinates;
      addPoint({ lng, lat }, poi.name);
    },
    [pois, addPoint],
  );

  const addSuggestion = useCallback(
    (s: GemSuggestion) => {
      const [lng, lat] = s.poi.location.coordinates;
      plan.insertAt(s.insertIndex, { lng, lat }, s.poi.name);
      setAcceptedGemIds((prev) => (prev.includes(s.poi.id) ? prev : [...prev, s.poi.id]));
    },
    [plan],
  );

  const reset = useCallback(() => {
    setPlaying(false);
    setScrub(null);
    setIsoMinutes(null);
    setAcceptedGemIds([]);
    plan.clear();
  }, [plan]);

  const hint =
    !online && points.length >= 2
      ? 'Для нового расчёта нужна сеть. Сохранённые маршруты можно открыть ниже.'
      : air && points.length === 0
        ? 'Укажите старт и маяки. Беркут пролетит над ними по плавной дуге.'
        : plan.waypoints.length === 0
          ? 'Укажите старт на карте или найдите место по названию.'
          : 'Добавьте следующую точку';

  // Wire OfflineRoutes: loading a saved pack replaces the current plan and
  // switches to the pack's travel mode. Reset scrub/isochrone so stale
  // overlays from the previous plan do not linger.
  const loadOfflinePack = useCallback(
    (pack: SavedRoutePack) => {
      // IndexedDB holds the actual line and profile, not only the stops. The
      // disabled offline query can read them synchronously under its exact key.
      client.setQueryData(
        routeKey(
          pack.waypoints.map((w) => w.point),
          pack.mode,
          false,
        ),
        pack.computed,
      );
      setPlaying(false);
      setScrub(null);
      setIsoMinutes(null);
      setAcceptedGemIds([]);
      plan.hydrate(pack.waypoints.map((w) => ({ point: w.point, label: w.label })));
      setMode(pack.mode);
      setAir(false);
    },
    [client, plan],
  );

  return (
    <section
      className="stage stage--wide"
      data-region={region}
      data-basemap={basemap}
      data-hud={isHud ? 'true' : 'false'}
      data-section={cutting}
      data-sun={sunny}
      aria-label="Карта и конструктор маршрута"
    >
      <div className="stage__map">
        <MapView
          onRegionChange={changeRegion}
          pois={pois}
          tilesUrl={tilesUrl}
          basemap={basemap}
          route={route}
          waypoints={points}
          focusPoint={
            plan.waypoints.length === 1 && plan.waypoints[0]?.label ? points[0] : undefined
          }
          onClickPoint={(p) => (cutting ? relief.moveNearest(p) : addPoint(p, null))}
          onSelectPoi={handleSelectPoi}
          highlightPoiId={null}
          scrubProgress={scrub}
          isochrone={isochrone}
          visibleCategories={categories}
          aerial={air}
          hiddenLayers={hidden}
          developments={developments}
          showDevelopments={showDevelopments}
          onSelectDevelopment={(slug) => {
            window.open(`/developments#${slug}`, '_blank', 'noopener,noreferrer');
          }}
          fitPadding={fitPadding}
          relief={relief.view}
          onCutChange={relief.setCut}
          onSunState={sun.onMapState}
        />
      </div>

      <MapControls
        basemap={basemap}
        onBasemapChange={setBasemap}
        tilesUrl={tilesUrl}
        online={online}
      >
        <ReliefTools
          basemap={basemap}
          tilt={relief.view.tilt}
          contours={relief.view.contours}
          section={cutting}
          sun={sunny}
          onTilt={relief.setTilt}
          onContours={relief.setContours}
          onSection={relief.toggleSection}
          onSun={sun.toggle}
        />
        {developments.length > 0 && (
          <button
            type="button"
            className={`dev-layer-toggle${showDevelopments ? ' dev-layer-toggle--on' : ''}`}
            aria-pressed={showDevelopments}
            onClick={() => setShowDevelopments((v) => !v)}
            title="Показать новостройки и застройщиков на карте"
          >
            <span className="dev-layer-toggle__dot" aria-hidden="true" />
            Новостройки
            <span className="dev-layer-toggle__count">{developments.length}</span>
          </button>
        )}
      </MapControls>

      <div className="hud-top-bar" aria-hidden={region}>
        <div className="hud-top-bar__pill">
          <span className="hud-top-bar__dot" aria-hidden="true" />
          <span className="hud-top-bar__title">Контур маршрутов · Сочи</span>
          <span className="hud-top-bar__tag">{activeModeLabel}</span>
          {route && (
            <span className="hud-top-bar__metric">
              {formatDistanceKm(route.distanceM)} км · ↗ {Math.round(route.ascentM)} м
            </span>
          )}
          <button
            type="button"
            className="hud-top-bar__switch"
            onClick={() => setBasemap(basemap === 'hud' ? 'schematic' : 'hud')}
            title={
              basemap === 'hud' ? 'Вернуться к светлой схеме' : 'Включить тёмный тактический HUD'
            }
          >
            {basemap === 'hud' ? 'Схема' : 'HUD'}
          </button>
        </div>
      </div>

      {hasProfile && !region && (
        <RouteBriefing
          route={route}
          collapsed={briefingCollapsed}
          playing={playing}
          onToggleCollapse={() => setBriefingCollapsed((v) => !v)}
          onSeekPeak={(progress) => {
            setPlaying(false);
            setScrub(progress);
          }}
          onTogglePlay={() => setPlaying((p) => !p)}
        />
      )}

      <PlannerPanel overview={region || cutting || sunny}>
        <PlaceSearch onSelect={(r) => addPoint(r.point, r.name)} />

        <div className="panel__modes" role="radiogroup" aria-label="Способ передвижения">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={!air && mode === m.value}
              className={`mode${!air && mode === m.value ? ' mode--active' : ''}`}
              onClick={() => {
                setAir(false);
                setMode(m.value);
              }}
            >
              {!air && mode === m.value && (
                <motion.span
                  layoutId="mode-pill"
                  className="mode__pill"
                  transition={MOTION.spring.micro}
                />
              )}
              <span className="mode__label">{m.label}</span>
            </button>
          ))}
          <button
            type="button"
            className={`mode${air ? ' mode--active' : ''}`}
            role="radio"
            aria-checked={air}
            onClick={() => {
              setScrub(null);
              setAir(true);
            }}
          >
            {air && (
              <motion.span
                layoutId="mode-pill"
                className="mode__pill"
                transition={MOTION.spring.micro}
              />
            )}
            <span className="mode__label">Полёт</span>
          </button>
        </div>

        {route && points.every(insideRegion) && (
          <a className="eagle-action" href={`/polet/?${flightQuery}`}>
            <svg
              width="26"
              height="19"
              viewBox="0 0 34 22"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              aria-hidden="true"
            >
              <path d="M1 4Q13 5 17 15Q22 5 33 4M8 13L17 19L26 13" />
            </svg>
            {air ? 'Лететь с беркутом' : 'Пролететь над маршрутом'}
          </a>
        )}
        {points.length === 0 && (
          <button
            className="eagle-action"
            type="button"
            onClick={() => {
              setAir(true);
              plan.hydrate(SCENIC);
            }}
          >
            Полёт: порт → Ахун → Поляна
          </button>
        )}
        {points.length >= 10 && (
          <small role="status">10 точек — максимум для одного маршрута.</small>
        )}
        {plan.waypoints.length > 0 && (
          <WaypointList
            waypoints={plan.waypoints as Waypoint[]}
            onReorder={plan.reorder}
            onRemove={plan.remove}
            onReverse={plan.reverse}
            canReverse={plan.waypoints.length > 1}
          />
        )}

        <AnimatePresence mode="wait" initial={false}>
          {route ? (
            <motion.dl key="metrics" className="metrics" {...panelMotion}>
              <div>
                <dt>Дистанция</dt>
                <dd>
                  <AnimatedNumber
                    value={route.distanceM / 1000}
                    format={(n) => n.toFixed(1).replace('.', ',')}
                  />
                  <span className="metrics__unit">км</span>
                </dd>
              </div>
              <div>
                <dt>{air ? 'Пролёт' : 'Время'}</dt>
                <dd>
                  {air ? (
                    <>
                      <AnimatedNumber value={route.durationS} />
                      <span className="metrics__unit">с</span>
                    </>
                  ) : (
                    <AnimatedNumber
                      className="metrics__travel"
                      value={route.durationS}
                      format={formatDuration}
                    />
                  )}
                </dd>
              </div>
              <div>
                <dt>{air ? 'Подъём рельефа' : 'Набор'}</dt>
                <dd className="metrics__up">
                  <AnimatedNumber value={route.ascentM} />
                  <span className="metrics__unit">м</span>
                </dd>
              </div>
              <div>
                <dt>{air ? 'Спуск рельефа' : 'Спуск'}</dt>
                <dd>
                  <AnimatedNumber value={route.descentM} />
                  <span className="metrics__unit">м</span>
                </dd>
              </div>
            </motion.dl>
          ) : (
            <motion.p
              key={routeQuery.isError ? 'error' : routeQuery.isFetching ? 'loading' : 'hint'}
              className={routeQuery.isError ? 'panel__error' : 'panel__hint'}
              role={routeQuery.isError ? 'alert' : 'status'}
              {...panelMotion}
            >
              {routeQuery.isError ? (
                errorMessage(routeQuery.error)
              ) : routeQuery.isFetching ? (
                <span className="panel__loading">
                  <span className="panel__spinner" aria-hidden="true" />
                  Строим маршрут
                </span>
              ) : (
                hint
              )}
            </motion.p>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {!air && origin && (
            <motion.div
              className="reach"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: MOTION.duration.normal, ease: MOTION.ease.out }}
            >
              <span className="reach__label">Успею за</span>
              <div className="reach__chips">
                {ISO_MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={isoMinutes === m}
                    className={`chip${isoMinutes === m ? ' chip--active' : ''}`}
                    onClick={() => setIsoMinutes((cur) => (cur === m ? null : m))}
                  >
                    {m} мин
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="panel__actions">
          <button
            type="button"
            className="panel__action"
            onClick={plan.undo}
            disabled={!plan.canUndo}
            aria-label="Отменить"
            title="Отменить"
          >
            &#x21A9;
          </button>
          <button
            type="button"
            className="panel__action"
            onClick={plan.redo}
            disabled={!plan.canRedo}
            aria-label="Повторить"
            title="Повторить"
          >
            &#x21AA;
          </button>
          <button
            type="button"
            className="panel__reset"
            onClick={reset}
            disabled={plan.waypoints.length === 0}
          >
            Сбросить
          </button>
        </div>

        <details className="eagle-layers">
          <summary>
            Слои карты и места · {groups.length} из {MAP_CONTENT_REGISTRY.length}
          </summary>
          {developments.length > 0 && (
            <label className="mobile-developments">
              <input
                type="checkbox"
                checked={showDevelopments}
                onChange={(e) => setShowDevelopments(e.target.checked)}
              />
              Новостройки · {developments.length}
            </label>
          )}
          {BASE_LAYERS.filter(
            ([k]) => basemap === 'schematic' || (basemap === 'satellite' && k === 'roads'),
          ).map(([k, title]) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={!hidden.includes(k)}
                onChange={(e) =>
                  setHidden(e.target.checked ? hidden.filter((id) => id !== k) : [...hidden, k])
                }
              />
              {title}
            </label>
          ))}
          {MAP_CONTENT_REGISTRY.map((g) => (
            <label key={g.id}>
              <input
                type="checkbox"
                checked={groups.includes(g.id)}
                onChange={(e) =>
                  setGroups(
                    e.target.checked ? [...groups, g.id] : groups.filter((id) => id !== g.id),
                  )
                }
              />
              {g.label}
            </label>
          ))}
        </details>
        {!air && route !== null && points.length < 10 && (
          <HighlightSuggestions
            suggestions={highlightsQuery.data ?? []}
            onAdd={addSuggestion}
            isLoading={highlightsQuery.isFetching}
          />
        )}

        {!air && (
          <OfflineRoutes
            currentMode={mode}
            currentWaypoints={plan.waypoints as Waypoint[]}
            currentRoute={route}
            onLoad={loadOfflinePack}
          />
        )}
      </PlannerPanel>

      <div className="tool-dock">
        {relief.view.sun && (
          <SunPanel
            sun={sun}
            moment={relief.view.sun}
            route={walked}
            onChange={relief.setSun}
            onClose={() => sun.toggle(false)}
          />
        )}
        <AnimatePresence>
          {hasProfile && (
            <motion.div
              className="dock"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={MOTION.spring.sheet}
            >
              <ElevationRibbon
                profile={route.profile}
                onScrub={setScrub}
                playing={playing}
                onPlayingChange={setPlaying}
                externalProgress={scrub}
                light={sun.route?.status === 'ready' ? sun.route.stretches : undefined}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {cutting && (
          <SectionPanel
            cut={relief.view.cut}
            sun={relief.view.sun}
            onSwap={relief.swap}
            onClose={() => relief.toggleSection(false)}
            onCursor={relief.follow}
          />
        )}
      </div>

      {!catalogAvailable && (
        <p className="planner-toast" role="status">
          Каталог мест временно недоступен — карта и маршруты продолжают работать
        </p>
      )}
    </section>
  );
}
