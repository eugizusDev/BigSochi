'use client';

import Link from 'next/link';
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { cumulativeDistances, pointAtProgress, type TravelMode } from '@bigsochi/domain';
import type { MotionValue } from 'motion/react';
import {
  DIFFICULTY_LABEL,
  formatDistanceKm,
  formatDuration,
  MODE_LABEL,
  type Difficulty,
} from '../../lib/routeDifficulty';
import { elevationAt, routePlate, routeSignature, type Track } from '../../lib/routePlate';
import { encodeRouteState } from '../../lib/routeUrlState';
import { photoUrl, photos } from '../../lib/photography';
import type { StarterRoute } from '../../lib/starterRoutes';

export type Entry = {
  readonly starter: StarterRoute;
  readonly route: Track | null;
  readonly color: string;
  readonly difficulty: Difficulty | null;
  readonly number: string;
  readonly headline: string;
  readonly caption: string;
  readonly loop: boolean;
};

export function ModeIcon({ mode }: { mode: TravelMode }) {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {mode === 'foot' && (
        <>
          <circle cx="13.7" cy="3.6" r="1.8" />
          <path d="m6 11 2.5-3 4-1.1 3.2 4 3.3 1M12 7l-2 6 4.5 3.2 1.3 5.3M10 13l-1.6 4.8-4 3.6" />
        </>
      )}
      {mode === 'bike' && (
        <>
          <circle cx="5" cy="16.5" r="3.8" />
          <circle cx="19" cy="16.5" r="3.8" />
          <path d="m5 16.5 4-8 3.5 8H5m7.5 0 4-8H9m-2-3h4m8 11-3.5-12h3" />
        </>
      )}
      {mode === 'car' && (
        <>
          <path d="m4 10 2.1-5h11.8l2.1 5 1 2v6H3v-6l1-2h16M5 18v2m14-2v2M6 14h2m8 0h2" />
        </>
      )}
    </svg>
  );
}

// Drawn 50 px wide, and all 95 of them travel inside the page.
const MINI_STEP = 1.5;

function MiniTrace({ track }: { track: Track }) {
  const { d, start, end } = useMemo(() => routeSignature(track, MINI_STEP), [track]);
  if (!start || !end) return null;
  return (
    <span className="rb-minitrace" aria-hidden="true">
      <svg viewBox="0 0 120 66" fill="none">
        <path
          d={d}
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={start[0]} cy={start[1]} r="5" fill="#fffaf0" />
        <circle cx={end[0]} cy={end[1]} r="4.5" fill="var(--sun)" />
      </svg>
    </span>
  );
}

