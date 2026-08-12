import 'server-only';
import { requestRoute } from '@bigsochi/routing-client';
import { parseEnv } from '@bigsochi/config';
import { listPublishedStarterRoutes } from '@bigsochi/db';
import type { ComputedRoute } from '@bigsochi/domain';
import { getDb } from './db';
import { STARTER_ROUTES, type StarterRoute } from './starterRoutes';

// Computes every starter route ONCE on the server instead of firing one
// /api/routing call per card from the browser.
//
// Three reasons this belongs on the server:
//   1. SEO. Distance, duration and ascent are the substance of a route page.
//      Client-fetched numbers are invisible to a crawler, so the page indexed
//      as "маршруты Сочи" carried no route data at all.
//   2. Cost. 15 cards x 1 request = 15 round trips through the BFF on every
//      visit. Here it is 15 calls to a local engine, once per ISR window.
//   3. Honesty of the failure mode. A route that stops routing shows up as a
//      typed `unavailable` entry the page can render deliberately, rather than
//      an error state that appears only after hydration.

export type StarterRouteResult =
  | { readonly kind: 'ok'; readonly starter: StarterRoute; readonly route: ComputedRoute }
  | { readonly kind: 'unavailable'; readonly starter: StarterRoute };

// The published catalogue now lives in the DB (managed in the admin cabinet).
// If the DB is unreachable we fall back to the in-repo seed list so /routes
// degrades to a still-useful page rather than an empty one.
async function loadStarterRoutes(): Promise<StarterRoute[]> {
  try {
    const rows = await listPublishedStarterRoutes(getDb());
    return rows.map((r) => ({
      slug: r.slug,
      title: r.title,
      summary: r.summary,
      mode: r.mode,
      points: r.waypoints.map((w) => ({ lng: w.lng, lat: w.lat })),
    }));
  } catch (err) {
    console.error('[routes] DB catalogue unavailable, using seed list:', err);
    return [...STARTER_ROUTES];
  }
}

export async function computeStarterRoutes(): Promise<StarterRouteResult[]> {
  const env = parseEnv();
  const routes = await loadStarterRoutes();

  // Concurrent: each call is independent and the engine answers in ~50 ms on
  // this graph, so the whole set resolves in about the time of the slowest one.
  const settled = await Promise.all(
    routes.map(async (starter): Promise<StarterRouteResult> => {
      try {
        const result = await requestRoute(env.GRAPHHOPPER_URL, {
          points: [...starter.points],
          mode: starter.mode,
        });
        return result.ok
          ? { kind: 'ok', starter, route: result.value }
          : { kind: 'unavailable', starter };
      } catch (err) {
        // The engine being down must degrade the page, not 500 it: the titles
        // and summaries are still worth serving.
        console.error(`[routes] ${starter.slug} failed to compute:`, err);
        return { kind: 'unavailable', starter };
      }
    }),
  );

  return settled;
}
