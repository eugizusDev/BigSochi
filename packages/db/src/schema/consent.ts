import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { userAccount } from './user';

// Explicit consent record (152-FZ art. 9/10): accept via a row, revoke via revokedAt.
export const consent = pgTable('consent', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => userAccount.id, { onDelete: 'cascade' }),
  purpose: text('purpose').notNull(),
  policyVersion: text('policy_version').notNull(),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  ipAtGrant: text('ip_at_grant'),
});
