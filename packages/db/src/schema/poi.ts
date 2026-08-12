import { pgTable, uuid, text, doublePrecision, jsonb, timestamp } from 'drizzle-orm/pg-core';
import type { FactualAttrs, Photo } from '@bigsochi/domain';
import { geometryPoint } from '../columns';

// Point of interest - source of truth for the map and (later) GEO pages.
// Indexes (unique slug, category, GIST on geom) live in drizzle/0000_init.sql.
export const poi = pgTable('poi', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  geom: geometryPoint('geom').notNull(),
  elevationM: doublePrecision('elevation_m'),
  description: text('description'),
  factualAttrs: jsonb('factual_attrs').$type<FactualAttrs>().notNull(),
  // Added in migration 0005. Array of {url, caption?, credit?}, validated at
  // write time by zod (photoSchema in @bigsochi/domain).
  photos: jsonb('photos').$type<Photo[]>().notNull().default([]),
  // Added in migration 0005. Soft-linked starter_route.id list; deleted routes
  // remain here as stale ids and are dropped on read.
  relatedRouteIds: jsonb('related_route_ids').$type<string[]>().notNull().default([]),
  tier: text('tier').notNull().default('standard'),
  status: text('status').notNull().default('draft'),
  source: text('source'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // Added in migration 0004. Trigger-maintained; the app never writes it directly.
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
