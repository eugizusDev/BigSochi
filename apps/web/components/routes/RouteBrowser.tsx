'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { BasemapId, ComputedRoute, LngLat, TravelMode } from '@bigsochi/domain';
import { BASEMAPS } from '@bigsochi/domain';
import type { OverviewRoute } from '@bigsochi/ui';
import { MapView } from '../MapView';
import { encodeRouteState } from '../../lib/routeUrlState';
import type { StarterRoute } from '../../lib/starterRoutes';
import {
  deriveDifficulty,
  overviewColor,
  formatDistanceKm,
  formatDuration,
  DIFFICULTY_LABEL,
  DIFFICULTY_ORDER,
  MODE_LABEL,
  MODE_ORDER,
  type Difficulty,
} from '../../lib/routeDifficulty';

// Serialisable mirror of computeStarterRoutes' output. The server component
// hands these across the RSC boundary, so every field must be plain JSON -
// hence `route` is the already-computed ComputedRoute, not a promise or a
// query key the client would have to resolve again.
export type BrowserRoute = {
  readonly starter: StarterRoute;
  readonly route: ComputedRoute | null;
};

type Props = {
  readonly tilesUrl: string;
  readonly routes: readonly BrowserRoute[];
};

// --- Filter model -----------------------------------------------------------
//
// null means "no filter" rather than "all values selected". The distinction
// matters for the reset affordance: a chip row where everything is lit looks
// identical to one where nothing is, and only one of those should show "сбросить".

type Filters = {
  readonly mode: TravelMode | null;
  readonly difficulty: Difficulty | null;
};

const NO_FILTERS: Filters = { mode: null, difficulty: null };

function matches(entry: EnrichedRoute, filters: Filters): boolean {
  if (filters.mode !== null && entry.starter.mode !== filters.mode) {
    return false;
  }
  // A route whose geometry failed to compute has no difficulty. Filtering by
  // difficulty therefore hides it - correct, because the filter is a claim
  // about a number we do not have.
  if (filters.difficulty !== null && entry.difficulty !== filters.difficulty) {
    return false;
  }
  return true;
}

type EnrichedRoute = BrowserRoute & {
  readonly color: string;
  readonly difficulty: Difficulty | null;
};

// --- Sub-components ---------------------------------------------------------

function RouteStats({ route }: { readonly route: ComputedRoute }) {
  return (
    <dl className="rb-metrics__values">
      <div className="rb-metric">
        <dt>Дистанция</dt>
        <dd>
          {formatDistanceKm(route.distanceM)}
          <span className="rb-unit"> км</span>
        </dd>
      </div>
      <div className="rb-metric">
        <dt>Время</dt>
        <dd>{formatDuration(route.durationS)}</dd>
      </div>
      <div className="rb-metric">
        <dt>Набор</dt>
        <dd>
          {Math.round(route.ascentM)}
          <span className="rb-unit"> м</span>
        </dd>
      </div>
    </dl>
  );
}

type RouteRowProps = {
  readonly entry: EnrichedRoute;
  readonly isActive: boolean;
  readonly onSelect: () => void;
  readonly onHover: (slug: string | null) => void;
};

function RouteRow({ entry, isActive, onSelect, onHover }: RouteRowProps) {
  const { starter, route, difficulty, color } = entry;
  const detailsId = `rb-details-${starter.slug}`;

  const plannerHref =
    '/plan?' +
    encodeRouteState({ points: starter.points as LngLat[], mode: starter.mode });

  // Structure follows the WAI-ARIA disclosure pattern: the <li> is the card, a
  // heading wraps the toggle button, and the revealed content is a SIBLING of
  // the button. Nesting the planner <Link> inside the button would be invalid
  // HTML - the parser hoists the anchor out, so React's DOM and the browser's
  // diverge and the control loses its accessible name.
  return (
    <li
      className={`rb-row${isActive ? ' rb-row--active' : ''}`}
      style={{ '--route-color': color } as React.CSSProperties}
      onMouseEnter={() => onHover(starter.slug)}
      onMouseLeave={() => onHover(null)}
    >
      <h2 className="rb-row__heading">
        <button
          type="button"
          className="rb-row__select"
          onClick={onSelect}
          aria-expanded={isActive}
          aria-controls={detailsId}
        >
          {/* The swatch is what ties this card to its line on the map. Without
              it, fifteen coloured lines and fifteen cards share no visual key. */}
          <span className="rb-row__swatch" aria-hidden="true" />
          <span className="rb-row__title">{starter.title}</span>
          <span className="rb-mode-chip">{MODE_LABEL[starter.mode]}</span>
        </button>
      </h2>

      {route && difficulty && (
        <div className="rb-row__glance">
          <span className={`rb-badge rb-badge--${difficulty}`}>
            {DIFFICULTY_LABEL[difficulty]}
          </span>
          <span className="rb-glance-stat">{formatDistanceKm(route.distanceM)} км</span>
          <span className="rb-glance-stat">{formatDuration(route.durationS)}</span>
          <span className="rb-glance-stat">↗ {Math.round(route.ascentM)} м</span>
        </div>
      )}

      <p className="rb-row__summary">{starter.summary}</p>

      <div id={detailsId} hidden={!isActive}>
        {isActive && (
          <>
            {route ? (
              <div className="rb-row__metrics">
                <RouteStats route={route} />
              </div>
            ) : (
              <p className="rb-error" role="status">
                Параметры маршрута не рассчитаны - движок был недоступен при сборке
                страницы.
              </p>
            )}

            <div className="rb-row__actions">
              <Link href={plannerHref} className="rb-btn-planner">
                Открыть в планировщике
              </Link>
            </div>
          </>
        )}
      </div>
    </li>
  );
}

