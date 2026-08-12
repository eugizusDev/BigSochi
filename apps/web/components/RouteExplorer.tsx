'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import type {
  LngLat,
  TravelMode,
  ComputedRoute,
  Poi,
  BasemapId,
  Isochrone,
  Waypoint,
  GemSuggestion,
  DevelopmentWithDeveloper,
} from '@bigsochi/domain';
import {
  ElevationRibbon,
  AnimatedNumber,
  WaypointList,
  PlaceSearch,
  HighlightSuggestions,
  MOTION,
} from '@bigsochi/ui';
import { useWaypointHistory } from '../lib/useWaypointHistory';
import { encodeRouteState, decodeRouteState } from '../lib/routeUrlState';
import { MapView } from './MapView';
import { MapControls } from './MapControls';
import { PlannerPanel } from './PlannerPanel';
import { OfflineRoutes } from './OfflineRoutes';

const MODES: { value: TravelMode; label: string }[] = [
  { value: 'foot', label: 'Пешком' },
  { value: 'bike', label: 'Вело' },
  { value: 'car', label: 'Авто' },
];

// Reachability budgets offered in the UI, in minutes (docs/design/02 s.5).
const ISO_MINUTES = [15, 30, 60] as const;

type FitPad = { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };

// Desktop: pad away from the floating glass panel on the left and the elevation
// dock on the bottom. Left = panel (340) + offset (16) + shadow bleed (~44).
const DESKTOP_FIT_PADDING: FitPad = { top: 90, right: 90, bottom: 160, left: 400 };

