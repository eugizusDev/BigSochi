import { z } from 'zod';
import { lineStringSchema, lngLatSchema } from './geo';

export const travelMode = z.enum(['foot', 'bike', 'car']);
export type TravelMode = z.infer<typeof travelMode>;

// A named stop on a planned route. `label` is null when the user has not typed
// a name - the UI falls back to the badge letter (A, B, C ...).
export const waypointSchema = z.object({
  id: z.string().min(1),
  point: lngLatSchema,
  label: z.string().nullable(),
});
export type Waypoint = z.infer<typeof waypointSchema>;

// An ordered list of waypoints ready to send to the routing engine.
// At least two stops are required; we cap at ten as a resource guard
// (GraphHopper cost grows with each additional via-point).
export const routePlanSchema = z.object({
  waypoints: z.array(waypointSchema).min(2).max(10),
  mode: travelMode,
});
export type RoutePlan = z.infer<typeof routePlanSchema>;

export const routeSchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid().nullable(),
  title: z.string().min(1),
  mode: travelMode,
  geometry: lineStringSchema,
  distanceM: z.number().nonnegative(),
  ascentM: z.number().nonnegative(),
  descentM: z.number().nonnegative(),
  isPublic: z.boolean(),
  isAnonymized: z.boolean(),
  createdAt: z.string().datetime(),
});
export type Route = z.infer<typeof routeSchema>;

// One sample of the elevation profile along a route. distanceM is cumulative
// from the start; progress (0..1) is the same value MapLibre exposes as
// line-progress, which makes it the shared sync currency across the line
// gradient, the elevation ribbon and scrollytelling (docs/design/05).
export const elevationSampleSchema = z.object({
  distanceM: z.number().nonnegative(),
  elevationM: z.number(),
  progress: z.number().min(0).max(1),
});
export type ElevationSample = z.infer<typeof elevationSampleSchema>;

// A route as computed by the routing engine, before it is persisted or owned.
export const computedRouteSchema = routeSchema
  .pick({
    mode: true,
    geometry: true,
    distanceM: true,
    ascentM: true,
    descentM: true,
  })
  .extend({
    durationS: z.number().nonnegative(),
    // Empty when the engine returned no elevation (e.g. flat 2D profile).
    profile: z.array(elevationSampleSchema),
  });
export type ComputedRoute = z.infer<typeof computedRouteSchema>;
