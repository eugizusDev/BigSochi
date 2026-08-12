import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export type Sql = ReturnType<typeof postgres>;

// Caller owns the client lifecycle (scripts must `await client.end()`).
export const createClient = (connectionString: string): Sql =>
  postgres(connectionString, { max: 10 });

export const createDatabase = (client: Sql) => drizzle(client, { schema });

export type Database = ReturnType<typeof createDatabase>;
