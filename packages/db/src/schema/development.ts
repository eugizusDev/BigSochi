import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  boolean,
  doublePrecision,
  jsonb,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { Photo } from '@bigsochi/domain';
import { geometryPoint } from '../columns';
import { developer } from './developer';

// Development (новостройка) - one buildable project at one location.
// Source of truth for the "застройщики" map layer.
// Indexes (unique slug, class, district, developer_id, GIST on geom) live in
// drizzle/0006_developments.sql.
export const development = pgTable('development', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  // Restrict, not cascade: deleting a developer that still has live projects
  // should fail loudly rather than silently erase the projects with it.
  developerId: uuid('developer_id')
    .notNull()
    .references(() => developer.id, { onDelete: 'restrict' }),
  propertyClass: text('property_class').notNull(),
  propertyType: text('property_type').notNull(),
  district: text('district').notNull(),
  locality: text('locality'),
  address: text('address').notNull(),
  geom: geometryPoint('geom').notNull(),
  // 'exact' (building hit) or 'street'. Drives a visible caveat in the UI, so
  // it is NOT NULL: an unrecorded precision would render as false confidence.
  geoPrecision: text('geo_precision').notNull().default('street'),
  // Whole rubles. bigint because the top of this market (599,4 млн) is well
  // within int8 but the ceiling should not need revisiting if a lot ever
  // prices past 2,1 млрд, which int4 would silently overflow.
  priceFromRub: bigint('price_from_rub', { mode: 'number' }),
  priceToRub: bigint('price_to_rub', { mode: 'number' }),
  pricePerM2FromRub: bigint('price_per_m2_from_rub', { mode: 'number' }),
  areaMinM2: doublePrecision('area_min_m2'),
  areaMaxM2: doublePrecision('area_max_m2'),
  buildingsCount: integer('buildings_count'),
  floorsMax: integer('floors_max'),
  unitsCount: integer('units_count'),
  readinessPercent: integer('readiness_percent'),
  deadline: text('deadline'),
  isCompleted: boolean('is_completed').notNull().default(false),
  escrow214: boolean('escrow_214').notNull().default(false),
  starRating: integer('star_rating'),
  hotelOperator: text('hotel_operator'),
  expectedYieldPercent: doublePrecision('expected_yield_percent'),
  amenities: jsonb('amenities').$type<string[]>().notNull().default([]),
  description: text('description'),
  photos: jsonb('photos').$type<Photo[]>().notNull().default([]),
  website: text('website'),
  salesPhone: text('sales_phone'),
  salesAddress: text('sales_address'),
  dataNote: text('data_note'),
  status: text('status').notNull().default('draft'),
  source: text('source'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
