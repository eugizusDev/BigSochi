'use client';

import { useEffect, useState } from 'react';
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
  | { readonly status: 'ready'; readonly stretches: readonly LightStretch[] };

const LOADING: PathLightState = { status: 'loading' };

/** Both arguments must keep their identity between renders. */
export function usePathLight(path: LitPath | null, moment: SunMoment | null): PathLightState {
  const [state, setState] = useState<PathLightState>(LOADING);
  // A new line has nothing in common with the old one; a new time does, so the
  // answer stays on screen while the slider moves.
  useEffect(() => setState(LOADING), [path]);

  useEffect(() => {
    if (!path || !moment) return;
    let current = true;
    const { points, durationS } = path;
    const last = Math.max(1, points.length - 1);
    const suns = points.map((point, i) =>
      sunAt(moment.day, moment.hour + ((i / last) * durationS) / 3600, point),
    );
    pathLight(demArchive(), points, suns)
      .then((lights) => {
        if (current) setState({ status: 'ready', stretches: lightStretches(lights) });
      })
      .catch((error: unknown) => {
        if (!current) return;
        console.error('[relief] light along the line unavailable:', error);
        setState({ status: 'failed' });
      });
    return () => {
      current = false;
    };
  }, [path, moment]);

  return state;
}
