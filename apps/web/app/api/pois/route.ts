import { NextResponse } from 'next/server';
import { loadPublishedPois } from '../../../lib/pois';

// Phase-0 BFF read path. A dedicated apps/api (Hono) is extracted in Phase 5.
export async function GET() {
  const result = await loadPublishedPois(5000);
  if (!result.ok) {
    // 503, not an empty 200: a degraded datastore must be visible to clients
    // and to uptime checks.
    return NextResponse.json({ error: 'poi_store_unavailable' }, { status: 503 });
  }
  return NextResponse.json({ pois: result.value });
}
