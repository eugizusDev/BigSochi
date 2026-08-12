import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  date,
  timestamp,
} from 'drizzle-orm/pg-core';

// Editorial article (was apps/web/content/articles.ts). Sections are stored
// as a single JSONB array of the discriminated union defined in
// @bigsochi/domain (Section). Zod validates them at write time; the DB
// constraint only guarantees it is an array, not the union shape.
//
// `status` is text, not an ENUM: matches the poi.status convention and lets
// us add 'archived' later without ALTER TYPE gymnastics.
export const article = pgTable('article', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  excerpt: text('excerpt').notNull(),
  status: text('status').notNull().default('draft'),
  publishedAt: date('published_at'),
  readingMinutes: integer('reading_minutes').notNull().default(1),
  // Untyped at the drizzle level; the domain Section union carries the shape.
  sections: jsonb('sections').notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
