import {
  pgTable,
  uuid,
  text,
  integer,
  doublePrecision,
  jsonb,
  timestamp,
} from 'drizzle-orm/pg-core';
import { geometryPoint } from '../columns';

// Developer (застройщик) - the company behind one or more developments.
// Separate table rather than a denormalised column on `development` because a
// developer's contacts, track record and office location are shared by every
// one of its projects and change independently of them.
// Indexes (unique slug, GIST on office_geom) live in drizzle/0006_developments.sql.
export const developer = pgTable('developer', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  legalName: text('legal_name'),
  scale: text('scale').notNull().default('local'),
  officeAddress: text('office_address'),
  // Nullable: a developer whose office address never resolved still belongs in
  // the catalogue - it just does not get an office pin.
  officeGeom: geometryPoint('office_geom'),
  geoPrecision: text('geo_precision'),
  phones: jsonb('phones').$type<string[]>().notNull().default([]),
  email: text('email'),
  website: text('website'),
  projectsDelivered: integer('projects_delivered'),
  builtAreaM2: doublePrecision('built_area_m2'),
  experienceYears: integer('experience_years'),
  foundedYear: integer('founded_year'),
  erzRating: doublePrecision('erz_rating'),
  description: text('description'),
  status: text('status').notNull().default('draft'),
  source: text('source'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
