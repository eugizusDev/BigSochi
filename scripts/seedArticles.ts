// Seed the editorial blog from the typed article files in
// apps/web/content/seed/. Idempotent: upserts on `slug`, so re-running after an
// edit updates the row in place rather than colliding with the unique index.
//
// Run:  pnpm --filter @bigsochi/db exec tsx ../../scripts/seedArticles.ts
// Env:  DATABASE_URL for the editorial database
//
// The articles are versioned as TypeScript, not as SQL, for one reason: the
// `Section` discriminated union is checked at compile time, so a malformed
// section is a build error rather than a row that renders as a blank block.

import { createClient } from '../packages/db/src/client';
import type { Article } from '../apps/web/content/articles';
import { articlesA } from '../apps/web/content/seed/articlesA';
import { articlesB } from '../apps/web/content/seed/articlesB';
import { articlesC } from '../apps/web/content/seed/articlesC';
import { fieldGuides } from '../apps/web/content/seed/fieldGuides';

const all: readonly Article[] = process.argv.includes('--guides-only')
  ? fieldGuides
  : [...articlesA, ...articlesB, ...articlesC, ...fieldGuides];

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

// Fail loudly BEFORE touching the DB. A bad slug would otherwise be rejected by
// the CHECK constraint halfway through the batch, leaving a partial seed.
function validate(articles: readonly Article[]): void {
  const seen = new Set<string>();
  for (const a of articles) {
    if (!SLUG_RE.test(a.slug)) {
      throw new Error(`bad slug: ${a.slug}`);
    }
    if (seen.has(a.slug)) {
      throw new Error(`duplicate slug: ${a.slug}`);
    }
    seen.add(a.slug);
    if (a.sections.length === 0) {
      throw new Error(`${a.slug}: no sections`);
    }
    if (a.readingMinutes <= 0) {
      throw new Error(`${a.slug}: readingMinutes must be > 0`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(a.publishedAt)) {
      throw new Error(`${a.slug}: publishedAt must be YYYY-MM-DD`);
    }
  }
}

async function main(): Promise<void> {
  validate(all);

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required to seed articles');
  const sql = createClient(url);
  let inserted = 0;
  let updated = 0;

  try {
    for (const a of all) {
      // sql.json, NOT `${JSON.stringify(...)}::jsonb`. postgres.js encodes a
      // plain string param destined for jsonb as a JSON *string*, so the cast
      // yields jsonb_typeof = 'string' and the article_sections_is_array CHECK
      // rejects the row. sql.json sends the structure itself.
      const rows = await sql<{ op: string }[]>`
        insert into article (slug, title, excerpt, status, published_at, reading_minutes, sections)
        values (
          ${a.slug}, ${a.title}, ${a.excerpt}, 'published',
          ${a.publishedAt}::date, ${a.readingMinutes},
          ${sql.json([...a.sections])}
        )
        on conflict (slug) do update set
          title = excluded.title,
          excerpt = excluded.excerpt,
          status = excluded.status,
          published_at = excluded.published_at,
          reading_minutes = excluded.reading_minutes,
          sections = excluded.sections
        returning case when xmax = 0 then 'insert' else 'update' end as op
      `;
      if (rows[0]?.op === 'insert') {
        inserted += 1;
      } else {
        updated += 1;
      }
      process.stdout.write(`  ${rows[0]?.op === 'insert' ? '+' : '~'} ${a.slug}\n`);
    }

    const [{ count }] = await sql<{ count: number }[]>`
      select count(*)::int as count from article where status = 'published'
    `;
    process.stdout.write(
      `\nseeded ${all.length} articles (${inserted} new, ${updated} updated); ` +
        `${count} published total\n`,
    );
  } finally {
    await sql.end();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`seed failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
