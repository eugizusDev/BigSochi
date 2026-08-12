import { pgTable, uuid, text, doublePrecision, boolean, timestamp } from 'drizzle-orm/pg-core';
import { geometryLineString } from '../columns';
import { userAccount } from './user';

// User-built itinerary as a GPS track. owner_user_id is nullable with
// ON DELETE SET NULL so the route survives account anonymization.
export const route = pgTable('route', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerUserId: uuid('owner_user_id').references(() => userAccount.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  mode: text('mode').notNull(),
  geom: geometryLineString('geom').notNull(),
  distanceM: doublePrecision('distance_m').notNull(),
  ascentM: doublePrecision('ascent_m').notNull().default(0),
  descentM: doublePrecision('descent_m').notNull().default(0),
  isPublic: boolean('is_public').notNull().default(true),
  isAnonymized: boolean('is_anonymized').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
