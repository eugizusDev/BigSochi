'use client';

import { useEffect, useRef, useState } from 'react';
import type { LngLat } from '@bigsochi/domain';
import { demArchive } from './demProtocol';
import { lightStretches, pathLight, type LightStretch } from './pathLight';
import { sunAt } from './sun';
import type { SunMoment } from './useSunShade';

export type LitPath = {
  /** Evenly spaced from start to end. */
  readonly points: readonly LngLat[];
  /** Time to walk it; 0 looks at the whole line at one moment. */
  readonly durationS: number;
};
export type PathLightState =
  | { readonly status: 'loading' | 'failed' }
  | {
      readonly status: 'ready';
      readonly stretches: readonly LightStretch[];
      /** The time this answer is for; the slider may have moved on. */
      readonly moment: SunMoment;
    };

/** A pause in the drag, too short to be noticed after it. */
const REST_MS = 120;
const LOADING: PathLightState = { status: 'loading' };

/** Both arguments must keep their identity between renders. */
export function usePathLight(path: LitPath | null, moment: SunMoment | null): PathLightState {
  const [state, setState] = useState<PathLightState>(LOADING);
  const asked = useRef<LitPath | null>(null);
  // A new line has nothing in common with the old one; a new time does, so the
  // answer stays on screen while the slider moves.
  useEffect(() => setState(LOADING), [path]);

  useEffect(() => {
    if (!path || !moment) return;
    let current = true;
    // Only the slider waits. A dragged end of a section keeps its shade.
    const rest = asked.current === path ? REST_MS : 0;
    asked.current = path;
    const timer = window.setTimeout(() => {
      const { points, durationS } = path;
      const last = Math.max(1, points.length - 1);
      const suns = points.map((point, i) =>
        sunAt(moment.day, moment.hour + ((i / last) * durationS) / 3600, point),
      );
      pathLight(demArchive(), points, suns)
        .then((lights) => {
          if (current) setState({ status: 'ready', stretches: lightStretches(lights), moment });
        })
        .catch((error: unknown) => {
          if (!current) return;
          console.error('[relief] light along the line unavailable:', error);
          setState({ status: 'failed' });
        });
    }, rest);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [path, moment]);

  return state;
}
