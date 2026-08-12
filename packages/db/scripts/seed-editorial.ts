// Seeds the article and starter_route tables from the shipped TS modules.
//
// Runs via tsx (available as a dev dep of @bigsochi/db):
//   pnpm --filter @bigsochi/db exec tsx scripts/seed-editorial.ts
//
// Idempotent - re-runs upsert on `slug`. Editors editing an article in the
// admin cabinet won't have their changes clobbered because this script is only
// meant to be run ONCE at migration time; the admin UI then owns the data.

import postgres from 'postgres';
// Direct relative imports into apps/web work here because tsx compiles TS
// on the fly and both packages sit in the same monorepo.
import { articles } from '../../../apps/web/content/articles';
import { STARTER_ROUTES } from '../../../apps/web/lib/starterRoutes';

const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgres://bigsochi:bigsochi@localhost:5432/bigsochi';

const sql = postgres(DATABASE_URL, { max: 1 });

try {
  console.log(`[seed] articles: ${articles.length}`);
  for (const a of articles) {
    await sql`
      insert into article (slug, title, excerpt, status, published_at, reading_minutes, sections)
      values (
        ${a.slug}, ${a.title}, ${a.excerpt},
        'published', ${a.publishedAt}::date, ${a.readingMinutes},
        ${sql.json(a.sections as unknown as postgres.JSONValue)}
      )
      on conflict (slug) do update set
        title = excluded.title,
        excerpt = excluded.excerpt,
        reading_minutes = excluded.reading_minutes,
        sections = excluded.sections
    `;
    console.log(`  + ${a.slug}`);
  }

  console.log(`[seed] starter_routes: ${STARTER_ROUTES.length}`);
  let position = 0;
  for (const r of STARTER_ROUTES) {
    await sql`
      insert into starter_route (slug, title, summary, mode, status, position, waypoints)
      values (
        ${r.slug}, ${r.title}, ${r.summary}, ${r.mode},
        'published', ${position},
        ${sql.json(r.points as unknown as postgres.JSONValue)}
      )
      on conflict (slug) do update set
        title = excluded.title,
        summary = excluded.summary,
        mode = excluded.mode,
        position = excluded.position,
        waypoints = excluded.waypoints
    `;
    console.log(`  + ${r.slug} (${r.mode}, ${r.points.length}pts)`);
    position += 1;
  }

  console.log('[seed] done');
} finally {
  await sql.end();
}
