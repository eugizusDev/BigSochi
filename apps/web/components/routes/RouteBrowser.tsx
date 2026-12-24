'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue, type MotionValue } from 'motion/react';
import {
  BASEMAPS,
  haversineM,
  isDarkBasemap,
  type BasemapId,
  type TravelMode,
} from '@bigsochi/domain';
import type { OverviewRoute, ReliefView } from '@bigsochi/ui';
import { MapView } from '../MapView';
import { BasemapIcon } from '../BasemapIcon';
import type { StarterRoute } from '../../lib/starterRoutes';
import { routeCaption, type Track } from '../../lib/routePlate';
import { routeHeadline } from '../../lib/routeEditorial';
import {
  deriveDifficulty,
  overviewColor,
  DIFFICULTY_LABEL,
  DIFFICULTY_ORDER,
  MODE_LABEL,
  MODE_ORDER,
  type Difficulty,
} from '../../lib/routeDifficulty';
import { RouteCard, ModeIcon, type Entry, type PageTurn } from './RouteCard';
import { TrailPlayer } from './TrailPlayer';
import { FlightSwitch, TakeOver, useFlightMode } from './FlightControls';
import './route-cards.css';
import './route-flight.css';

export type BrowserRoute = {
  readonly starter: StarterRoute;
  readonly route: Track | null;
};

type Props = {
  readonly tilesUrl: string;
  readonly routes: readonly BrowserRoute[];
};

type Filters = {
  readonly mode: TravelMode | null;
  readonly difficulty: Difficulty | null;
  readonly query: string;
};

const NO_FILTERS: Filters = { mode: null, difficulty: null, query: '' };
const normal = (text: string) => text.toLowerCase().replaceAll('ё', 'е');
const empty: [] = [];
const FLAT: ReliefView = { tilt: false, contours: false, section: false, cut: null, cursor: null, sun: null };
const RAISED: ReliefView = { ...FLAT, tilt: true };

function filterRoutes(routes: readonly Entry[], filters: Filters) {
  const words = normal(filters.query).trim().split(/\s+/);
  return routes.filter((entry) => {
    if (filters.mode && entry.starter.mode !== filters.mode) return false;
    if (filters.difficulty && entry.difficulty !== filters.difficulty) return false;
    const text = normal(`${entry.headline} ${entry.starter.title} ${entry.caption}`);
    return words.every((word) => text.includes(word));
  });
}

function RouteFilters({
  filters,
  count,
  total,
  onChange,
}: {
  filters: Filters;
  count: number;
  total: number;
  onChange: (filters: Filters) => void;
}) {
  const changed = filters.mode || filters.difficulty || filters.query;
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <header className="routes-head">
        <div>
          <p className="brand-tag">Большой Сочи · Маршруты</p>
          <h1 className="brand-title">
            Куда <em>отправиться?</em>
          </h1>
        </div>
        <div className="rb-tools">
          <label className="rb-find">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 6 6" />
            </svg>
            <input
              type="search"
              maxLength={100}
              value={filters.query}
              aria-label="Поиск маршрутов"
              placeholder="Маршрут или место"
              onChange={(event) => onChange({ ...filters, query: event.target.value })}
            />
          </label>
          <button
            type="button"
            className="rb-adjust"
            aria-expanded={expanded}
            aria-controls="route-filters"
            data-filtered={Boolean(changed)}
            onClick={() => setExpanded(!expanded)}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
            >
              <path d="M2 7h4m6 0h10M2 17h10m6 0h4" />
              <circle cx="9" cy="7" r="3" />
              <circle cx="15" cy="17" r="3" />
            </svg>
            <span className="sr-only">Фильтры, маршрутов:</span>
            <span role="status">{count}</span>
          </button>
        </div>
      </header>
      <div id="route-filters" className="rb-filters" data-open={expanded}>
        <div className="rb-filtergroup" role="group" aria-label="Способ передвижения">
          {MODE_ORDER.map((mode) => (
            <button
              type="button"
              key={mode}
              className="rb-chip"
              aria-pressed={filters.mode === mode}
              onClick={() => onChange({ ...filters, mode: filters.mode === mode ? null : mode })}
            >
              <ModeIcon mode={mode} />
              {MODE_LABEL[mode]}
            </button>
          ))}
        </div>
        <div className="rb-filtergroup" role="group" aria-label="Сложность">
          {DIFFICULTY_ORDER.map((difficulty, i) => (
            <button
              type="button"
              key={difficulty}
              className="rb-chip"
              aria-pressed={filters.difficulty === difficulty}
              onClick={() =>
                onChange({
                  ...filters,
                  difficulty: filters.difficulty === difficulty ? null : difficulty,
                })
              }
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 15 15"
                fill="currentColor"
                aria-hidden="true"
              >
                {[0, 1, 2].map((n) => (
                  <rect
                    key={n}
                    x={1 + n * 5}
                    y={9 - n * 4}
                    height={5 + n * 4}
                    width="3"
                    rx="1"
                    opacity={n <= i ? 1 : 0.22}
                  />
                ))}
              </svg>
              {DIFFICULTY_LABEL[difficulty]}
            </button>
          ))}
        </div>
        <div className="rb-count">
          {changed && (
            <button type="button" className="rb-reset" onClick={() => onChange(NO_FILTERS)}>
              Сбросить
            </button>
          )}
          <span role="status">
            <span className="rb-count-label">Маршруты: </span>
            {count} из {total}
          </span>
        </div>
      </div>
    </>
  );
}

