import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseEnv } from '@bigsochi/config';
import { requestRoute } from '@bigsochi/routing-client';

// BREAKING CHANGE: body is now { points: LngLat[], mode } instead of { from, to, mode }.
// RouteExplorer must be updated by the orchestrator to send the new shape.
// Max 10 points: a resource guard - GraphHopper cost grows with each via-point.
const lngLatSchema = z.object({ lng: z.number(), lat: z.number() });
const bodySchema = z.object({
  points: z.array(lngLatSchema).min(2).max(10),
  mode: z.enum(['foot', 'bike', 'car']),
});

// BFF -> GraphHopper. The engine is never exposed to the browser directly.
export async function POST(request: Request) {
  const json: unknown = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  const env = parseEnv();
  const result = await requestRoute(env.GRAPHHOPPER_URL, parsed.data);
  if (!result.ok) {
    // no_route is a valid answer about the world (404), not a server fault.
    const status =
      result.error.kind === 'no_route' ? 404 : result.error.kind === 'engine' ? 502 : 500;
    return NextResponse.json({ error: result.error.kind }, { status });
  }
  return NextResponse.json({ route: result.value });
}
