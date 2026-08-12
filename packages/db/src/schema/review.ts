import { pgTable, uuid, text, integer, boolean, timestamp } from 'drizzle-orm/pg-core';
import { geometryPoint } from '../columns';
import { poi } from './poi';
import { userAccount } from './user';

// UGC review. author_user_id is ON DELETE SET NULL so anonymization detaches
// identity while the review stays in the graph (E-E-A-T signal survives).
export const review = pgTable('review', {
  id: uuid('id').primaryKey().defaultRandom(),
  poiId: uuid('poi_id')
    .notNull()
    .references(() => poi.id, { onDelete: 'cascade' }),
  authorUserId: uuid('author_user_id').references(() => userAccount.id, { onDelete: 'set null' }),
  rating: integer('rating').notNull(),
  body: text('body'),
  gpsVerified: boolean('gps_verified').notNull().default(false),
  verificationGeom: geometryPoint('verification_geom'),
  isAnonymized: boolean('is_anonymized').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