// A local transition stays in context. A deep link across dozens of cards
// should arrive before the picture and its signature finish appearing.
function scrollBehavior(distance: number, smooth = true) {
  return smooth &&
    Math.abs(distance) < innerHeight * 1.5 &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'smooth'
    : 'instant';
}

function moveToCard(slug: string, smooth: boolean) {
  const card = document.getElementById(`route-${slug}`);
  if (!card) return;
  const rail = card.closest('.rb-list');
  const y = card.getBoundingClientRect().top;
  if (rail?.clientHeight) {
    const offset = y - rail.getBoundingClientRect().top;
    rail.scrollTo({ top: offset + rail.scrollTop, behavior: scrollBehavior(offset, smooth) });
    const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    const bounds = rail.getBoundingClientRect();
    if (bounds.top < header || bounds.bottom > innerHeight + 1) {
      rail.scrollIntoView({ block: 'start', behavior: scrollBehavior(bounds.top, smooth) });
    }
  } else {
    card.scrollIntoView({ block: 'start', behavior: scrollBehavior(y, smooth) });
  }
}

// A page turn keeps the controls under the finger, including a wrap from 01 to
// the last card. Reserve only the missing space at the very end of a short list.
function alignTurn(rail: HTMLElement, turn: PageTurn) {
  const card = rail.querySelector('.rb-row--active');
  if (!card) return;
  const delta = card.getBoundingClientRect().top - turn.top;
  if (rail.clientHeight) {
    const top = rail.scrollTop + delta;
    const gap = Math.ceil(
      top + rail.clientHeight - (card.parentElement?.scrollHeight ?? rail.scrollHeight),
    );
    if (gap > 0) rail.style.paddingBottom = `${gap}px`;
    rail.scrollTo({ top, behavior: 'instant' });
  } else {
    window.scrollBy({ top: delta, behavior: 'instant' });
  }
  if (turn.focus) {
    const selector = turn.focus === 'select' ? '.rb-row__select' : `.rb-turn--${turn.focus}`;
    card.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true });
  }
  return () => {
    rail.style.removeProperty('padding-bottom');
  };
}

function useSelection(routes: readonly BrowserRoute[]) {
  const [selection, setSelection] = useState<{ slug: string; action?: PageTurn | 'link' }>();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [all, setAll] = useState(false);
  const turn = all || selection?.action === 'link' ? undefined : selection?.action;
  const rail = useRef<HTMLElement>(null);
  const scrollFrame = useRef(0);
  const select = useCallback((id: string, action?: PageTurn | 'link') => {
    cancelAnimationFrame(scrollFrame.current);
    setSelection({ slug: id, action });
    setAll(false);
    if (location.hash !== `#route-${id}`) history.replaceState(history.state, '', `#route-${id}`);
  }, []);
  // A frame scheduled from the hash handler can run before React collapses
  // the previous card. Measure the newly expanded row in the same commit.
  useLayoutEffect(() => {
    if (all || !selection || !rail.current) return;
    if (turn) return alignTurn(rail.current, turn);
    moveToCard(selection.slug, selection.action !== 'link');
  }, [all, selection, turn]);
  const collapse = useCallback(() => {
    cancelAnimationFrame(scrollFrame.current);
    setAll(true);
    if (location.hash.startsWith('#route-'))
      history.replaceState(history.state, '', location.pathname + location.search);
    if (!rail.current?.clientHeight) {
      scrollFrame.current = requestAnimationFrame(() => {
        const stage = document.getElementById('routes-map');
        if (!stage) return;
        stage.focus({ preventScroll: true });
        stage.scrollIntoView({
          block: 'start',
          behavior: scrollBehavior(stage.getBoundingClientRect().top),
        });
      });
    }
  }, []);

  useEffect(() => {
    function openLinkedRoute() {
      const found = routes.find(({ starter }) => `#route-${starter.slug}` === location.hash);
      if (!found) return;
      if (!document.getElementById(`route-${found.starter.slug}`)) setFilters(NO_FILTERS);
      select(found.starter.slug, 'link');
    }
    openLinkedRoute();
    const stacked = matchMedia('(max-width: 800px)');
    const followSelection = () => {
      const card = rail.current?.querySelector('.rb-row--active');
      if (!card || location.hash !== `#${card.id}`) return;
      cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = requestAnimationFrame(() =>
        moveToCard(card.id.slice('route-'.length), false),
      );
    };
    stacked.addEventListener('change', followSelection);
    window.addEventListener('hashchange', openLinkedRoute);
    return () => {
      stacked.removeEventListener('change', followSelection);
      window.removeEventListener('hashchange', openLinkedRoute);
      cancelAnimationFrame(scrollFrame.current);
    };
  }, [routes, select]);

  function filter(next: Filters) {
    cancelAnimationFrame(scrollFrame.current);
    setFilters(next);
    setSelection(undefined);
    rail.current?.scrollTo({ top: 0, behavior: 'instant' });
    if (location.hash.startsWith('#route-'))
      history.replaceState(history.state, '', location.pathname + location.search);
  }

  return { slug: selection?.slug, select, collapse, filters, filter, rail, all, setAll, turn };
}

