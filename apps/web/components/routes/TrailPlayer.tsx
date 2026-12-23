'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { flightPreviewSeconds } from '@bigsochi/domain';
import type { MotionValue } from 'motion/react';
import { elevationAt, profileShape, type Track } from '../../lib/routePlate';
import { formatDistanceKm } from '../../lib/routeDifficulty';

const PREVIEW_MS = 14000;

function usePlayback(cursor: MotionValue<number | null>, durationMs: number) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const saved = useRef<number | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = cursor.on('change', p => setProgress(p ?? 0));
    const pause = () => { if (document.hidden) setPlaying(false); };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) setPlaying(false);
    });
    if (panel.current) observer.observe(panel.current);
    document.addEventListener('visibilitychange', pause);
    return () => {
      unsubscribe();
      cursor.set(null);
      observer.disconnect();
      document.removeEventListener('visibilitychange', pause);
    };
  }, [cursor]);

  useEffect(() => {
    if (!playing) return;
    saved.current = undefined;
    let frame = 0;
    const position = cursor.get() ?? 0;
    const start = performance.now() - (position < 1 ? position * durationMs : 0);
    const advance = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / durationMs));
      cursor.set(p);
      if (p < 1) frame = requestAnimationFrame(advance);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [cursor, playing, durationMs]);

  // A mouse can inspect the terrain without losing a paused position.
  // Pressing or using the keyboard commits the range's actual value.
  function inspect(event: PointerEvent<HTMLInputElement>) {
    if (playing || event.pointerType !== 'mouse' || event.buttons) return;
    if (saved.current === undefined) saved.current = cursor.get();
    const box = event.currentTarget.parentElement?.getBoundingClientRect();
    if (box?.width) cursor.set(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
  }
  function restore() {
    if (saved.current !== undefined) cursor.set(saved.current);
    saved.current = undefined;
  }
  function seek(position: number) {
    saved.current = undefined;
    setPlaying(false);
    cursor.set(position);
  }
  return { panel, playing, progress, setPlaying, inspect, restore, seek };
}

type Props = { track: Track; cursor: MotionValue<number | null>; flying: boolean };

export function TrailPlayer({ track, cursor, flying }: Props) {
  // An eagle needs time to look around: long routes take longer from the air.
  const durationMs = flying ? flightPreviewSeconds(track.distanceM) * 1000 : PREVIEW_MS;
  const { panel, playing, progress, setPlaying, inspect, restore, seek } = usePlayback(cursor, durationMs);
  const shape = useMemo(() => profileShape(track), [track]);
  const { peak } = shape;
  const peakLabel = peak && `Высшая точка: ${Math.round(peak.elevationM)} м на ${formatDistanceKm(peak.progress * track.distanceM)} км`;
  const height = elevationAt(track, progress);
  const point = formatDistanceKm(progress * track.distanceM);
  const label = playing ? 'Пауза' : progress >= 1 ? 'Повторить' : progress ? 'Продолжить' : flying ? 'Пролететь' : 'Пройти путь';
  return (
    <div ref={panel} className="rb-player">
      <button type="button" className="rb-play" onClick={() => setPlaying(!playing)} aria-label={label} title={label}>
        <svg className="rb-dial" viewBox="0 0 64 64" aria-hidden="true" fill="none" strokeWidth="2">
          <circle cx="32" cy="32" r="30" stroke="var(--mist)" opacity=".2" />
          <circle cx="32" cy="32" r="30" stroke="var(--sun)" pathLength="1" strokeDasharray="1"
            strokeDashoffset={1 - progress} transform="rotate(-90 32 32)" />
        </svg>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
          {playing ? <path d="M5 4h5v16H5zm9 0h5v16h-5z" /> : <path d="M6 3.5v17L21 12z" />}
        </svg>
      </button>
      <div className="rb-instrument">
        <div className="rb-legend">
          <span className="rb-command">{label}</span>
          {peak && (
            <button type="button" className="rb-peak" title={peakLabel} aria-label={`Показать на карте. ${peakLabel}`}
              onClick={() => seek(peak.progress)}>
              <svg width="17" height="14" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M1 14 7 4l3 5 4-7 5 12ZM7 14l3-5" strokeLinejoin="round" />
              </svg>
              <span>Макс. </span>{Math.round(peak.elevationM)} м
            </button>
          )}
          <span>{point} / {formatDistanceKm(track.distanceM)} км{height !== undefined && ` · ${Math.round(height)} м`}</span>
        </div>
        <div className="rb-elevation" style={{ '--at': `${progress * 100}%` } as CSSProperties}>
          {height !== undefined && (
            <svg viewBox="0 0 1000 60" aria-hidden="true" preserveAspectRatio="none">
              <defs>
                <linearGradient id="track-fill" x2="0" y2="1">
                  <stop stopColor="var(--sun)" stopOpacity=".4" />
                  <stop offset="1" stopColor="var(--sun)" stopOpacity=".03" />
                </linearGradient>
                <path id="track-profile" d={shape.line} vectorEffect="non-scaling-stroke" />
                <clipPath id="track-travelled"><rect width={progress * 1000} height="60" /></clipPath>
              </defs>
              <path d={shape.area} fill="url(#track-fill)" />
              <use href="#track-profile" fill="none" stroke="var(--mist)" strokeWidth="1.25" />
              <use href="#track-profile" fill="none" stroke="var(--sun)" strokeWidth="2" clipPath="url(#track-travelled)" />
            </svg>
          )}
          {peak && <span className="rb-summit" aria-hidden="true"
            style={{ left: `${peak.progress * 100}%`, top: `${shape.y(peak.elevationM) / .6}%` }} />}
          <span className="rb-needle" style={{ top: `${height === undefined ? 50 : shape.y(height) / .6}%` }} />
          <input type="range" min="0" max="1000" step="1" value={Math.round(progress * 1000)}
            aria-label="Положение на маршруте" aria-valuetext={`${point} км${height !== undefined ? `, высота ${Math.round(height)} м` : ''}`}
            onPointerMove={inspect} onPointerLeave={restore} onPointerCancel={restore}
            onPointerDown={event => seek(event.currentTarget.valueAsNumber / 1000)}
            onChange={event => seek(event.currentTarget.valueAsNumber / 1000)} />
        </div>
      </div>
    </div>
  );
}
