import { listPublishedStarterRoutes } from '@bigsochi/db';
import { getDb } from './db';

// Route payload for the 3D feature scene, kept deliberately minimal - the scene
// only needs the polyline, not the title/summary/mode metadata that the /routes
// list renders. Mirrors the heroPois.ts contract: ship geometry, nothing else.

export type HeroRoute = {
  readonly mode: 'foot' | 'bike' | 'car';
  readonly points: readonly { readonly lng: number; readonly lat: number }[];
};

// Eight ribbons is the ceiling before the massif reads as spaghetti rather than
// as "routes that follow the relief". Routes with the richest geometry (the
// resampled Komoot tracks carry 10 points; curated ones carry 2-3) drape most
// convincingly, so the picker prefers point count over admin position here.
const MAX_ROUTES = 8;
const MIN_POINTS = 3;

export async function loadHeroRoutes(): Promise<HeroRoute[]> {
  try {
    const rows = await listPublishedStarterRoutes(getDb());
    const usable = rows
      .map((r) => {
        // postgres-js parses jsonb to a JS array already, but a re-serialised
        // string can slip through some driver paths - normalise both.
        const wp = typeof r.waypoints === 'string' ? JSON.parse(r.waypoints) : r.waypoints;
        const points = Array.isArray(wp)
          ? wp
              .filter(
                (p): p is { lng: number; lat: number } =>
                  p != null && typeof p.lng === 'number' && typeof p.lat === 'number',
              )
              .map((p) => ({ lng: p.lng, lat: p.lat }))
          : [];
        return { mode: r.mode, points };
      })
      .filter((r) => r.points.length >= MIN_POINTS)
      .sort((a, b) => b.points.length - a.points.length)
      .slice(0, MAX_ROUTES);
    return usable;
  } catch (err) {
    console.error('[hero3d] loadHeroRoutes failed:', err);
    return [];
  }
}
