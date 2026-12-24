'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LightStretch } from './pathLight';
import type { SectionSample, TerrainSection } from './section';
import { ShadeBands } from './ShadeBands';

const VIEW_W = 1000;
const PAD_TOP = 12;
const MAX_VERTICES = 600;
const KEY_STEP = 0.02;
// A flat promenade must look flat, not like a mountain range of 3 m bumps.
const MIN_SPAN_M = 60;
const KM_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100] as const;

export type SectionChartProps = {
  readonly section: TerrainSection;
  readonly height?: number;
  readonly light?: readonly LightStretch[];
  readonly onCursor?: (sample: SectionSample | null) => void;
};

const km = (metres: number) => (metres / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 });

function distanceTicks(lengthM: number): number[] {
  const lengthKm = lengthM / 1000;
  const step = KM_STEPS.find((s) => lengthKm / s <= 8) ?? 200;
  const count = Math.floor((lengthKm - step * 0.4) / step);
  return Array.from({ length: Math.max(0, count) }, (_, i) => (i + 1) * step);
}

export function SectionChart({ section, height = 104, light, onCursor }: SectionChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [width, setWidth] = useState(VIEW_W);
  const { samples, lengthM, minM, maxM } = section;

  const span = Math.max(MIN_SPAN_M, maxM - minM);
  const y = useCallback(
    (elevationM: number) => PAD_TOP + (1 - (elevationM - minM) / span) * (height - PAD_TOP - 6),
    [height, minM, span],
  );
  const line = useMemo(() => {
    const stride = Math.max(1, Math.ceil(samples.length / MAX_VERTICES));
    return samples
      .filter((_, i) => i % stride === 0 || i === samples.length - 1)
      .map((s, i) => `${i ? 'L' : 'M'}${(s.progress * VIEW_W).toFixed(1)},${y(s.elevationM).toFixed(1)}`)
      .join('');
  }, [samples, y]);
  const ground = `${line}L${VIEW_W},${height}L0,${height}Z`;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const move = useCallback(
    (progress: number | null) => {
      const next = progress === null ? null : Math.min(1, Math.max(0, progress));
      setCursor(next);
      const sample = next === null ? null : samples[Math.round(next * (samples.length - 1))];
      onCursor?.(sample ?? null);
    },
    [onCursor, samples],
  );
  const follow = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) move((event.clientX - box.left) / box.width);
  };

  const active = cursor === null ? null : samples[Math.round(cursor * (samples.length - 1))];
  const stretch =
    lengthM > 0 ? (height - PAD_TOP - 6) / span / (Math.max(1, width) / lengthM) : 1;

  return (
    <div className="cut-chart">
      <svg
        ref={svgRef}
        className="cut-chart__svg"
        viewBox={`0 0 ${VIEW_W} ${height}`}
        style={{ height }}
        preserveAspectRatio="none"
        role="slider"
        aria-label={`Точка среза. Длина ${km(lengthM)} километра, высоты от ${Math.round(minM)} до ${Math.round(maxM)} метров`}
        aria-valuemin={0}
        aria-valuemax={Math.round(lengthM)}
        aria-valuenow={Math.round(active?.distanceM ?? 0)}
        aria-valuetext={
          active
            ? `${km(active.distanceM)} километра от A, высота ${Math.round(active.elevationM)} метров`
            : 'Точка не выбрана'
        }
        tabIndex={0}
        onPointerMove={follow}
        onPointerDown={follow}
        onPointerLeave={() => move(null)}
        onBlur={() => move(null)}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          move((cursor ?? 0) + (event.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP));
        }}
      >
        <path className="cut-chart__ground" d={ground} />
        {light && <ShadeBands stretches={light} ground={ground} width={VIEW_W} height={height} />}
        <path className="cut-chart__line" d={line} vectorEffect="non-scaling-stroke" />
        {cursor !== null && (
          <line
            className="cut-chart__cursor"
            x1={cursor * VIEW_W}
            x2={cursor * VIEW_W}
            y1={0}
            y2={height}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <div className="cut-chart__axis" aria-hidden="true">
        <b>A</b>
        {distanceTicks(lengthM).map((tick) => (
          <span key={tick} style={{ left: `${((tick * 1000) / lengthM) * 100}%` }}>
            {km(tick * 1000)}
          </span>
        ))}
        <b>B</b>
      </div>
      <output className="cut-chart__readout">
        {active
          ? `${Math.round(active.elevationM)} м · ${km(active.distanceM)} км от A`
          : stretch >= 1.5
            ? `Высоты растянуты в ${Math.round(stretch)} раз${stretch < 4.5 && stretch >= 1.5 ? 'а' : ''}`
            : ''}
      </output>
    </div>
  );
}
