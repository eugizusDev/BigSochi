import { pgTable, uuid, text, timestamp, boolean } from 'drizzle-orm/pg-core';

// The ONLY table that holds personal data (152-FZ). Anonymization strips these
// columns rather than hard-deleting the row (see src/anonymize.ts).
export const userAccount = pgTable('user_account', {
  id: uuid('id').primaryKey().defaultRandom(),
  authProvider: text('auth_provider').notNull().default('anonymous'),
  email: text('email'),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  isAnonymized: boolean('is_anonymized').notNull().default(false),
});
