import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseEnv } from '@bigsochi/config';
import { requestRoute, type RoutingError } from '@bigsochi/routing-client';
import { findGemsNearRoute } from '@bigsochi/db';
import { bestInsertIndex, haversineM, type GemSuggestion, type LngLat } from '@bigsochi/domain';
import { getDb } from '../../../lib/db';

const lngLatSchema = z.object({ lng: z.number(), lat: z.number() });

const bodySchema = z.object({
  waypoints: z.array(lngLatSchema).min(2).max(10),
  mode: z.enum(['foot', 'bike', 'car']),
  // 20 minutes default; 1 hour hard cap - beyond that the suggestion
  // is no longer "on the way" and becomes a full detour.
  maxDetourS: z.number().nonnegative().max(3600).optional().default(1200),
  // Gems already accepted into the plan. Without this a just-added gem keeps
  // reappearing as a suggestion, because the waypoint list carries coordinates
  // rather than POI ids.
  excludePoiIds: z.array(z.string().uuid()).max(20).optional().default([]),
});

// How far from the route geometry to search for gems.
// 1500 m keeps suggestions genuinely "on the way": the route corridor is narrow
// enough to filter out distant anchors, wide enough to catch gems up a side path
// or across a ridge. Chosen empirically for the Sochi regional graph where the
// longest meaningful side-trail from a main route is ~1 km.
const SEARCH_RADIUS_M = 1500;

// Candidates fetched from the DB. We route only the first MAX_CANDIDATES and
// run all routing calls concurrently so one slow response does not serialise the
// rest. 10 candidates x ~50 ms per GH call = ~50 ms wall-clock on this graph.
const MAX_CANDIDATES = 10;

// Maximum gems returned to the UI. Sorting by detour cost first ensures the
// cheapest detours survive the cut.
const MAX_RESULTS = 5;

// A gem this close to a stop the user already picked IS that stop. Suggesting it
// produces a nonsensical "+0 min detour" to a place already on the route.
// Coordinates are the reliable signal here: a waypoint carries no POI id, so the
// client cannot always tell us which gems are already in the plan.
const SAME_PLACE_M = 150;

const isAlreadyOnRoute = (waypoints: readonly LngLat[], gem: LngLat): boolean =>
  waypoints.some((w) => haversineM([w.lng, w.lat], [gem.lng, gem.lat]) <= SAME_PLACE_M);

// Map RoutingError.kind to the HTTP status code used by all other route
// handlers. Typed against the union so a new error kind forces a decision here
// instead of silently falling through to 500.
function routingErrorStatus(kind: RoutingError['kind']): number {
  if (kind === 'no_route') return 404;
  if (kind === 'engine') return 502;
  return 500;
}

export async function POST(request: Request) {
  const json: unknown = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  const { waypoints, mode, maxDetourS, excludePoiIds } = parsed.data;
  const env = parseEnv();
  const db = getDb();

  // 1. Compute the base route the user already asked for.
  const baseResult = await requestRoute(env.GRAPHHOPPER_URL, { points: waypoints, mode });
  if (!baseResult.ok) {
    const status = routingErrorStatus(baseResult.error.kind);
    return NextResponse.json({ error: baseResult.error.kind }, { status });
  }
  const baseRoute = baseResult.value;

  // 2. Find gems near the route geometry, skipping ones already accepted.
  let candidates;
  try {
    candidates = await findGemsNearRoute(
      db,
      baseRoute.geometry,
      SEARCH_RADIUS_M,
      MAX_CANDIDATES,
      excludePoiIds,
    );
  } catch {
    // The caller gets an opaque code; no engine or SQL detail crosses the
    // boundary. Sibling handlers surface failures the same way.
    return NextResponse.json({ error: 'highlights_unavailable' }, { status: 503 });
  }

  if (candidates.length === 0) {
    return NextResponse.json({ suggestions: [] });
  }

  // 3. For each candidate, pick the cheapest insert position via straight-line
  //    heuristic, then verify with a real routing call. All calls run
  //    concurrently - a failure on one candidate must not abort the others.
  const suggestionPromises = candidates.map(async (gem): Promise<GemSuggestion | null> => {
    const gemPoint: LngLat = {
      lng: gem.location.coordinates[0],
      lat: gem.location.coordinates[1],
    };

    if (isAlreadyOnRoute(waypoints, gemPoint)) {
      return null;
    }

    const insertIndex = bestInsertIndex(waypoints, gemPoint);

    // Build the augmented waypoint list with the gem inserted.
    const augmented: LngLat[] = [
      ...waypoints.slice(0, insertIndex),
      gemPoint,
      ...waypoints.slice(insertIndex),
    ];

    const detourResult = await requestRoute(env.GRAPHHOPPER_URL, {
      points: augmented,
      mode,
    });

    if (!detourResult.ok) {
      // A candidate the engine cannot reach is simply not a suggestion. One
      // unroutable gem must never fail the whole response.
      return null;
    }

    const detourRoute = detourResult.value;
    const detourS = Math.max(0, detourRoute.durationS - baseRoute.durationS);
    const detourM = Math.max(0, detourRoute.distanceM - baseRoute.distanceM);

    if (detourS > maxDetourS) {
      return null;
    }

    return { poi: gem, insertIndex, detourS, detourM };
  });

  const settled = await Promise.all(suggestionPromises);

  // 4. Filter nulls, sort cheapest first, cap the result set.
  const suggestions: GemSuggestion[] = settled
    .filter((s): s is GemSuggestion => s !== null)
    .sort((a, b) => a.detourS - b.detourS)
    .slice(0, MAX_RESULTS);

  return NextResponse.json({ suggestions });
}
