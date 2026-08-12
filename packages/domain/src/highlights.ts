import { z } from 'zod';
import { poiSchema } from './poi';
import { haversineM, type LngLat } from './geo';

// A gem worth a detour, with the cost of taking it.
export const gemSuggestionSchema = z.object({
  poi: poiSchema,
  // Index in the waypoint list where the stop should be inserted (1..n-1:
  // never before the start or after the finish).
  insertIndex: z.number().int().min(1),
  // Extra time and distance versus the original route.
  detourS: z.number().nonnegative(),
  detourM: z.number().nonnegative(),
});
export type GemSuggestion = z.infer<typeof gemSuggestionSchema>;

// Heuristic: pick the segment whose "triangle inequality excess" is smallest
// (haversine(a,c) + haversine(c,b) - haversine(a,b)) to avoid running the
// routing engine once per (candidate x position) combination before we even
// know which position wins. The actual detour is verified by a real routing
// call after the best index is chosen.
export function bestInsertIndex(waypoints: readonly LngLat[], candidate: LngLat): number {
  const c: [number, number] = [candidate.lng, candidate.lat];
  let bestIndex = 1;
  let bestCost = Infinity;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    // Both a and b are guaranteed by the LngLat type, but a defensive check
    // keeps TypeScript strict mode satisfied without `!`.
    if (!a || !b) {
      continue;
    }
    const av: [number, number] = [a.lng, a.lat];
    const bv: [number, number] = [b.lng, b.lat];
    const cost = haversineM(av, c) + haversineM(c, bv) - haversineM(av, bv);
    if (cost < bestCost) {
      bestCost = cost;
      bestIndex = i + 1;
    }
  }

  return bestIndex;
}
