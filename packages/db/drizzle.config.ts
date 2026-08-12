import { defineConfig } from 'drizzle-kit';

// Config for future schema-diff migrations (`pnpm db:generate`). The Phase-0
// initial migration is hand-authored SQL (drizzle/0000_init.sql) because it
// needs PostGIS geometry types + GIST indexes that a naive diff would not emit.
export default defineConfig({
  schema: './src/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://bigsochi:bigsochi@localhost:5432/bigsochi',
  },
  extensionsFilters: ['postgis'],
});
