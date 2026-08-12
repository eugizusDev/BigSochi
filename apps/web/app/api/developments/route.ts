import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listPublishedDevelopments } from '@bigsochi/db';
import { propertyClass, sochiDistrict, type DevelopmentWithDeveloper } from '@bigsochi/domain';
import { getDb } from '../../../lib/db';

// GET /api/developments[?class=<c>&district=<d>&escrow=true]
// Returns the published new-build catalogue joined to its developers - the
// source for the "застройщики" map layer.
//
// Filtering happens in memory rather than in SQL on purpose: the published set
// is ~30 rows and is read whole by the map anyway, so a per-filter query would
// add round trips and index surface for no measurable gain. Revisit if the
// catalogue grows past a few hundred rows.
const querySchema = z.object({
  class: propertyClass.optional(),
  district: sochiDistrict.optional(),
  escrow: z.enum(['true', 'false']).optional(),
});

function applyFilters(
  items: readonly DevelopmentWithDeveloper[],
  filters: z.infer<typeof querySchema>,
): DevelopmentWithDeveloper[] {
  return items.filter((d) => {
    if (filters.class && d.propertyClass !== filters.class) {
      return false;
    }
    if (filters.district && d.district !== filters.district) {
      return false;
    }
    if (filters.escrow === 'true' && !d.escrow214) {
      return false;
    }
    return true;
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    class: searchParams.get('class') ?? undefined,
    district: searchParams.get('district') ?? undefined,
    escrow: searchParams.get('escrow') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_request', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  try {
    const all = await listPublishedDevelopments(getDb());
    const developments = applyFilters(all, parsed.data);
    return NextResponse.json({ developments });
  } catch (error) {
    // Detail stays server-side; the client gets an opaque code, matching the
    // convention in the pois and search handlers. 503 rather than an empty 200
    // so a degraded datastore is visible to clients and uptime checks.
    console.error('[developments] query failed:', error);
    return NextResponse.json({ error: 'developments_unavailable' }, { status: 503 });
  }
}