// --- Main component ---------------------------------------------------------

export function RouteBrowser({ tilesUrl, routes }: Props) {
  const [activeSlug, setActiveSlug] = useState<string>(
    () => routes[0]?.starter.slug ?? '',
  );
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [basemap, setBasemap] = useState<BasemapId>('schematic');

  // Colour is assigned over the FULL list, not the filtered one, so a route
  // keeps its colour when filters change. Recolouring on filter would make the
  // map look like a different set of routes appeared.
  const enriched = useMemo<EnrichedRoute[]>(
    () =>
      routes.map((r, i) => ({
        ...r,
        color: overviewColor(i),
        difficulty: r.route ? deriveDifficulty(r.route) : null,
      })),
    [routes],
  );

  const visible = useMemo(
    () => enriched.filter((e) => matches(e, filters)),
    [enriched, filters],
  );

  // A filter can hide whatever was selected. Falling back to the first visible
  // route keeps exactly one route emphasised at all times; without this the
  // selection silently points at a hidden card and the map highlights nothing,
  // which reads as "the filter broke the map".
  const activeSlugInView = visible.some((e) => e.starter.slug === activeSlug)
    ? activeSlug
    : (visible[0]?.starter.slug ?? '');

  // Emphasis follows the pointer when hovering a card, and falls back to the
  // selection otherwise - the komoot behaviour where the list and the map are
  // one control with two surfaces.
  const emphasisSlug = hoveredSlug ?? activeSlugInView;

  const overviewRoutes = useMemo<OverviewRoute[]>(
    () =>
      visible
        .filter((e): e is EnrichedRoute & { route: ComputedRoute } => e.route !== null)
        .map((e) => ({
          id: e.starter.slug,
          geometry: e.route.geometry,
          color: e.color,
          isActive: e.starter.slug === emphasisSlug,
        })),
    [visible, emphasisSlug],
  );

  // Refit only when the visible SET changes, never on hover or selection.
  // Keyed by slugs so a filter change refits and a hover does not.
  const fitKey = useMemo(
    () => visible.map((e) => e.starter.slug).join('|'),
    [visible],
  );

  const activeEntry = visible.find((e) => e.starter.slug === activeSlugInView);
  const hasFilters = filters.mode !== null || filters.difficulty !== null;

  const toggleMode = (mode: TravelMode) =>
    setFilters((f) => ({ ...f, mode: f.mode === mode ? null : mode }));
  const toggleDifficulty = (d: Difficulty) =>
    setFilters((f) => ({ ...f, difficulty: f.difficulty === d ? null : d }));

  return (
    <div className="rb-layout">
      <div className="rb-side">
        <div className="rb-filters">
          <div className="rb-filtergroup" role="group" aria-label="Способ передвижения">
            {MODE_ORDER.map((mode) => (
              <button
                key={mode}
                type="button"
                className={`rb-chip${filters.mode === mode ? ' rb-chip--on' : ''}`}
                aria-pressed={filters.mode === mode}
                onClick={() => toggleMode(mode)}
              >
                {MODE_LABEL[mode]}
              </button>
            ))}
          </div>
          <div className="rb-filtergroup" role="group" aria-label="Сложность">
            {DIFFICULTY_ORDER.map((d) => (
              <button
                key={d}
                type="button"
                className={`rb-chip${filters.difficulty === d ? ' rb-chip--on' : ''}`}
                aria-pressed={filters.difficulty === d}
                onClick={() => toggleDifficulty(d)}
              >
                {DIFFICULTY_LABEL[d]}
              </button>
            ))}
          </div>
        </div>

        <p className="rb-count" aria-live="polite">
          {visible.length} из {enriched.length}
          {hasFilters && (
            <button
              type="button"
              className="rb-reset"
              onClick={() => setFilters(NO_FILTERS)}
            >
              Сбросить
            </button>
          )}
        </p>

        <nav className="rb-list" aria-label="Каталог маршрутов">
          {visible.length === 0 ? (
            <p className="rb-empty">
              Под выбранные условия не подходит ни один маршрут. Снимите один из
              фильтров.
            </p>
          ) : (
            <ul className="rb-list__ul">
              {visible.map((entry) => (
                <RouteRow
                  key={entry.starter.slug}
                  entry={entry}
                  isActive={entry.starter.slug === activeSlugInView}
                  onSelect={() => setActiveSlug(entry.starter.slug)}
                  onHover={setHoveredSlug}
                />
              ))}
            </ul>
          )}
        </nav>
      </div>

      <div className="rb-map-wrap">
        <MapView
          pois={[]}
          tilesUrl={tilesUrl}
          basemap={basemap}
          overviewRoutes={overviewRoutes}
          onSelectOverviewRoute={setActiveSlug}
          overviewFitKey={fitKey}
          waypoints={activeEntry ? (activeEntry.starter.points as LngLat[]) : []}
        />

        <div className="rb-layerswitch" role="radiogroup" aria-label="Слой карты">
          {BASEMAPS.map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={basemap === b.id}
              title={b.hint}
              className={`rb-layerbtn${basemap === b.id ? ' rb-layerbtn--on' : ''}`}
              onClick={() => setBasemap(b.id)}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
