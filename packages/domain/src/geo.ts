import { z } from 'zod';

// A single coordinate. Longitude/latitude with WGS84 (EPSG:4326) ranges.
export const lngLatSchema = z.object({
  lng: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
});
export type LngLat = z.infer<typeof lngLatSchema>;

// GeoJSON geometries carried across the DB boundary (converted to/from PostGIS
// via ST_AsGeoJSON / ST_GeomFromGeoJSON in packages/db). Coordinates are [lng, lat].
export const pointSchema = z.object({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
});
export type Point = z.infer<typeof pointSchema>;

export const lineStringSchema = z.object({
  type: z.literal('LineString'),
  coordinates: z.array(z.tuple([z.number(), z.number()])).min(2),
});
export type LineString = z.infer<typeof lineStringSchema>;

export const polygonSchema = z.object({
  type: z.literal('Polygon'),
  coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))).min(1),
});
export type Polygon = z.infer<typeof polygonSchema>;

// Reachability area from a point within a time budget (docs/design/02 s.5).
// Served by the self-hosted GraphHopper /isochrone endpoint.
export const isochroneSchema = z.object({
  timeLimitS: z.number().positive(),
  geometry: polygonSchema,
});
export type Isochrone = z.infer<typeof isochroneSchema>;

export const boundsSchema = z.object({
  minLng: z.number(),
  minLat: z.number(),
  maxLng: z.number(),
  maxLat: z.number(),
});
export type Bounds = z.infer<typeof boundsSchema>;

// Rough bounding box of Greater Sochi - a cheap sanity guard for ingested POIs.
export const SOCHI_BOUNDS: Bounds = {
  minLng: 38.9,
  minLat: 43.3,
  maxLng: 40.4,
  maxLat: 44.1,
};

export const isWithinBounds = (p: LngLat, b: Bounds): boolean =>
  p.lng >= b.minLng && p.lng <= b.maxLng && p.lat >= b.minLat && p.lat <= b.maxLat;

const EARTH_RADIUS_M = 6371000;

// Great-circle distance between two [lng, lat] pairs. Precise enough for track
// distances; a routing engine's own total stays authoritative when available.
export function haversineM(a: readonly [number, number], b: readonly [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(s));
}

// Cumulative distance at each vertex, plus the total. Computed once per route
// so scrubbing stays O(log n) rather than re-walking the line every frame.
export function cumulativeDistances(line: LineString): {
  readonly distances: number[];
  readonly totalM: number;
} {
  const distances: number[] = [];
  let total = 0;
  for (let i = 0; i < line.coordinates.length; i++) {
    if (i > 0) {
      const prev = line.coordinates[i - 1];
      const cur = line.coordinates[i];
      if (prev && cur) {
        total += haversineM(prev, cur);
      }
    }
    distances.push(total);
  }
  return { distances, totalM: total };
}

// Position at a fraction (0..1) along the line, linearly interpolated inside
// the containing segment. `progress` is the same parameter MapLibre exposes as
// line-progress, which is what keeps the map, the elevation ribbon and the
// narrative in sync (docs/design/05).
export function pointAtProgress(
  line: LineString,
  progress: number,
  precomputed?: { readonly distances: number[]; readonly totalM: number },
): [number, number] | null {
  const coords = line.coordinates;
  if (coords.length === 0) {
    return null;
  }
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (!first || !last) {
    return null;
  }
  const { distances, totalM } = precomputed ?? cumulativeDistances(line);
  if (totalM === 0) {
    return [first[0], first[1]];
  }
  const target = Math.min(Math.max(progress, 0), 1) * totalM;

  // Binary search for the first vertex at or past the target distance.
  let lo = 0;
  let hi = distances.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((distances[mid] ?? 0) < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (lo === 0) {
    return [first[0], first[1]];
  }
  const a = coords[lo - 1];
  const b = coords[lo];
  const da = distances[lo - 1] ?? 0;
  const db = distances[lo] ?? 0;
  if (!a || !b) {
    return [last[0], last[1]];
  }
  const span = db - da;
  const t = span > 0 ? (target - da) / span : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
