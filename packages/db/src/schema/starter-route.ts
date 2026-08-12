import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
} from 'drizzle-orm/pg-core';

// Curated route shown on /routes (was apps/web/lib/starterRoutes.ts).
// `waypoints` is a JSONB array of {lng, lat}. `position` orders the list on
// the public page; lower first.
export const starterRoute = pgTable('starter_route', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  mode: text('mode').notNull(),
  status: text('status').notNull().default('draft'),
  position: integer('position').notNull().default(0),
  waypoints: jsonb('waypoints').notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
