import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { FactualAttrs } from '@bigsochi/domain';
import { createClient, createDatabase, type Database, type Sql } from './client';
import { insertPoi, type PoiWriteInput } from './poiAdmin';
import { searchPlaces } from './search';

// Integration regression test for searchPlaces.
//
// Origin: a bug report claimed GET /api/search returned {"results":[]} for every
// query "including exact matches", and blamed the drizzle-orm / postgres.js text
// parameter path in searchPlaces. Investigation proved the opposite: with a valid
// UTF-8 query the whole stack (route -> searchPlaces -> drizzle -> postgres.js ->
// Postgres) returns the row correctly. The empty results only appeared when the
// TEST CLIENT sent CP1251-encoded bytes (a Windows console artifact), which the
// app correctly decodes into U+FFFD replacement characters that match nothing.
//
// This test locks in the correct behaviour: a published POI with a Cyrillic name
// is found by exact name, by prefix, and case-insensitively - exercising exactly
// the UTF-8 text-parameter path the report suspected. If that path ever regresses
// (encoding, param binding, the query, or rowToResult), this test fails.
//
// It runs against the local dev Postgres (docker compose). When no database is
// reachable - or the schema/extensions are missing - the suite skips rather than
// failing, so `pnpm test` stays green in environments without a database.

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://bigsochi:bigsochi@localhost:5432/bigsochi';

// A distinctive Cyrillic fixture that cannot collide with the seeded catalogue.
const PUBLISHED_SLUG = 'test-search-regression-published';
const PUBLISHED_NAME = 'Тестовый Каскад Регрессии';
const DRAFT_SLUG = 'test-search-regression-draft';
const DRAFT_NAME = 'Черновой Скрытый Объект';
const FIXTURE_SLUGS = [PUBLISHED_SLUG, DRAFT_SLUG] as const;

const emptyAttrs: FactualAttrs = {};

function fixtureInput(
  overrides: Partial<PoiWriteInput> & Pick<PoiWriteInput, 'slug' | 'name' | 'status'>,
): PoiWriteInput {
  return {
    category: 'waterfall',
    description: null,
    tier: 'standard',
    elevationM: null,
    lng: 39.9,
    lat: 43.5,
    factualAttrs: emptyAttrs,
    photos: [],
    relatedRouteIds: [],
    ...overrides,
  };
}

// Probe connectivity AND the required schema/extension so the suite skips (not
// fails) on a bare or absent database. Runs at collection time via top-level await.
async function probeDb(): Promise<boolean> {
  const client = createClient(DATABASE_URL);
  try {
    const rows = await client<{ ok: boolean }[]>`
      select
        to_regclass('public.poi') is not null
        and to_regclass('public.place') is not null
        and exists (select 1 from pg_extension where extname = 'pg_trgm') as ok
    `;
    return rows[0]?.ok === true;
  } catch {
    return false;
  } finally {
    await client.end({ timeout: 5 });
  }
}

// Delete fixtures by slug (covers leftovers from an interrupted run and both
// statuses in one place). Kept separate so beforeAll and afterAll share it.
async function clearFixtures(db: Database): Promise<void> {
  for (const slug of FIXTURE_SLUGS) {
    await db.execute(sql`delete from poi where slug = ${slug}`);
  }
}

const dbReady = await probeDb();
if (!dbReady) {
  // Visible signal that DB coverage was skipped (no-console is not enforced here).
  console.warn(
    `[search.integration] Postgres at ${DATABASE_URL} unreachable or schema missing; skipping searchPlaces DB regression tests.`,
  );
}

describe.skipIf(!dbReady)('searchPlaces (integration, seeded POI)', () => {
  let client: Sql;
  let db: Database;
  let publishedId: string;

  beforeAll(async () => {
    client = createClient(DATABASE_URL);
    db = createDatabase(client);
    // Idempotent: clear any fixture left by a previous interrupted run.
    await clearFixtures(db);
    publishedId = await insertPoi(
      db,
      fixtureInput({ slug: PUBLISHED_SLUG, name: PUBLISHED_NAME, status: 'published' }),
    );
    await insertPoi(db, fixtureInput({ slug: DRAFT_SLUG, name: DRAFT_NAME, status: 'draft' }));
  });

  afterAll(async () => {
    if (db) {
      await clearFixtures(db);
    }
    if (client) {
      await client.end({ timeout: 5 });
    }
  });

  it('finds a published POI by its exact Cyrillic name (the reported "exact match" case)', async () => {
    const results = await searchPlaces(db, PUBLISHED_NAME);
    expect(results.map((r) => r.id)).toContain(publishedId);
  });

  it('finds the POI by a name prefix (what typing into the search box sends)', async () => {
    const results = await searchPlaces(db, 'Тестовый Каск');
    expect(results.map((r) => r.id)).toContain(publishedId);
  });

  it('matches case-insensitively (lower() over Cyrillic)', async () => {
    const results = await searchPlaces(db, 'тестовый каскад');
    expect(results.map((r) => r.id)).toContain(publishedId);
  });

  it('returns a well-formed PlaceResult (id, name, source, numeric coordinates)', async () => {
    const results = await searchPlaces(db, PUBLISHED_NAME);
    const hit = results.find((r) => r.id === publishedId);
    expect(hit).toBeDefined();
    expect(hit?.name).toBe(PUBLISHED_NAME);
    expect(hit?.source).toBe('poi');
    expect(hit?.kind).toBe('waterfall');
    expect(hit?.lng).toBeCloseTo(39.9, 5);
    expect(hit?.lat).toBeCloseTo(43.5, 5);
  });

  it('does not return the fixture for an unrelated query', async () => {
    const results = await searchPlaces(db, 'Абракадабра Кракозябра');
    expect(results.map((r) => r.id)).not.toContain(publishedId);
  });

  it('excludes draft POIs (status = published filter)', async () => {
    const results = await searchPlaces(db, 'Черновой Скрытый');
    // The draft fixture is the only "Черновой*" row, so it must be filtered out.
    expect(results.map((r) => r.name)).not.toContain(DRAFT_NAME);
  });

  it('short-circuits queries shorter than 2 characters without hitting the DB', async () => {
    await expect(searchPlaces(db, 'Т')).resolves.toEqual([]);
  });
});
