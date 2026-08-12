import { z } from 'zod';
import { ok, err, type Result, type Isochrone, type TravelMode } from '@bigsochi/domain';
import type { RoutingError } from './graphhopper';

export type IsochroneRequest = {
  readonly center: { readonly lng: number; readonly lat: number };
  readonly timeLimitS: number;
  readonly mode: TravelMode;
};

// GraphHopper's community web bundle exposes /isochrone for foot/bike/car
// (PtIsochroneResource, which needs GTFS, is a later phase). Response shape:
// { polygons: [ { type: 'Feature', properties: { bucket }, geometry: Polygon } ] }
const ghIsochroneSchema = z.object({
  polygons: z.array(
    z.object({
      geometry: z.object({
        type: z.literal('Polygon'),
        coordinates: z.array(z.array(z.array(z.number()).min(2))),
      }),
    }),
  ),
});

export async function requestIsochrone(
  baseUrl: string,
  req: IsochroneRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<Result<RoutingError, Isochrone>> {
  const url = new URL('/isochrone', baseUrl);
  url.searchParams.set('point', `${req.center.lat},${req.center.lng}`);
  url.searchParams.set('time_limit', String(req.timeLimitS));
  url.searchParams.set('profile', req.mode);
  url.searchParams.set('buckets', '1');

  let res: Response;
  try {
    res = await fetchImpl(url);
  } catch (e) {
    return err({ kind: 'network', message: String(e) });
  }
  if (!res.ok) {
    return err({ kind: 'engine', status: res.status, message: '' });
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    return err({ kind: 'invalid_response', message: String(e) });
  }

  const parsed = ghIsochroneSchema.safeParse(json);
  if (!parsed.success) {
    return err({ kind: 'invalid_response', message: parsed.error.message });
  }
  const polygon = parsed.data.polygons[0];
  if (!polygon) {
    return err({ kind: 'no_route' });
  }

  // Narrow the loose number[] rings into [lng, lat] pairs the domain expects.
  const rings: [number, number][][] = polygon.geometry.coordinates.map((ring) =>
    ring.reduce<[number, number][]>((acc, c) => {
      const [lng, lat] = c;
      if (typeof lng === 'number' && typeof lat === 'number') {
        acc.push([lng, lat]);
      }
      return acc;
    }, []),
  );

  return ok({
    timeLimitS: req.timeLimitS,
    geometry: { type: 'Polygon', coordinates: rings },
  });
}
