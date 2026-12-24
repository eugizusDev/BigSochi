import 'server-only';
import { findPoisBySlugs, listPublishedArticles, type ArticleRow } from '@bigsochi/db';
import type { LngLat, Poi } from '@bigsochi/domain';
import { articles as staticArticles, type Section } from '../../content/articles';
import { blogSeoFor } from '../blogSeo';
import { getDb } from '../db';
import { DOMAVOICE_BRAND_URL } from '../ecosystem';
import { coverFor, photoUrl } from '../photography';
import { encodeRouteState } from '../routeUrlState';
import { absoluteUrl } from '../siteUrl';
import { sectionsToHtml, sectionsToMarkdown, type StopLocation } from './articleRender';
import type { FeedChannel, FeedItem } from './feeds';

// Server-side builder shared by /feed.xml and /feed.json.
//
// Fail-soft contract (matching sitemap.ts): if Postgres is unreachable, fall
// back to the in-repo seed articles so syndication readers receive a valid,
// parseable feed rather than a 500 error that causes readers to unsubscribe.

function toLngLat(poi: Poi): LngLat {
  const [lng, lat] = poi.location.coordinates;
  return { lng, lat };
}

function fallbackRows(): ArticleRow[] {
  return staticArticles.map((a) => ({
    id: a.slug,
    slug: a.slug,
    title: a.title,
    excerpt: a.excerpt,
    status: 'published',
    publishedAt: a.publishedAt,
    readingMinutes: a.readingMinutes,
    sections: a.sections,
    createdAt: new Date(`${a.publishedAt}T12:00:00Z`),
    updatedAt: new Date(`${a.publishedAt}T12:00:00Z`),
  }));
}

async function loadArticlesFailSoft(): Promise<ArticleRow[]> {
  try {
    return await listPublishedArticles(getDb());
  } catch (err) {
    console.error('[feeds] listPublishedArticles failed, using static fallback:', err);
    return fallbackRows();
  }
}

async function loadStopMap(articles: readonly ArticleRow[]): Promise<Map<string, StopLocation>> {
  const slugs = new Set<string>();
  for (const article of articles) {
    const sections = (article.sections as Section[]) ?? [];
    for (const section of sections) {
      if (section.kind === 'itinerary') {
        for (const stop of section.stops) {
          if (stop.poiSlug) slugs.add(stop.poiSlug);
        }
      }
    }
  }
  if (slugs.size === 0) return new Map();

  try {
    const pois = await findPoisBySlugs(getDb(), [...slugs]);
    return new Map(
      pois.map((poi) => {
        const point = toLngLat(poi);
        return [
          poi.slug,
          {
            lat: point.lat,
            lng: point.lng,
            elevationM: poi.elevationM,
            plannerUrl: absoluteUrl(`/plan?${encodeRouteState({ points: [point], mode: 'car' })}`),
          } satisfies StopLocation,
        ];
      }),
    );
  } catch (err) {
    console.error('[feeds] findPoisBySlugs failed:', err);
    return new Map();
  }
}

export async function loadJournalFeedData(): Promise<{
  readonly channel: FeedChannel;
  readonly items: readonly FeedItem[];
}> {
  const articles = await loadArticlesFailSoft();
  const stopMap = await loadStopMap(articles);
  const resolveStop = (slug: string): StopLocation | undefined => stopMap.get(slug);

  const channel: FeedChannel = {
    title: 'Журнал BigSochi — маршруты и рельеф Большого Сочи',
    description:
      'Полевой журнал BigSochi (экосистема DomaVoice): проверенные маршруты с набором высоты, путеводители от побережья Чёрного моря до Красной Поляны и точки с координатами.',
    homeUrl: absoluteUrl('/blog'),
    rssUrl: absoluteUrl('/feed.xml'),
    jsonUrl: absoluteUrl('/feed.json'),
    llmsUrl: absoluteUrl('/llms.txt'),
    iconUrl: absoluteUrl('/brand/v1/icon-192.png'),
    language: 'ru-RU',
    author: 'BigSochi · DomaVoice',
    parentBrandUrl: DOMAVOICE_BRAND_URL,
  };

  const items: FeedItem[] = articles.map((article) => {
    const seo = blogSeoFor(article.slug);
    const sections = (article.sections as Section[]) ?? [];
    const stops = sections.flatMap((s) => (s.kind === 'itinerary' ? s.stops : []));
    const waypoints = stops
      .flatMap((s) => {
        const loc = s.poiSlug ? stopMap.get(s.poiSlug) : undefined;
        return loc ? [{ lat: loc.lat, lng: loc.lng }] : [];
      })
      .slice(0, 10);
    const mode = ['Маршруты', 'Природа'].includes(seo.section) ? 'car' : 'foot';
    const plannerUrl =
      waypoints.length >= 2
        ? absoluteUrl(`/plan?${encodeRouteState({ points: waypoints, mode })}`)
        : undefined;

    const published = article.publishedAt ?? '2026-08-02';
    const updated = article.updatedAt instanceof Date ? article.updatedAt : published;

    return {
      url: absoluteUrl(`/blog/${article.slug}`),
      markdownUrl: absoluteUrl(`/blog/${article.slug}.md`),
      ...(plannerUrl ? { plannerUrl } : {}),
      title: article.title,
      summary: article.excerpt,
      contentHtml: sectionsToHtml(sections, resolveStop),
      contentText: sectionsToMarkdown(sections, resolveStop),
      published,
      updated,
      imageUrl: absoluteUrl(photoUrl(coverFor(article.slug))),
      section: seo.section,
      tags: seo.keywords,
      readingMinutes: article.readingMinutes,
    };
  });

  return { channel, items };
}
