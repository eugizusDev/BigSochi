import { NextResponse } from 'next/server';
import { z } from 'zod';
import { searchPlaces } from '@bigsochi/db';
import { getDb } from '../../../lib/db';

const querySchema = z.object({
  // Require at least 2 characters to skip the DB entirely (mirrors the guard in
  // searchPlaces, but catching it at the HTTP boundary gives a better error message).
  q: z.string().min(2).max(120),
  limit: z.coerce.number().int().min(1).max(30).optional(),
});

// GET /api/search?q=<text>[&limit=<n>]
// Returns up to `limit` (default 10) ranked place/POI results.
// 400 on bad input; 503 when the DB is unavailable (matches pois route convention).
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    q: searchParams.get('q'),
    limit: searchParams.get('limit') ?? undefined,
  });

  if (!parsed.success) {
    // Flatten errors without leaking internal paths - the field errors are safe
    // to expose (they describe the public query parameters).
    return NextResponse.json(
      { error: 'invalid_request', details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  try {
    const results = await searchPlaces(getDb(), parsed.data.q, parsed.data.limit);
    return NextResponse.json({ results });
  } catch (error) {
    // Log with detail server-side; the client gets an opaque error code only.
    // No stack traces or connection strings may leave this boundary.
    console.error('[search] query failed:', error);
    return NextResponse.json({ error: 'search_unavailable' }, { status: 503 });
  }
}
