'use client';

import { useEffect, useState } from 'react';
import type { MotionValue } from 'motion/react';
import { canRender3d } from '../hero3d/capability';
import { flightLink } from '../../lib/flightLink';
import type { Entry } from './RouteCard';

const WIDE = '(min-width: 801px)';
const STILL = '(prefers-reduced-motion: reduce)';

/**
 * The flight needs a capable device and a visitor who has not asked for
 * stillness. A wide screen opens in it; a phone keeps the light map until asked.
 */
export function useFlightMode() {
  const [available, setAvailable] = useState(false);
  const [flying, setFlying] = useState(false);
  useEffect(() => {
    const still = matchMedia(STILL);
    const update = () => {
      const able = canRender3d() && !still.matches;
      setAvailable(able);
      setFlying(able && matchMedia(WIDE).matches);
    };
    update();
    still.addEventListener('change', update);
    return () => still.removeEventListener('change', update);
  }, []);
  return { available, flying, setFlying };
}

export function EagleGlyph() {
  return (
    <svg
      width="24"
      height="16"
      viewBox="0 0 34 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      aria-hidden="true"
    >
      <path d="M1 4Q13 5 17 15Q22 5 33 4M8 13L17 19L26 13" />
    </svg>
  );
}

export function FlightSwitch({
  flying,
  onChange,
}: {
  flying: boolean;
  onChange: (flying: boolean) => void;
}) {
  return (
    <div className="rb-view" role="group" aria-label="Вид маршрута">
      <button type="button" aria-pressed={flying} onClick={() => onChange(true)}>
        <EagleGlyph />
        Полёт
      </button>
      <button type="button" aria-pressed={!flying} onClick={() => onChange(false)}>
        Карта
      </button>
    </div>
  );
}

/** Hands the current position over to the game. */
export function TakeOver({ entry, cursor }: { entry: Entry; cursor: MotionValue<number | null> }) {
  const { starter, route } = entry;
  if (!route) return null;
  const trip = { points: starter.points, mode: starter.mode, track: route };
  const start = flightLink(trip, 0);
  if (!start) return null;
  return (
    <a
      className="rb-takeover"
      href={start}
      // The position changes sixty times a second; read it when it matters.
      onPointerDown={(event) => {
        event.currentTarget.href = flightLink(trip, cursor.get() ?? 0) ?? start;
      }}
      onFocus={(event) => {
        event.currentTarget.href = flightLink(trip, cursor.get() ?? 0) ?? start;
      }}
    >
      Лететь самому <span aria-hidden="true">↗</span>
    </a>
  );
}