function Signature({ track, cursor }: { track: Track; cursor: MotionValue<number | null> }) {
  const { d, start, end, project } = useMemo(() => routeSignature(track), [track]);
  const bead = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const metrics = cumulativeDistances(track.geometry);
    return cursor.on('change', (progress) => {
      const position = pointAtProgress(track.geometry, progress ?? 0, metrics);
      if (!position || !bead.current) return;
      const [x, y] = project(position);
      bead.current.setAttribute('transform', `translate(${x} ${y})`);
      bead.current.setAttribute('opacity', progress === null ? '0' : '1');
    });
  }, [cursor, project, track]);
  if (!start || !end) return null;
  return (
    <svg className="rb-signature" viewBox="0 0 120 66" aria-hidden="true" fill="none">
      <path d={d} pathLength="1" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <circle
        cx={start[0]}
        cy={start[1]}
        r="4"
        fill="var(--sea)"
        stroke="var(--snow)"
        strokeWidth="2"
      />
      <circle cx={end[0]} cy={end[1]} r="3.5" fill="var(--sun)" />
      <circle
        ref={bead}
        opacity="0"
        r="4.25"
        fill="var(--snow)"
        stroke="var(--sea)"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function Metrics({ track }: { track: Track }) {
  return (
    <span className="rb-facts">
      <span>
        <small>Дистанция</small>
        {formatDistanceKm(track.distanceM)} км
      </span>
      <span>
        <small>В пути</small>
        {formatDuration(track.durationS)}
      </span>
      <span>
        <small>Набор</small>
        <span aria-hidden="true">↗ </span>
        {Math.round(track.ascentM)} м
      </span>
    </span>
  );
}

// Sample by distance rather than vertex index: a switchback can contain more
// vertices than the entire approach. Keep the 95 server-rendered stamps small.
const ProfileStamp = memo(function ProfileStamp({ track }: { track: Track }) {
  if (track.heights.length < 2) return null;
  const samples = Array.from({ length: 33 }, (_, i) => elevationAt(track, i / 32) ?? 0);
  const low = Math.min(...samples),
    span = Math.max(15, Math.max(...samples) - low);
  const line = samples
    .map((h, i) => `${i * 2},${Math.round(17 - ((h - low) / span) * 15)}`)
    .join(' ');
  return (
    <svg className="rb-stamp" viewBox="0 0 64 20" fill="none" aria-hidden="true">
      <polygon points={`0,20 ${line} 64,20`} fill="currentColor" opacity=".12" />
      <polyline
        points={line}
        pathLength="1"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.25"
      />
    </svg>
  );
});

type Neighbours = { previous: Entry; next: Entry };
type Step = keyof Neighbours;
export type PageTurn = { step: Step; top: number; focus: Step | 'select' | null };

function PageArrows({
  number,
  neighbours,
  turn,
}: {
  number: string;
  neighbours: Neighbours;
  turn: (step: Step, focus: Step) => void;
}) {
  function arrow(step: Step) {
    const label = `${step === 'previous' ? 'Предыдущий' : 'Следующий'} маршрут: ${neighbours[step].headline}`;
    return (
      <button
        type="button"
        className={`rb-turn rb-turn--${step}`}
        aria-label={label}
        title={label}
        onClick={() => turn(step, step)}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 12h17m-7-7 7 7-7 7" />
        </svg>
      </button>
    );
  }
  return (
    <div className="rb-turns" role="group" aria-label="Листать найденные маршруты">
      {arrow('previous')}
      <span>{number}</span>
      {arrow('next')}
    </div>
  );
}

// Only the photograph takes horizontal gestures. Native scrolling, pinch zoom,
// the elevation slider and the map keep their own gesture handling.
function usePhotoTurn(enabled: boolean, turn: (step: Step, focus: null) => void) {
  const photo = useRef<HTMLSpanElement>(null);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);
  useEffect(() => {
    const node = photo.current;
    if (!node || !enabled) return;
    // Cancel only a horizontal drag on this image. Otherwise a browser fling
    // can swallow the next tap on the arrows even though nothing scrolls.
    const drag = (event: TouchEvent) => {
      const from = start.current;
      const touch = event.touches[0];
      if (!from || !touch || event.touches.length !== 1) return;
      const dx = touch.clientX - from.x;
      if (Math.abs(dx) <= 1.5 * Math.abs(touch.clientY - from.y)) return;
      if (event.cancelable) event.preventDefault();
      node.style.setProperty('--pull', `${Math.min(3, Math.max(-3, dx / 75))}%`);
      node.dataset.pulling = '';
    };
    node.addEventListener('touchmove', drag, { passive: false });
    return () => node.removeEventListener('touchmove', drag);
  }, [enabled]);
  function cancel() {
    start.current = null;
    if (photo.current) {
      delete photo.current.dataset.pulling;
      photo.current.style.removeProperty('--pull');
    }
  }
  function begin(e: PointerEvent<HTMLSpanElement>) {
    cancel();
    start.current =
      enabled && e.pointerType === 'touch' && e.isPrimary
        ? { id: e.pointerId, x: e.clientX, y: e.clientY }
        : null;
  }
  function finish(e: PointerEvent<HTMLSpanElement>) {
    const from = start.current;
    cancel();
    if (!from || e.pointerId !== from.id) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) < 44 || Math.abs(dx) < 1.5 * Math.abs(e.clientY - from.y)) return;
    swiped.current = true;
    turn(dx < 0 ? 'next' : 'previous', null);
  }
  return { photo, begin, finish, cancel, swiped };
}

type Props = {
  entry: Entry;
  active: boolean;
  neighbours?: Neighbours;
  cursor: MotionValue<number | null>;
  onSelect: (slug: string, turn?: PageTurn) => void;
  onCollapse: () => void;
  onHover?: (slug: string | null) => void;
};

