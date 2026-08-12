'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import type { ElevationSample } from '@bigsochi/domain';
import { gradientStops } from './elevation';

const VIEW_W = 1000;
const PAD_TOP = 10;
const PAD_BOTTOM = 4;
const KEY_STEP = 0.02;

export type ElevationRibbonProps = {
  readonly profile: readonly ElevationSample[];
  readonly height?: number;
  // Emits the scrubbed position (0..1) or null when the pointer leaves.
  readonly onScrub?: (progress: number | null) => void;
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

export function ElevationRibbon({ profile, height = 96, onScrub }: ElevationRibbonProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);

  const shape = useMemo(() => buildShape(profile, height), [profile, height]);
  const stops = useMemo(() => gradientStops(profile), [profile]);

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
      move((e.clientX - rect.left) / rect.width);
    },
    [move],
  );

  const handleLeave = useCallback(() => {
    setCursor(null);
    onScrub?.(null);
  }, [onScrub]);

  const handleKey = useCallback(
    (e: React.KeyboardEvent<SVGSVGElement>) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') {
        return;
      }
      e.preventDefault();
      const base = cursor ?? 0;
      move(base + (e.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP));
    },
    [cursor, move],
  );

  if (!shape) {
    return null;
  }

  const active = cursor === null ? null : sampleAt(profile, cursor);
  const cursorX = cursor === null ? 0 : cursor * VIEW_W;
  const label = `Профиль высот: от ${Math.round(shape.minEle)} до ${Math.round(shape.maxEle)} метров`;

  return (
    <figure className="ribbon">
      <figcaption className="ribbon__head">
        <span className="ribbon__title">Профиль высот</span>
        <span className="ribbon__readout" aria-live="polite">
          {active ? (
            <>
              <strong>{Math.round(active.elevationM)} м</strong>
              <span className="ribbon__sep">/</span>
              {(active.distanceM / 1000).toFixed(1)} км
            </>
          ) : (
            <span className="ribbon__muted">
              {Math.round(shape.minEle)}-{Math.round(shape.maxEle)} м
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

        <path d={shape.areaPath} fill="url(#ribbon-grad)" fillOpacity={0.28} />
        <path
          d={shape.linePath}
          fill="none"
          stroke="url(#ribbon-grad)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {cursor !== null && (
          <g>
            <line
              x1={cursorX}
              y1={0}
              x2={cursorX}
              y2={height}
              stroke="currentColor"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              opacity={0.5}
            />
          </g>
        )}
      </svg>
    </figure>
  );
}
