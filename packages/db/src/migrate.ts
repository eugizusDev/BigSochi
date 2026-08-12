// Minimal forward-only migration runner: applies drizzle/*.sql in order inside
// transactions and records them in _migrations. Transparent and dependency-light
// (no drizzle-kit journal needed for the hand-authored Phase-0 migration).
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'drizzle');

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL is required to run migrations');
  }
  const client = postgres(url, { max: 1 });
  try {
    await client`create table if not exists _migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )`;

    const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      const already = await client`select 1 from _migrations where name = ${file}`;
      if (already.length > 0) {
        process.stdout.write(`skip    ${file}\n`);
        continue;
      }
      const contents = await readFile(path.join(migrationsDir, file), 'utf8');
      await client.begin(async (tx) => {
        await tx.unsafe(contents);
        await tx`insert into _migrations (name) values (${file})`;
      });
      process.stdout.write(`applied ${file}\n`);
    }
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exit(1);
});
