import 'server-only';
import { parseEnv } from '@bigsochi/config';
import { createClient, createDatabase, type Database } from '@bigsochi/db';

// Cache the DB handle on globalThis so dev hot-reload does not open a new pool
// on every request.
const globalForDb = globalThis as unknown as { __bigsochiDb?: Database };

export function getDb(): Database {
  if (!globalForDb.__bigsochiDb) {
    const env = parseEnv();
    globalForDb.__bigsochiDb = createDatabase(createClient(env.DATABASE_URL));
  }
  return globalForDb.__bigsochiDb;
}