// In the preview the letters mark the travelled line, including the access
// points GraphHopper found for off-road destinations. The planner link uses
// the original requested stops, including every shaping point of a circuit.
function plateWaypoints({ starter, route, loop }: Entry) {
  const stops = loop ? starter.points.slice(0, 1) : starter.points;
  const line = route?.geometry.coordinates;
  if (!line?.length) return stops;
  return stops.map(({ lng, lat }, index) => {
    let vertex = line[0]!;
    if (index === stops.length - 1 && index !== 0) vertex = line.at(-1)!;
    else if (index !== 0) {
      let nearest = Infinity;
      for (const point of line) {
        const distance = haversineM([lng, lat], point);
        if (distance < nearest) {
          nearest = distance;
          vertex = point;
        }
      }
    }
    return { lng: vertex[0], lat: vertex[1] };
  });
}

function RouteStage({
  tilesUrl,
  active,
  visible,
  hover,
  all,
  setAll,
  select,
  cursor,
  basemap,
  setBasemap,
}: {
  tilesUrl: string;
  active: Entry | undefined;
  visible: readonly Entry[];
  hover: string | null;
  all: boolean;
  setAll: (all: boolean) => void;
  select: (slug: string) => void;
  cursor: MotionValue<number | null>;
  basemap: BasemapId;
  setBasemap: (id: BasemapId) => void;
}) {
  const dark = isDarkBasemap(basemap);
  const { available, flying, setFlying } = useFlightMode();
  const aloft = flying && !all && Boolean(active?.route);
  const shown = useMemo(() => (all ? visible : active ? [active] : []), [active, all, visible]);
  // Only selection and filters move the camera. Hovering a photograph in
  // overview mode emphasises its line without resetting a user's pan.
  const tracks = useMemo<OverviewRoute[]>(
    () =>
      shown.flatMap((entry) =>
        entry.route
          ? [
              {
                id: entry.starter.slug,
                geometry: entry.route.geometry,
                color: all ? entry.color : dark ? '#fffaf0' : '#11445a',
                isActive: entry.starter.slug === (all && hover ? hover : active?.starter.slug),
              },
            ]
          : [],
      ),
    [shown, active, all, hover, dark],
  );
  const fitKey = useMemo(
    () => `${all}:${shown.map((e) => e.starter.slug).join('|')}`,
    [shown, all],
  );
  const points = useMemo(() => (active && !all ? plateWaypoints(active) : empty), [active, all]);
  const telemetry = useMemo(
    () =>
      active?.route && !all
        ? { distanceM: active.route.distanceM, heights: active.route.heights }
        : undefined,
    [active, all],
  );

  return (
    <aside
      className="rb-stage"
      id="routes-map"
      tabIndex={-1}
      aria-label="Карта и профиль маршрута"
      data-aloft={aloft}
    >
      <div className="rb-map-wrap">
        <MapView
          pois={empty}
          tilesUrl={tilesUrl}
          basemap={basemap}
          overviewRoutes={tracks}
          overviewCursor={all ? undefined : cursor}
          overviewTelemetry={telemetry}
          onSelectOverviewRoute={select}
          overviewFitKey={fitKey}
          overviewFlight={aloft}
          relief={aloft ? RAISED : FLAT}
          waypoints={points}
        />
        <div className="rb-layerswitch" role="group" aria-label="Слой карты">
          {BASEMAPS.map((b) => (
            <button
              key={b.id}
              type="button"
              aria-pressed={basemap === b.id}
              title={b.hint}
              className={`rb-layerbtn${basemap === b.id ? ' rb-layerbtn--on' : ''}`}
              onClick={() => setBasemap(b.id)}
            >
              <BasemapIcon id={b.id} />
              <span>{b.label}</span>
            </button>
          ))}
        </div>
        {aloft && active && <TakeOver entry={active} cursor={cursor} />}
      </div>
      <div className="rb-console dark-surface">
        <div className="rb-console-head">
          {active && !all ? (
            <a
              className="rb-selected"
              href={`#route-${active.starter.slug}`}
              onClick={(event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                event.preventDefault();
                select(active.starter.slug);
                document
                  .getElementById(`route-${active.starter.slug}`)
                  ?.querySelector('button')
                  ?.focus({ preventScroll: true });
              }}
            >
              <small>{active.number}</small>
              <span>{active.headline}</span>
            </a>
          ) : (
            <span>{active ? 'Выберите линию на карте' : 'Нет маршрутов'}</span>
          )}
          {available && active?.route && !all && (
            <FlightSwitch flying={flying} onChange={setFlying} />
          )}
          {active && (
            <button type="button" className="rb-extent" onClick={() => setAll(!all)}>
              {all ? 'К маршруту' : 'Все на карте'}
            </button>
          )}
        </div>
        {active?.route && !all && (
          <TrailPlayer
            key={active.starter.slug}
            track={active.route}
            cursor={cursor}
            flying={aloft}
          />
        )}
      </div>
    </aside>
  );
}

