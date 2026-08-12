import type { MetadataRoute } from 'next';
import { listPublishedArticles } from '@bigsochi/db';
import { CATEGORY_ENTRIES } from '../lib/placeCategories';
import { articles as staticArticles } from '../content/articles';
import { getDb } from '../lib/db';
import { SITE_URL } from '../lib/siteUrl';

// Without this the sitemap is prerendered at build time, freezing the article
// list to whatever existed at build - which defeats the whole point of reading
// it from the DB. force-dynamic makes it re-query per request so a newly
// published article appears in the sitemap immediately.
export const dynamic = 'force-dynamic';

// Static routes carry no publication date, so lastModified is deliberately
// omitted rather than stamped with build time: a build-time date tells crawlers
// every page changed on every deploy, which is a lie that costs crawl budget.
const STATIC_ROUTES: readonly { path: string; priority: number }[] = [
  { path: '', priority: 1 },
  { path: '/plan', priority: 0.9 },
  { path: '/routes', priority: 0.9 },
  { path: '/places', priority: 0.8 },
  { path: '/developments', priority: 0.8 },
  { path: '/blog', priority: 0.8 },
  { path: '/features', priority: 0.5 },
];

type ArticleEntry = { slug: string; lastModified: string | Date };

// The article list is the SEO payload of the whole site, so the sitemap must
// reflect what is actually published in the DB - not the in-repo static file.
// The static file held one seed article; the 12 keyword-cluster articles live
// only in the DB, so reading the file left them out of the sitemap entirely and
// crawlers never discovered them. Query the DB, fall back to the static list on
// failure so a dead DB degrades to "one article indexed" rather than an empty
// sitemap (which reads to a crawler as "the site lost all its content").
async function loadArticleEntries(): Promise<ArticleEntry[]> {
  try {
    const rows = await listPublishedArticles(getDb());
    return rows.map((a) => ({
      slug: a.slug,
      // updatedAt is trigger-maintained, so it is an honest "content changed"
      // signal a crawler can prioritise on - unlike publishedAt, which never
      // moves after launch.
      lastModified: a.updatedAt,
    }));
  } catch (err) {
    console.error('[sitemap] listPublishedArticles failed, using static fallback:', err);
    return staticArticles.map((a) => ({ slug: a.slug, lastModified: a.publishedAt }));
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const articleRows = await loadArticleEntries();

  const staticEntries = STATIC_ROUTES.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    changeFrequency: 'weekly' as const,
    priority: route.priority,
  }));

  const categoryEntries = CATEGORY_ENTRIES.map((entry) => ({
    url: `${SITE_URL}/places/${entry.slug}`,
    changeFrequency: 'weekly' as const,
    priority: 0.7,
  }));

  const articleEntries = articleRows.map((article) => ({
    url: `${SITE_URL}/blog/${article.slug}`,
    lastModified: article.lastModified,
    changeFrequency: 'monthly' as const,
    priority: 0.6,
  }));

  return [...staticEntries, ...categoryEntries, ...articleEntries];
}
