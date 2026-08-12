import { NextResponse } from 'next/server';
import { z } from 'zod';
import { parseEnv } from '@bigsochi/config';
import { requestIsochrone } from '@bigsochi/routing-client';

const bodySchema = z.object({
  center: z.object({ lng: z.number(), lat: z.number() }),
  // Bounded server-side: a large budget makes GraphHopper walk most of the
  // graph, so the cap is a resource guard, not a UI preference.
  timeLimitS: z.number().int().min(300).max(5400),
  mode: z.enum(['foot', 'bike', 'car']),
});

// BFF -> GraphHopper /isochrone. The engine is never called from the browser.
export async function POST(request: Request) {
  const json: unknown = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  const env = parseEnv();
  const result = await requestIsochrone(env.GRAPHHOPPER_URL, parsed.data);
  if (!result.ok) {
    const status =
      result.error.kind === 'no_route' ? 404 : result.error.kind === 'engine' ? 502 : 500;
    return NextResponse.json({ error: result.error.kind }, { status });
  }
  return NextResponse.json({ isochrone: result.value });
}
