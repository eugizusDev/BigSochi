import { useCallback, useEffect, useMemo, useState } from 'react';
import { pointAtProgress, type ComputedRoute, type LngLat } from '@bigsochi/domain';
import {
  daylight,
  usePathLight,
  type LitPath,
  type PathLightState,
  type SunMoment,
  type SunState,
} from '@bigsochi/ui';
import { sunMomentNow } from './sunMoment';

const SOCHI: LngLat = { lng: 39.92, lat: 43.6 };
const SPACING_M = 60;
const MAX_POINTS = 240;

function litPath(route: ComputedRoute): LitPath {
  const last = Math.min(MAX_POINTS, Math.max(2, Math.ceil(route.distanceM / SPACING_M)));
  const points = Array.from({ length: last + 1 }, (_, i) => {
    const [lng, lat] = pointAtProgress(route.geometry, i / last) ?? [SOCHI.lng, SOCHI.lat];
    return { lng, lat };
  });
  return { points, durationS: route.durationS };
}

export type SunTools = {
  readonly moment: SunMoment | null;
  readonly rise: number;
  readonly set: number;
  /** Light along the route, or null without one. */
  readonly route: PathLightState | null;
  readonly mapFailed: boolean;
  readonly toggle: (on: boolean) => void;
  readonly onMapState: (state: SunState) => void;
};

/** What the sun does to the planned route. `route` is null for a flight: it has no shade. */
export function useSunTools(
  moment: SunMoment | null,
  setMoment: (moment: SunMoment | null) => void,
  route: ComputedRoute | null,
): SunTools {
  const [mapState, setMapState] = useState<SunState>('ready');
  // A failure belongs to the time it happened at.
  useEffect(() => setMapState('ready'), [moment]);
  const active = moment !== null;
  const path = useMemo(() => (active && route ? litPath(route) : null), [active, route]);
  const light = usePathLight(path, moment);
  const place = path?.points[0] ?? SOCHI;
  const day = moment?.day;
  const { rise, set } = useMemo(
    () => (day ? daylight(day, place) : { rise: 0, set: 24 }),
    [day, place],
  );
  const toggle = useCallback(
    (on: boolean) => setMoment(on ? sunMomentNow(new Date(), (d) => daylight(d, SOCHI)) : null),
    [setMoment],
  );
  return {
    moment,
    rise,
    set,
    route: path ? light : null,
    mapFailed: mapState === 'failed',
    toggle,
    onMapState: setMapState,
  };
}
