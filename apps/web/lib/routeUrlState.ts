import { travelMode, type LngLat, type TravelMode } from '@bigsochi/domain';

// Shareable planner state in the query string. A travel product where you cannot
// send someone your route is missing the point, so the plan lives in the URL.
//
// Format: ?wp=43.65203,39.87880_43.60030,39.98520&mode=foot
//   - lat,lng ordering matches what a user copies out of a map app
//   - "_" separates stops: it survives sharing untouched, unlike ";" which some
//     clients percent-encode and which reads as a URL delimiter
//
// Labels are deliberately NOT encoded: Cyrillic place names would triple the URL
// length for cosmetic value. A shared link restores geometry; names come back
// once a stop is re-selected from the catalogue.

const WP_PARAM = 'wp';
const MODE_PARAM = 'mode';
// ~1.1 m at this latitude - finer than a routing engine can honour anyway.
const PRECISION = 5;
// Mirrors the API cap so a hand-edited URL cannot ask for an unroutable plan.
const MAX_POINTS = 10;

export type RouteUrlState = {
  readonly points: readonly LngLat[];
  readonly mode: TravelMode;
};

const isFinitePoint = (p: LngLat): boolean =>
  Number.isFinite(p.lng) &&
  Number.isFinite(p.lat) &&
  p.lng >= -180 &&
  p.lng <= 180 &&
  p.lat >= -90 &&
  p.lat <= 90;

export function encodeRouteState(state: RouteUrlState): string {
  const params = new URLSearchParams();
  const usable = state.points.filter(isFinitePoint).slice(0, MAX_POINTS);
  if (usable.length > 0) {
    params.set(
      WP_PARAM,
      usable.map((p) => `${p.lat.toFixed(PRECISION)},${p.lng.toFixed(PRECISION)}`).join('_'),
    );
  }
  params.set(MODE_PARAM, state.mode);
  return params.toString();
}

function parsePoint(raw: string): LngLat | null {
  const [latRaw, lngRaw, ...rest] = raw.split(',');
  // A third component means the string is not what we wrote - reject rather than
  // guess, so a mangled link degrades to "no route" instead of a wrong one.
  if (rest.length > 0 || latRaw === undefined || lngRaw === undefined) {
    return null;
  }
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  const point: LngLat = { lng, lat };
  return isFinitePoint(point) ? point : null;
}

// Returns null when the query string carries no usable plan. Any malformed stop
// invalidates the whole plan: a partially restored route silently misrepresents
// what the sender saw.
export function decodeRouteState(search: string): RouteUrlState | null {
  const params = new URLSearchParams(search);

  const modeRaw = params.get(MODE_PARAM);
  const parsedMode = travelMode.safeParse(modeRaw);
  const mode: TravelMode = parsedMode.success ? parsedMode.data : 'foot';

  const wpRaw = params.get(WP_PARAM);
  if (wpRaw === null || wpRaw.length === 0) {
    return null;
  }

  const chunks = wpRaw.split('_');
  if (chunks.length > MAX_POINTS) {
    return null;
  }

  const points: LngLat[] = [];
  for (const chunk of chunks) {
    const point = parsePoint(chunk);
    if (point === null) {
      return null;
    }
    points.push(point);
  }

  return points.length > 0 ? { points, mode } : null;
}