export const RouteCard = memo(function RouteCard({
  entry,
  active,
  neighbours,
  cursor,
  onSelect,
  onCollapse,
  onHover,
}: Props) {
  const { starter, route, color, number, difficulty, headline, caption, loop } = entry;
  const row = useRef<HTMLLIElement>(null);
  const plate = routePlate(starter);
  const detailsId = `rb-details-${starter.slug}`;
  function turn(step: Step, focus: PageTurn['focus']) {
    if (!neighbours || !row.current) return;
    onSelect(neighbours[step].starter.slug, {
      step,
      top: row.current.getBoundingClientRect().top,
      focus,
    });
  }
  const swipe = usePhotoTurn(Boolean(neighbours), turn);
  function turnByKey(e: KeyboardEvent<HTMLLIElement>) {
    if (!neighbours || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (!(e.target instanceof HTMLButtonElement)) return;
    e.preventDefault();
    const step = e.key === 'ArrowLeft' ? 'previous' : 'next';
    turn(step, e.target.classList.contains('rb-row__select') ? 'select' : step);
  }

  return (
    <li
      ref={row}
      id={`route-${starter.slug}`}
      className={`rb-row${active ? ' rb-row--active' : ''}`}
      style={{ '--route-color': color } as CSSProperties}
      onKeyDown={turnByKey}
      onMouseEnter={() => onHover?.(starter.slug)}
      onMouseLeave={() => onHover?.(null)}
    >
      <h2 className="rb-row__heading">
        <button
          type="button"
          className="rb-row__select"
          aria-expanded={active}
          aria-controls={detailsId}
          aria-label={`${headline}, ${MODE_LABEL[starter.mode]}${difficulty ? `, ${DIFFICULTY_LABEL[difficulty]}` : ''}${loop ? ', кольцо' : ''}`}
          aria-describedby={`facts-${starter.slug}`}
          onPointerDown={() => {
            swipe.swiped.current = false;
          }}
          onClick={(event) => {
            if (event.detail && swipe.swiped.current) return;
            if (active) onCollapse();
            else onSelect(starter.slug);
          }}
        >
          <span
            ref={swipe.photo}
            className="rb-picture"
            onPointerDown={swipe.begin}
            onPointerUp={swipe.finish}
            onPointerCancel={swipe.cancel}
          >
            <img
              src={photoUrl(plate, true)}
              srcSet={`${photoUrl(plate, true)} 540w, ${photoUrl(plate)} 1200w`}
              sizes={active ? '(max-width: 520px) 100vw, (max-width: 800px) 90vw, 38vw' : '120px'}
              width="540"
              height="360"
              loading={active ? 'eager' : 'lazy'}
              decoding="async"
              alt=""
            />
            {!neighbours && <span className="rb-index">{number}</span>}
            {active && route && <Signature track={route} cursor={cursor} />}
          </span>
          <span className="rb-titling">
            <span className="rb-kicker">
              <ModeIcon mode={starter.mode} />
              {MODE_LABEL[starter.mode]}
              {difficulty && (
                <>
                  <i aria-hidden="true" />
                  {DIFFICULTY_LABEL[difficulty]}
                </>
              )}
              {active && loop && (
                <>
                  <i aria-hidden="true" />
                  Кольцо
                </>
              )}
              {!active && route && (
                <span className="rb-telemetry">
                  <MiniTrace track={route} />
                  <ProfileStamp track={route} />
                </span>
              )}
            </span>
            <span className="rb-row__title">{headline}</span>
          </span>
          <span className="rb-numbers" id={`facts-${starter.slug}`}>
            {route ? <Metrics track={route} /> : 'Нет расчёта'}
          </span>
        </button>
      </h2>
      {neighbours && <PageArrows number={number} neighbours={neighbours} turn={turn} />}
      <div id={detailsId} hidden={!active}>
        {active && (
          <div className="rb-detail">
            {caption && <p className="rb-row__summary">{caption}</p>}
            {!route && (
              <p className="rb-error" role="status">
                Расчёт времени и расстояния временно недоступен.
              </p>
            )}
            <div className="rb-row__actions">
              <Link
                className="rb-btn-planner"
                prefetch={false}
                href={`/plan?${encodeRouteState({ points: [...starter.points], mode: starter.mode })}`}
              >
                В планировщик <span aria-hidden="true">↗</span>
              </Link>
              <a
                className="rb-jump"
                href="#routes-map"
                onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                  event.preventDefault();
                  const stage = document.getElementById('routes-map');
                  stage?.focus({ preventScroll: true });
                  stage?.scrollIntoView({
                    block: 'start',
                    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                      ? 'instant'
                      : 'smooth',
                  });
                }}
              >
                На карте <span aria-hidden="true">↓</span>
              </a>
              <a
                className="rb-credit"
                href={`/features#photo-${plate}`}
                title={`${photos[plate].caption} · ${photos[plate].author}`}
                aria-label={`Фото: ${photos[plate].caption} · ${photos[plate].author}`}
              >
                ©
              </a>
            </div>
          </div>
        )}
      </div>
    </li>
  );
});