// Mobile: the bottom-sheet occupies ~55dvh at the HALF snap. If bottom padding
// were left at 160 px, fitBounds would center the route under the sheet and the
// user would see chrome instead of a route. Compute at runtime because dvh is
// not usable inside a MapLibre padding object (which needs plain pixels).
function computeMobileFitPadding(): FitPad {
  const h = typeof window === 'undefined' ? 800 : window.innerHeight;
  // Sheet at HALF sits at 45dvh from the top, so it covers ~55dvh at the bottom.
  // +32px breathing room above its top edge so the route is not glued to it.
  const bottom = Math.round(h * 0.55) + 32;
  return { top: 60, right: 40, bottom, left: 40 };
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
  pois,
  tilesUrl,
  developments = [],
  catalogAvailable = true,
}: RouteExplorerProps) {
  const plan = useWaypointHistory();
  const [mode, setMode] = useState<TravelMode>('foot');
  const [scrub, setScrub] = useState<number | null>(null);
  // POI hover-highlight used to be driven by the PoiGrid below the map. The
  // grid is now owned by /places, so the planner has no hover source. Left as
  // null; can be re-wired from WaypointList hover if that becomes valuable.
  const [basemap, setBasemap] = useState<BasemapId>('schematic');
  const [isoMinutes, setIsoMinutes] = useState<number | null>(null);
  // Waypoints carry coordinates, not POI ids, so accepted gems are tracked here
  // to keep them out of later suggestion rounds.
  const [acceptedGemIds, setAcceptedGemIds] = useState<readonly string[]>([]);
  // Responsive fitPadding so route framing follows the mode of the planner
  // (desktop card vs mobile bottom-sheet). Initial value covers SSR + first
  // paint on desktop; the effect below corrects on mount and any resize.
  const [fitPadding, setFitPadding] = useState<FitPad>(DESKTOP_FIT_PADDING);
  const [showDevelopments, setShowDevelopments] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 780px)');
    const update = () => {
      setFitPadding(mq.matches ? computeMobileFitPadding() : DESKTOP_FIT_PADDING);
    };
    update();
    mq.addEventListener('change', update);
    window.addEventListener('resize', update);
    return () => {
      mq.removeEventListener('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  const points = useMemo(() => plan.waypoints.map((w) => w.point), [plan.waypoints]);
  const origin = points[0] ?? null;

  // Restore a shared plan AFTER mount rather than during render: seeding state
  // from window.location on the first render would not match the server output
  // and React would report a hydration mismatch.
  const hydratedRef = useRef(false);
  useEffect(() => {
    const shared = decodeRouteState(window.location.search);
    if (shared) {
      plan.hydrate(shared.points.map((point) => ({ point, label: null })));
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
    const query = encodeRouteState({ points, mode });
    window.history.replaceState(null, '', `${window.location.pathname}?${query}`);
  }, [points, mode]);

  // TanStack Query rather than fetch-in-effect: it dedupes, aborts superseded
  // requests and owns the loading/error state, which a hand-rolled effect
  // reliably gets wrong.
  const routeQuery = useQuery({
    queryKey: ['route', points, mode],
    queryFn: () => fetchRoute(points, mode),
    enabled: points.length >= 2,
    retry: false,
  });

  const isoQuery = useQuery({
    queryKey: ['isochrone', origin, isoMinutes, mode],
    queryFn: () => fetchIsochrone(origin as LngLat, isoMinutes as number, mode),
    enabled: origin !== null && isoMinutes !== null,
    retry: false,
  });

  // Gem suggestions depend on the plan, not on the computed route object, so
  // the key stays stable while the route query refetches. acceptedGemIds is in
  // the key so an accepted gem stops being re-suggested.
  const highlightsQuery = useQuery({
    queryKey: ['highlights', points, mode, acceptedGemIds],
    queryFn: () => fetchHighlights(points, mode, acceptedGemIds),
    enabled: points.length >= 2,
    retry: false,
  });

  const route = points.length >= 2 ? (routeQuery.data ?? null) : null;
  const hasProfile = route !== null && route.profile.length > 1;
  const isochrone = isoMinutes === null ? null : (isoQuery.data ?? null);

  const addPoint = useCallback(
    (point: LngLat, label: string | null) => {
      setScrub(null);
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
    setScrub(null);
    setIsoMinutes(null);
    setAcceptedGemIds([]);
    plan.clear();
  }, [plan]);

  const hint =
    plan.waypoints.length === 0
      ? 'Кликните точку старта на карте или найдите место'
      : 'Добавьте следующую точку';

  // Wire OfflineRoutes: loading a saved pack replaces the current plan and
  // switches to the pack's travel mode. Reset scrub/isochrone so stale
  // overlays from the previous plan do not linger.
  const loadOfflinePack = useCallback(
    (pack: { readonly waypoints: readonly Waypoint[]; readonly mode: TravelMode }) => {
      setScrub(null);
      setIsoMinutes(null);
      setAcceptedGemIds([]);
      plan.hydrate(pack.waypoints.map((w) => ({ point: w.point, label: w.label })));
      setMode(pack.mode);
    },
    [plan],
  );

  return (
    <section className="stage stage--wide" aria-label="Карта и конструктор маршрута">
      <div className="stage__map">
        <MapView
            pois={pois}
            tilesUrl={tilesUrl}
            basemap={basemap}
            route={route}
            waypoints={points}
            onClickPoint={(p) => addPoint(p, null)}
            onSelectPoi={handleSelectPoi}
            highlightPoiId={null}
            scrubProgress={scrub}
            isochrone={isochrone}
            visibleCategories={undefined}
            developments={developments}
            showDevelopments={showDevelopments}
            onSelectDevelopment={(slug) => {
              window.open(`/developments#${slug}`, '_blank', 'noopener,noreferrer');
            }}
            fitPadding={fitPadding}
          />
        </div>

        <MapControls basemap={basemap} onBasemapChange={setBasemap} tilesUrl={tilesUrl} />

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

        <PlannerPanel>
          <PlaceSearch onSelect={(r) => addPoint(r.point, r.name)} />

          <div className="panel__modes" role="radiogroup" aria-label="Способ передвижения">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={mode === m.value}
                className={`mode${mode === m.value ? ' mode--active' : ''}`}
                onClick={() => setMode(m.value)}
              >
                {mode === m.value && (
                  <motion.span
                    layoutId="mode-pill"
                    className="mode__pill"
                    transition={MOTION.spring.micro}
                  />
                )}
                <span className="mode__label">{m.label}</span>
              </button>
            ))}
          </div>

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
                    <AnimatedNumber value={route.distanceM / 1000} format={(n) => n.toFixed(1)} />
                    <span className="metrics__unit">км</span>
                  </dd>
                </div>
                <div>
                  <dt>Время</dt>
                  <dd>
                    <AnimatedNumber value={route.durationS / 60} />
                    <span className="metrics__unit">мин</span>
                  </dd>
                </div>
                <div>
                  <dt>Набор</dt>
                  <dd className="metrics__up">
                    <AnimatedNumber value={route.ascentM} />
                    <span className="metrics__unit">м</span>
                  </dd>
                </div>
                <div>
                  <dt>Спуск</dt>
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
            {origin && (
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

          {route !== null && (
            <HighlightSuggestions
              suggestions={highlightsQuery.data ?? []}
              onAdd={addSuggestion}
              isLoading={highlightsQuery.isFetching}
            />
          )}

          <OfflineRoutes
            currentMode={mode}
            currentWaypoints={plan.waypoints as Waypoint[]}
            currentRoute={route}
            onLoad={loadOfflinePack}
          />
        </PlannerPanel>

        <AnimatePresence>
          {hasProfile && (
            <motion.div
              className="dock"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={MOTION.spring.sheet}
            >
              <ElevationRibbon profile={route.profile} onScrub={setScrub} />
            </motion.div>
          )}
        </AnimatePresence>

        {!catalogAvailable && (
          <p className="planner-toast" role="status">
            Каталог мест временно недоступен — карта и маршруты продолжают работать
          </p>
        )}
      </section>
  );
}
