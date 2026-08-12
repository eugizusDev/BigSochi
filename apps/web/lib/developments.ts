import 'server-only';
import {
  listPublishedDevelopments,
  loadDevelopmentStats,
  type DevelopmentStats,
} from '@bigsochi/db';
import { ok, err, type Result, type DevelopmentWithDeveloper } from '@bigsochi/domain';
import { getDb } from './db';

export type DevelopmentLoadError = { readonly kind: 'unavailable' };

// Result rather than a fail-soft empty array, matching loadPublishedPois: an
// empty catalogue and a broken database must not render identically, or a
// schema bug hides behind a cheerful "0 объектов".
export async function loadPublishedDevelopments(): Promise<
  Result<DevelopmentLoadError, DevelopmentWithDeveloper[]>
> {
  try {
    return ok(await listPublishedDevelopments(getDb()));
  } catch (error) {
    console.error('[developments] load failed:', error);
    return err({ kind: 'unavailable' });
  }
}

export async function loadDevelopmentCatalogStats(): Promise<
  Result<DevelopmentLoadError, DevelopmentStats>
> {
  try {
    return ok(await loadDevelopmentStats(getDb()));
  } catch (error) {
    console.error('[developments] stats failed:', error);
    return err({ kind: 'unavailable' });
  }
}
