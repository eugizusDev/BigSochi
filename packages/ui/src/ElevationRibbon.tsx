'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ElevationSample } from '@bigsochi/domain';
import { gradientStops, telemetryAtProgress } from './elevation';
import type { LightStretch } from './relief/pathLight';
import { ShadeBands } from './relief/ShadeBands';

const VIEW_W = 1000;
const PAD_TOP = 10;
const PAD_BOTTOM = 4;
const KEY_STEP = 0.02;
const PLAY_DURATION_MS = 12_000;

export type ElevationRibbonProps = {
  readonly profile: readonly ElevationSample[];
  readonly height?: number;
  // Emits the scrubbed position (0..1) or null when the pointer leaves.
  readonly onScrub?: (progress: number | null) => void;
  // Optional controlled playback & external cursor (e.g. peak seek).
  readonly playing?: boolean;
  readonly onPlayingChange?: (playing: boolean) => void;
  readonly externalProgress?: number | null;
  // Sun and shade along the route, from the sun tool.
  readonly light?: readonly LightStretch[];
};

type Shape = {
  readonly areaPath: string;
  readonly linePath: string;
  readonly minEle: number;
  readonly maxEle: number;
};

function buildShape(profile: readonly ElevationSample[], h: number): Shape | null {
  if (profile.length < 2) {
    return null;
  }
  let minEle = Infinity;
  let maxEle = -Infinity;
  for (const s of profile) {
    minEle = Math.min(minEle, s.elevationM);
    maxEle = Math.max(maxEle, s.elevationM);
  }
  // A flat track would divide by zero; give it a nominal band.
  const span = maxEle - minEle || 1;
  const usable = h - PAD_TOP - PAD_BOTTOM;
  const toXY = (s: ElevationSample): [number, number] => [
    s.progress * VIEW_W,
    PAD_TOP + (1 - (s.elevationM - minEle) / span) * usable,
  ];

  const points = profile.map(toXY);
  const linePath = points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(' ');
  const areaPath = `${linePath} L${VIEW_W},${h} L0,${h} Z`;
  return { areaPath, linePath, minEle, maxEle };
}

function sampleAt(profile: readonly ElevationSample[], progress: number): ElevationSample | null {
  if (profile.length === 0) {
    return null;
  }
  // Profiles are sorted by progress, so a binary search keeps scrubbing cheap
  // even on a few thousand vertices.
  let lo = 0;
  let hi = profile.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((profile[mid] as ElevationSample).progress < progress) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return profile[lo] ?? null;
}

const TICKS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