export function RouteBrowser({ tilesUrl, routes }: Props) {
  const { slug, select, collapse, filters, filter, rail, all, setAll, turn } = useSelection(routes);
  const cursor = useMotionValue<number | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [basemap, setBasemap] = useState<BasemapId>('schematic');

  useEffect(() => {
    const surface = new URLSearchParams(window.location.search).get('surface');
    if (surface === 'hud') setBasemap('hud');
    else if (navigator.onLine && (surface === 'satellite' || surface === 'terrain'))
      setBasemap(surface);
  }, []);

  const catalogue = useMemo<Entry[]>(
    () =>
      routes.map((entry, i) => {
        const { starter } = entry;
        const first = starter.points[0],
          last = starter.points.at(-1);
        return {
          ...entry,
          number: String(i + 1).padStart(2, '0'),
          color: overviewColor(i),
          headline: routeHeadline(starter),
          caption: routeCaption(starter),
          loop: starter.points.length > 1 && first?.lat === last?.lat && first?.lng === last?.lng,
          difficulty: entry.route ? deriveDifficulty(entry.route) : null,
        };
      }),
    [routes],
  );
  const visible = useMemo(() => filterRoutes(catalogue, filters), [catalogue, filters]);
  const index = Math.max(
    0,
    visible.findIndex((entry) => entry.starter.slug === slug),
  );
  const active = visible[index];
  const neighbours =
    !all && visible.length > 1
      ? {
          previous: visible.at(index - 1)!,
          next: visible[(index + 1) % visible.length]!,
        }
      : undefined;
  return (
    <div
      className="rb-shell"
      data-basemap={basemap}
      data-hud={isDarkBasemap(basemap) ? 'true' : 'false'}
    >
      <RouteFilters
        filters={filters}
        count={visible.length}
        total={routes.length}
        onChange={(next) => {
          setHover(null);
          filter(next);
        }}
      />
      <div className="rb-layout" data-turn={turn?.step}>
        <span className="sr-only" role="status">
          {turn && active?.headline}
        </span>
        <div className="rb-side">
          <nav ref={rail} className="rb-list" aria-label="Каталог маршрутов">
            {!visible.length ? (
              <div className="rb-empty">
                <p>Таких маршрутов не нашлось. Попробуйте другое название или снимите фильтры.</p>
                <button type="button" className="brand-action" onClick={() => filter(NO_FILTERS)}>
                  Все маршруты
                </button>
              </div>
            ) : (
              <ul className="rb-list__ul">
                {visible.map((entry) => (
                  <RouteCard
                    key={entry.starter.slug}
                    entry={entry}
                    active={!all && entry === active}
                    neighbours={entry === active ? neighbours : undefined}
                    cursor={cursor}
                    onSelect={select}
                    onCollapse={collapse}
                    onHover={all ? setHover : undefined}
                  />
                ))}
              </ul>
            )}
          </nav>
        </div>
        <RouteStage
          tilesUrl={tilesUrl}
          visible={visible}
          active={active}
          hover={hover}
          all={all}
          cursor={cursor}
          basemap={basemap}
          setBasemap={setBasemap}
          setAll={(next) => {
            if (next) collapse();
            else if (active) select(active.starter.slug);
            else setAll(false);
            setHover(null);
          }}
          select={select}
        />
      </div>
    </div>
  );
}
