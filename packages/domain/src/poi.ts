import { z } from 'zod';
import { pointSchema } from './geo';

export const poiCategory = z.enum([
  'waterfall',
  'viewpoint',
  'trail',
  'beach',
  'park',
  'museum',
  'restaurant',
  'cave',
  'glamping',
  'resort',
  'other',
]);
export type PoiCategory = z.infer<typeof poiCategory>;

export const poiStatus = z.enum(['draft', 'published', 'archived']);
export type PoiStatus = z.infer<typeof poiStatus>;

// Marker hierarchy from docs/design/02 section 4. This is data, not styling:
// which places stay visible when the map zooms out is an editorial decision
// about the destination, so it belongs in the catalogue rather than in CSS.
//   anchor   - transport and resort hubs, visible from low zoom
//   standard - the bulk of the catalogue, clustered when dense
//   gem      - "hidden gems": deliberately promoted lesser-known places
export const poiTier = z.enum(['anchor', 'standard', 'gem']);
export type PoiTier = z.infer<typeof poiTier>;

// Structured facts feeding GEO (AI-search citability): "trail_length_m": 700, etc.
// Values stay primitive so they serialize cleanly into JSONB and Schema.org later.
export const factualAttrsSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean()]),
);
export type FactualAttrs = z.infer<typeof factualAttrsSchema>;

// A single photo attached to a POI. `url` is the only required field; the
// admin form always writes the trio. `credit` is deliberately separate from
// `caption` because it is licence-driven data (attribution to the author or
// source) that must not be silently dropped when a caption is edited.
export const photoSchema = z.object({
  url: z.string().url(),
  caption: z.string().nullable(),
  credit: z.string().nullable(),
});
export type Photo = z.infer<typeof photoSchema>;

export const poiSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().min(1),
  name: z.string().min(1),
  category: poiCategory,
  location: pointSchema,
  elevationM: z.number().nullable(),
  description: z.string().nullable(),
  factualAttrs: factualAttrsSchema,
  photos: z.array(photoSchema),
  // Soft references to starter_route.id. Curated in the admin editor. Resolved
  // to actual routes at read time; a missing id is dropped (see docs on the
  // migration - deleted routes leave a stale id here by design).
  relatedRouteIds: z.array(z.string().uuid()),
  tier: poiTier,
  status: poiStatus,
  source: z.string().nullable(),
  createdAt: z.string().datetime(),
});
export type Poi = z.infer<typeof poiSchema>;

// Insert payload: id and createdAt are assigned by the database.
export const newPoiSchema = poiSchema.omit({ id: true, createdAt: true });
export type NewPoi = z.infer<typeof newPoiSchema>;