export function ElevationRibbon({
  profile,
  height = 96,
  onScrub,
  playing: controlledPlaying,
  onPlayingChange,
  externalProgress,
  light,
}: ElevationRibbonProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [internalPlaying, setInternalPlaying] = useState(false);

  const playing = controlledPlaying ?? internalPlaying;
  const setPlaying = useCallback(
    (next: boolean) => {
      if (controlledPlaying === undefined) setInternalPlaying(next);
      onPlayingChange?.(next);
    },
    [controlledPlaying, onPlayingChange],
  );

  const shape = useMemo(() => buildShape(profile, height), [profile, height]);
  const stops = useMemo(() => gradientStops(profile), [profile]);

  const effectiveCursor = externalProgress !== undefined ? externalProgress : cursor;
  const cursorRef = useRef<number | null>(effectiveCursor);
  cursorRef.current = effectiveCursor;

  useEffect(() => {
    if (!playing || !onScrub) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setPlaying(false);
      return;
    }
    const resumeFrom =
      cursorRef.current !== null && cursorRef.current < 0.99 ? cursorRef.current : 0;
    const start = performance.now() - resumeFrom * PLAY_DURATION_MS;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / PLAY_DURATION_MS));
      setCursor(p);
      onScrub(p);
      if (p < 1) {
        raf = requestAnimationFrame(step);
      } else {
        setPlaying(false);
      }
    };
    const onVis = () => {
      if (document.hidden) setPlaying(false);
    };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [playing, onScrub, setPlaying]);

  const move = useCallback(
    (progress: number) => {
      const clamped = Math.min(Math.max(progress, 0), 1);
      setCursor(clamped);
      onScrub?.(clamped);
    },
    [onScrub],
  );

  const handlePointer = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) {
        return;
      }
      if (playing) setPlaying(false);
      move((e.clientX - rect.left) / rect.width);
    },
    [move, playing, setPlaying],
  );

  const handleLeave = useCallback(() => {
    if (playing) return;
    setCursor(null);
    onScrub?.(null);
  }, [onScrub, playing]);

  const handleKey = useCallback(
    (e: React.KeyboardEvent<SVGSVGElement>) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') {
        return;
      }
      e.preventDefault();
      if (playing) setPlaying(false);
      const base = effectiveCursor ?? 0;
      move(base + (e.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP));
    },
    [effectiveCursor, move, playing, setPlaying],
  );

  if (!shape) {
    return null;
  }

  const active =
    effectiveCursor === null
      ? null
      : (telemetryAtProgress(profile, effectiveCursor) ?? sampleAt(profile, effectiveCursor));
  const activeSlope = active && 'slopePct' in active ? active.slopePct : undefined;
  const cursorX = effectiveCursor === null ? 0 : effectiveCursor * VIEW_W;
  const label = `Профиль высот: от ${Math.round(shape.minEle)} до ${Math.round(shape.maxEle)} метров`;

  return (
    <figure className="ribbon">
      <figcaption className="ribbon__head">
        <span className="ribbon__lead">
          {onScrub && (
            <button
              type="button"
              className={`ribbon__play${playing ? ' ribbon__play--on' : ''}`}
              aria-pressed={playing}
              aria-label={playing ? 'Остановить просмотр маршрута' : 'Пройти по маршруту'}
              title={playing ? 'Пауза' : 'Пройти по маршруту'}
              onClick={() => setPlaying(!playing)}
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 16 16"
                fill="currentColor"
                aria-hidden="true"
              >
                {playing ? (
                  <path d="M3 2h3.5v12H3zm6.5 0H13v12H9.5z" />
                ) : (
                  <path d="M3.5 2v12L14 8z" />
                )}
              </svg>
            </button>
          )}
          <span className="ribbon__title">Профиль высот</span>
        </span>
        <span className="ribbon__readout" aria-live="polite">
          {active ? (
            <>
              <strong>{Math.round(active.elevationM)} м</strong>
              {activeSlope !== undefined && Math.abs(activeSlope) >= 1 && (
                <>
                  <span className="ribbon__sep">·</span>
                  <span className="ribbon__slope">
                    {activeSlope > 0 ? '+' : ''}
                    {Math.round(activeSlope)}%
                  </span>
                </>
              )}
              <span className="ribbon__sep">/</span>
              {(active.distanceM / 1000).toFixed(1).replace('.', ',')} км
            </>
          ) : (
            <span className="ribbon__muted">
              {Math.round(shape.minEle)}–{Math.round(shape.maxEle)} м
            </span>
          )}
        </span>
      </figcaption>

      <svg
        ref={svgRef}
        className="ribbon__svg"
        viewBox={`0 0 ${VIEW_W} ${height}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
        tabIndex={0}
        onPointerMove={handlePointer}
        onPointerDown={handlePointer}
        onPointerLeave={handleLeave}
        onBlur={handleLeave}
        onKeyDown={handleKey}
      >
        <defs>
          <linearGradient id="ribbon-grad" x1="0" y1="0" x2="1" y2="0">
            {stops.map(([p, color]) => (
              <stop key={p} offset={`${p * 100}%`} stopColor={color} />
            ))}
          </linearGradient>
        </defs>

        <g className="ribbon__ticks" aria-hidden="true">
          {TICKS.map((x) => (
            <line
              key={x}
              x1={x}
              y1={height - 6}
              x2={x}
              y2={height}
              stroke="currentColor"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>

        <path d={shape.areaPath} fill="url(#ribbon-grad)" fillOpacity={0.28} />
        {light && (
          <ShadeBands stretches={light} ground={shape.areaPath} width={VIEW_W} height={height} />
        )}
        <path
          d={shape.linePath}
          fill="none"
          stroke="url(#ribbon-grad)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {effectiveCursor !== null && (
          <g>
            <line
              x1={cursorX}
              y1={0}
              x2={cursorX}
              y2={height}
              stroke="currentColor"
              strokeWidth={1.25}
              vectorEffect="non-scaling-stroke"
              opacity={0.65}
            />
          </g>
        )}
      </svg>
    </figure>
  );
}
