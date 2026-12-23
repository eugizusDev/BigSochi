import { cumulativeDistances, pointAtProgress, type LngLat, type TravelMode } from '@bigsochi/domain';
import { insideRegion } from './airway';
import { encodeRouteState } from './routeUrlState';
import type { Track } from './routePlate';

type Trip = {
  readonly points: readonly LngLat[];
  readonly mode: TravelMode;
  readonly track: Track;
};

// The game reads at most ten pins and only within its own terrain.
const MAX_PINS = 10;
const START_AGL_KM = 0.65;
// Far enough apart that a kink in the track does not decide the heading.
const HEADING_STEP = 0.01;

function heading([lng, lat]: readonly [number, number], [toLng, toLat]: readonly [number, number]) {
  const dx = (toLng - lng) * Math.cos((lat * Math.PI) / 180);
  return Math.round(((Math.atan2(dx, toLat - lat) * 180) / Math.PI + 360) % 360);
}

/**
 * Hands the flight over to the game: the whole route from its start, or a free
 * flight from the place the preview has reached.
 */
export function flightLink({ points, mode, track }: Trip, progress: number): string | null {
  if (points.length < 2 || points.length > MAX_PINS || !points.every(insideRegion)) return null;
  if (progress > 0 && progress < 1) {
    const metrics = cumulativeDistances(track.geometry);
    const at = pointAtProgress(track.geometry, progress, metrics);
    const next = pointAtProgress(track.geometry, Math.min(1, progress + HEADING_STEP), metrics);
    if (at && next && insideRegion({ lng: at[0], lat: at[1] })) {
      const query = new URLSearchParams({
        trip: 'free',
        at: `${at[0].toFixed(5)},${at[1].toFixed(5)}`,
        heading: String(heading(at, next)),
        agl: String(START_AGL_KM),
      });
      return `/polet/?${query}`;
    }
  }
  return `/polet/?${encodeRouteState({ points: [...points], mode })}`;
}
