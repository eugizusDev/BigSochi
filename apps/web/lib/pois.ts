import 'server-only';
import { findPoisInBounds } from '@bigsochi/db';
import { SOCHI_BOUNDS, ok, err, type Result, type Poi } from '@bigsochi/domain';
import { getDb } from './db';

export type PoiLoadError = { readonly kind: 'unavailable' };

// Returns a Result rather than swallowing failures into an empty array: an
// empty list and a broken database must not look identical to callers. The
// earlier fail-soft version hid a schema bug behind a cheerful "0 POIs".
export async function loadPublishedPois(limit = 200): Promise<Result<PoiLoadError, Poi[]>> {
  try {
    return ok(await findPoisInBounds(getDb(), SOCHI_BOUNDS, limit));
  } catch (error) {
    // Logged server-side with detail; callers get an opaque error (no
    // connection strings or stack traces leak to the client).
    console.error('[pois] load failed:', error);
    return err({ kind: 'unavailable' });
  }
}
