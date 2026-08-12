import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';

// A username/bcrypt-hash admin. bcrypt hashes only - never plaintext, never a
// reversible cipher. `username` is lowercase-only (enforced by CHECK in
// migration 0004) to avoid case-collision auth bugs.
export const adminUser = pgTable('admin_user', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
});
