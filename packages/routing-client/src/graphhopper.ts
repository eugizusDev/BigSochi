import { z } from 'zod';
import {
  ok,
  err,
  haversineM,
  type Result,
  type ComputedRoute,
  type ElevationSample,
  type TravelMode,
  type LngLat,
  type LineString,
} from '@bigsochi/domain';

export type RoutingError =
  | { readonly kind: 'network'; readonly message: string }
  | { readonly kind: 'engine'; readonly status: number; readonly message: string }
  | { readonly kind: 'no_route' }
  | { readonly kind: 'invalid_response'; readonly message: string };

export type RouteRequest = {
  // Ordered list of at least two stops. The engine visits them in order.
  readonly points: readonly LngLat[];
  readonly mode: TravelMode;
};

// GraphHopper returns points as GeoJSON with [lng, lat, elevation] triplets when
// elevation=true & points_encoded=false. The third coordinate feeds the
// elevation profile; the domain LineString stays 2D.
const ghResponseSchema = z.object({
  paths: z.array(
    z.object({
      distance: z.number(),
      time: z.number().nonnegative(),
      ascend: z.number().optional(),
      descend: z.number().optional(),
      points: z.object({
        type: z.literal('LineString'),
        coordinates: z.array(z.array(z.number()).min(2)),
      }),
    }),
  ),
});

const modeToProfile: Record<TravelMode, string> = { foot: 'foot', bike: 'bike', car: 'car' };

// Split 3D engine coordinates into a 2D LineString + elevation profile keyed
// by progress (0..1) - the same parameter as MapLibre's line-progress.
export function splitGeometry(raw: number[][]): {
  geometry: LineString;
  profile: ElevationSample[];
} {
  const coords2d: [number, number][] = [];
  const distances: number[] = [];
  const elevations: (number | null)[] = [];
  let total = 0;

  for (const c of raw) {
    const [lng, lat, ele] = c;
    if (typeof lng !== 'number' || typeof lat !== 'number') {
      continue;
    }
    const point: [number, number] = [lng, lat];
    if (coords2d.length > 0) {
      total += haversineM(coords2d[coords2d.length - 1] as [number, number], point);
    }
    coords2d.push(point);
    distances.push(total);
    elevations.push(typeof ele === 'number' ? ele : null);
  }

  const geometry: LineString = { type: 'LineString', coordinates: coords2d };

  // No elevation anywhere -> empty profile (schema allows it; UI falls back
  // to a flat-colored line).
  if (total === 0 || !elevations.some((e) => e !== null)) {
    return { geometry, profile: [] };
  }

  const profile: ElevationSample[] = [];
  for (let i = 0; i < coords2d.length; i++) {
    const elevationM = elevations[i];
    const distanceM = distances[i];
    if (elevationM === null || elevationM === undefined || distanceM === undefined) {
      continue;
    }
    profile.push({ distanceM, elevationM, progress: distanceM / total });
  }
  return { geometry, profile };
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}

export async function requestRoute(
  baseUrl: string,
  req: RouteRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<Result<RoutingError, ComputedRoute>> {
  // Guard before touching the network - keeps error semantics in Result.
  if (req.points.length < 2) {
    return err({ kind: 'invalid_response', message: 'at least two points required' });
  }

  const url = new URL('/route', baseUrl);
  url.searchParams.set('profile', modeToProfile[req.mode]);
  for (const p of req.points) {
    url.searchParams.append('point', `${p.lat},${p.lng}`);
  }
  url.searchParams.set('points_encoded', 'false');
  url.searchParams.set('elevation', 'true');
  url.searchParams.set('instructions', 'false');

  let res: Response;
  try {
    res = await fetchImpl(url);
  } catch (e) {
    return err({ kind: 'network', message: String(e) });
  }
  if (!res.ok) {
    return err({ kind: 'engine', status: res.status, message: await safeText(res) });
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    return err({ kind: 'invalid_response', message: String(e) });
  }

  const parsed = ghResponseSchema.safeParse(json);
  if (!parsed.success) {
    return err({ kind: 'invalid_response', message: parsed.error.message });
  }
  const path = parsed.data.paths[0];
  if (!path) {
    return err({ kind: 'no_route' });
  }

  const { geometry, profile } = splitGeometry(path.points.coordinates);

  return ok({
    mode: req.mode,
    geometry,
    distanceM: path.distance,
    ascentM: path.ascend ?? 0,
    descentM: path.descend ?? 0,
    durationS: path.time / 1000,
    profile,
  });
}
