import { sql } from 'drizzle-orm';
import type { Database } from './client';

// Article shape returned to the public site (/blog and /blog/[slug]) and to the
// admin editor. Sections come out as an already-parsed JSON value; callers cast
// it to the domain Section[] union. Kept as a plain type rather than the
// discriminated-union import so this module has no cross-app deps.
export type ArticleRow = {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly excerpt: string;
  readonly status: 'draft' | 'published';
  readonly publishedAt: string | null; // ISO date, no time
  readonly readingMinutes: number;
  readonly sections: unknown; // opaque to this layer
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

// The public /blog list only ever wants published articles, ordered by publish
// date desc. The DB has a matching partial index (0004).
// Column aliases MUST be double-quoted to preserve camelCase - postgres-js
// returns rows keyed by the SQL alias verbatim, and unquoted identifiers get
// lower-cased by Postgres, which is why unaliased snake_case columns arrive
// as `reading_minutes` and never match the `readingMinutes` field on the type.
export async function listPublishedArticles(db: Database): Promise<ArticleRow[]> {
  const rows = (await db.execute(sql`
    select id, slug, title, excerpt, status,
           to_char(published_at, 'YYYY-MM-DD') as "publishedAt",
           reading_minutes as "readingMinutes",
           sections,
           created_at as "createdAt",
           updated_at as "updatedAt"
    from article
    where status = 'published'
    order by published_at desc nulls last
  `)) as unknown as ArticleRow[];
  return rows;
}

// The admin list wants EVERY article - drafts included - ordered by "most
// recently touched" so a work-in-progress stays at the top.
export async function listAllArticles(db: Database): Promise<ArticleRow[]> {
  const rows = (await db.execute(sql`
    select id, slug, title, excerpt, status,
           to_char(published_at, 'YYYY-MM-DD') as "publishedAt",
           reading_minutes as "readingMinutes",
           sections,
           created_at as "createdAt",
           updated_at as "updatedAt"
    from article
    order by updated_at desc
  `)) as unknown as ArticleRow[];
  return rows;
}

export async function findArticleBySlug(
  db: Database,
  slug: string,
): Promise<ArticleRow | null> {
  const trimmed = slug.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const rows = (await db.execute(sql`
    select id, slug, title, excerpt, status,
           to_char(published_at, 'YYYY-MM-DD') as "publishedAt",
           reading_minutes as "readingMinutes",
           sections,
           created_at as "createdAt",
           updated_at as "updatedAt"
    from article
    where slug = ${trimmed}
    limit 1
  `)) as unknown as ArticleRow[];
  return rows[0] ?? null;
}

// Admin editor lookup by primary key. The slug is immutable once published, so
// the editor always opens a row by its stable UUID rather than the slug.
export async function findArticleById(
  db: Database,
  id: string,
): Promise<ArticleRow | null> {
  const trimmed = id.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const rows = (await db.execute(sql`
    select id, slug, title, excerpt, status,
           to_char(published_at, 'YYYY-MM-DD') as "publishedAt",
           reading_minutes as "readingMinutes",
           sections,
           created_at as "createdAt",
           updated_at as "updatedAt"
    from article
    where id = ${trimmed}
    limit 1
  `)) as unknown as ArticleRow[];
  return rows[0] ?? null;
}

export type ArticleInput = {
  readonly slug: string;
  readonly title: string;
  readonly excerpt: string;
  readonly status: 'draft' | 'published';
  readonly publishedAt: string | null; // ISO date; must be null when status=draft
  readonly readingMinutes: number;
  readonly sections: unknown;
};

// Insert a new article. Returns the new id. The DB will reject a slug that is
// already taken (unique constraint) or malformed (CHECK); callers surface those
// errors to the form.
export async function insertArticle(
  db: Database,
  input: ArticleInput,
): Promise<string> {
  const rows = (await db.execute(sql`
    insert into article (slug, title, excerpt, status, published_at, reading_minutes, sections)
    values (
      ${input.slug}, ${input.title}, ${input.excerpt},
      ${input.status},
      ${input.publishedAt ? sql`${input.publishedAt}::date` : sql`null`},
      ${input.readingMinutes},
      ${JSON.stringify(input.sections)}::jsonb
    )
    returning id
  `)) as unknown as { id: string }[];
  const row = rows[0];
  if (!row) {
    // Impossible with `returning id`; guarded so callers do not have to.
    throw new Error('insertArticle returned no row');
  }
  return row.id;
}

export async function updateArticle(
  db: Database,
  id: string,
  input: ArticleInput,
): Promise<void> {
  await db.execute(sql`
    update article set
      slug = ${input.slug},
      title = ${input.title},
      excerpt = ${input.excerpt},
      status = ${input.status},
      published_at = ${input.publishedAt ? sql`${input.publishedAt}::date` : sql`null`},
      reading_minutes = ${input.readingMinutes},
      sections = ${JSON.stringify(input.sections)}::jsonb
    where id = ${id}
  `);
}

export async function deleteArticle(db: Database, id: string): Promise<void> {
  await db.execute(sql`delete from article where id = ${id}`);
}
