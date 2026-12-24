import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { findArticleBySlug, findPoisBySlugs } from '@bigsochi/db';
import type { Poi, LngLat } from '@bigsochi/domain';
import { getDb } from '../../../lib/db';
import { BIGSOCHI_DESTINATION_ID, BIGSOCHI_ORG_ID } from '../../../lib/ecosystem';
import { encodeRouteState } from '../../../lib/routeUrlState';
import { insideRegion } from '../../../lib/airway';
import { pluralRu, POINTS, STOPS } from '../../../lib/plural';
import { publicPageAlternates } from '../../../lib/seoMeta';
import { absoluteUrl, SITE_URL } from '../../../lib/siteUrl';
import { safeJsonLd } from '../../../lib/jsonLd';
import { blogSeoFor } from '../../../lib/blogSeo';
import { coverFor, photoUrl } from '../../../lib/photography';
import { Plate } from '../../../components/Editorial';
import { articleWordCount } from '../../../lib/articleText';
import type { Section } from '../../../content/articles';
import {
  ArticleSections,
  type ResolvedPoi,
  type PoiResolver,
} from '../../../components/blog/ArticleSections';

// No generateStaticParams on purpose: prerendering articles as static HTML (the
// build marks such routes SSG) strips the per-request CSP nonce from their
// <script> tags, and strict-dynamic then blocks all client JS - dead nav, no
// hydration (see app/layout.tsx). Under the global force-dynamic each article
// renders per-request; an unknown slug falls through to notFound() below.
type Props = { params: Promise<{ slug: string }> };

const BLOG_ID = `${SITE_URL}/blog#blog`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await findArticleBySlug(getDb(), slug);
  if (!article || article.status !== 'published') {
    // Explicit absolute title for the 404 path - relying on the template
    // fallback for a missing title is undocumented behaviour.
    return { title: { absolute: 'Статья не найдена - BigSochi' } };
  }

  const seo = blogSeoFor(slug);
  const canonical = `/blog/${slug}`;
  const images = [photoUrl(coverFor(slug))];
  const modified =
    article.updatedAt instanceof Date ? article.updatedAt.toISOString() : undefined;

  return {
    // Title template in the root layout appends " - BigSochi", so the page
    // title is the bare headline here to avoid doubling the brand.
    title: article.title,
    description: article.excerpt,
    keywords: [...seo.keywords],
    // Absolute canonical (resolved via metadataBase) + Markdown twin + RSS/JSON Feeds.
    alternates: publicPageAlternates(canonical),
    openGraph: {
      type: 'article',
      images,
      url: canonical,
      title: article.title,
      description: article.excerpt,
      siteName: 'BigSochi',
      locale: 'ru_RU',
      publishedTime: article.publishedAt ?? undefined,
      modifiedTime: modified,
      section: seo.section,
      tags: [...seo.keywords],
      authors: ['BigSochi'],
    },
    twitter: {
      card: 'summary_large_image',
      images,
      title: article.title,
      description: article.excerpt,
    },
  };
}

// Russian month names - consistent with the index page.
const MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

// --- Catalogue binding -------------------------------------------------------
//
// An itinerary stop is prose; a waypoint is data. This layer joins them by slug
// so the article can print a real elevation and hand the reader a planner link
// built from the same coordinates the router uses. A stop whose slug resolves to
// nothing is NOT an error - it renders without a map link, and the reader sees
// the gap rather than a silently shortened route.

function toLngLat(poi: Poi): LngLat {
  const [lng, lat] = poi.location.coordinates;
  return { lng, lat };
}

// Build the PoiResolver map the ArticleSections component expects.
// Fail-soft: a dead DB must not 500 an SEO landing page.
async function buildPoiResolver(sections: readonly Section[]): Promise<PoiResolver> {
  const slugs = sections.flatMap((section) =>
    section.kind === 'itinerary'
      ? section.stops.flatMap((stop) => (stop.poiSlug ? [stop.poiSlug] : []))
      : [],
  );
  if (slugs.length === 0) {
    return new Map();
  }
  try {
    const pois = await findPoisBySlugs(getDb(), slugs);
    return new Map(
      pois.map((poi) => [
        poi.slug,
        {
          point: toLngLat(poi),
          elevationM: poi.elevationM,
          plannerHref: `/plan?${encodeRouteState({ points: [toLngLat(poi)], mode: 'car' })}`,
        } satisfies ResolvedPoi,
      ]),
    );
  } catch (err) {
    // Fail soft: the article is the product here, the map links are an
    // enhancement. A dead DB must not 500 an SEO landing page.
    console.error('[blog] findPoisBySlugs failed:', err);
    return new Map();
  }
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = await findArticleBySlug(getDb(), slug);

  if (!article || article.status !== 'published') notFound();

  // Cast sections from opaque DB unknown to the domain union. The DB stores
  // exactly what we wrote (a Section[] serialised as jsonb) so this is safe.
  const sections = (article.sections as Section[]) ?? [];

  const poiResolver = await buildPoiResolver(sections);

  const seo = blogSeoFor(slug);
  const stops = sections.flatMap((s) => (s.kind === 'itinerary' ? s.stops : []));
  const totalStops = stops.length;
  const located = stops
    .flatMap((s) => {
      const resolved = s.poiSlug ? poiResolver?.get(s.poiSlug) : undefined;
      return resolved
        ? [{ point: resolved.point, elevationM: resolved.elevationM, label: s.title }]
        : [];
    })
    .slice(0, 10);
  const lngLatWaypoints = located.map((s) => s.point);
  const canFly = located.length > 1 && lngLatWaypoints.every(insideRegion);
  const mode = ['Маршруты', 'Природа'].includes(seo.section) ? 'car' : 'foot';
  const query = new URLSearchParams(encodeRouteState({ points: lngLatWaypoints, mode }));
  for (const stop of located) query.append('label', stop.label.slice(0, 70));
  if (seo.section === 'С воздуха' && canFly) query.set('air', '1');
  const plannerHref = located.length > 1 ? `/plan?${query}` : '/plan';
  query.set('air', '1');
  query.set('surface', 'satellite');
  const outline = sections.flatMap((s, i) => {
    const title = s.kind === 'heading' ? s.text : 'title' in s ? s.title : '';
    return title ? [{ title, i }] : [];
  });
  const url = absoluteUrl(`/blog/${slug}`);
  const modified =
    article.updatedAt instanceof Date ? article.updatedAt.toISOString() : article.publishedAt;

  // Linked entity @graph:
  //   Article        - rich-result payload + Speakable + GEO `mentions` Places
  //                    carrying real WGS-84 coordinates and elevation meters
  //   BreadcrumbList - Главная > Журнал > title trail
  const mentionedPlaces = located.map((stop) => ({
    '@type': 'Place',
    name: stop.label,
    containedInPlace: { '@id': BIGSOCHI_DESTINATION_ID },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: stop.point.lat,
      longitude: stop.point.lng,
      ...(stop.elevationM !== null ? { elevation: `${Math.round(stop.elevationM)} m` } : {}),
    },
  }));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${url}#article`,
        headline: article.title,
        description: article.excerpt,
        inLanguage: 'ru-RU',
        datePublished: article.publishedAt ?? undefined,
        dateModified: modified,
        wordCount: articleWordCount(sections),
        timeRequired: `PT${article.readingMinutes}M`,
        articleSection: seo.section,
        keywords: seo.keywords.join(', '),
        author: { '@type': 'Organization', '@id': BIGSOCHI_ORG_ID, name: 'BigSochi' },
        publisher: { '@id': BIGSOCHI_ORG_ID },
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        isPartOf: { '@type': 'Blog', '@id': BLOG_ID, name: 'Журнал BigSochi' },
        image: absoluteUrl(photoUrl(coverFor(slug))),
        about: [{ '@id': BIGSOCHI_DESTINATION_ID }],
        ...(mentionedPlaces.length > 0 ? { mentions: mentionedPlaces } : {}),
        speakable: {
          '@type': 'SpeakableSpecification',
          cssSelector: ['.article__title', '.article__excerpt'],
        },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${url}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Журнал', item: absoluteUrl('/blog') },
          { '@type': 'ListItem', position: 3, name: article.title, item: url },
        ],
      },
    ],
  };

  // publishedAt is always non-null for published articles (DB constraint).
  // The slug page is only reachable for published content via the public route.
  const displayDate = article.publishedAt ?? '';
  const modifiedDate =
    article.updatedAt instanceof Date ? article.updatedAt.toISOString().slice(0, 10) : '';
  const wasUpdated = modifiedDate !== '' && modifiedDate !== displayDate;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />

      <main className="page article-page">
        <header className="article__header atlas-spread">
          {/* Visible breadcrumb trail. Mirrors the BreadcrumbList JSON-LD so the
              crawler's structured trail and the user's on-page trail agree, and
              gives the reader a real way back up the hierarchy - not just to the
              blog index but to the home page. */}
          <nav className="crumbs" aria-label="Хлебные крошки">
            <ol className="crumbs__list">
              <li className="crumbs__item">
                <Link href="/" className="crumbs__link">
                  Главная
                </Link>
              </li>
              <li className="crumbs__item" aria-hidden="true">
                /
              </li>
              <li className="crumbs__item">
                <Link href="/blog" className="crumbs__link">
                  Журнал
                </Link>
              </li>
              <li className="crumbs__item" aria-hidden="true">
                /
              </li>
              {/* The current crumb is the ARTICLE TITLE, matching position 3 of
                  the BreadcrumbList JSON-LD. Google strips the breadcrumb rich
                  result when the visible trail and the structured trail
                  disagree, so these must be the same string. Truncated visually
                  via CSS; the DOM text stays the full title. */}
              <li className="crumbs__item crumbs__item--current" aria-current="page">
                {article.title}
              </li>
            </ol>
          </nav>

          <div className="article__meta">
            <span className="article__section-tag">{seo.section}</span>
            <time dateTime={displayDate} className="article__date">
              {displayDate ? formatDate(displayDate) : ''}
            </time>
            {wasUpdated && (
              <time dateTime={modifiedDate} className="article__updated">
                обновлено {formatDate(modifiedDate)}
              </time>
            )}
            <span className="article__reading">{article.readingMinutes} мин чтения</span>
          </div>

          <h1 className="article__title">{article.title}</h1>
          <p className="article__excerpt">{article.excerpt}</p>
          {canFly && (
            <div className="journal-links">
              <a href={plannerHref}>
                На карте · {located.length} {pluralRu(located.length, POINTS)}
              </a>
              <a href={`/polet/?${query}`}>Пролететь с беркутом &rarr;</a>
            </div>
          )}
          <Plate photo={coverFor(slug)} />
        </header>

        {outline.length >= 2 && (
          <details className="journal-outline">
            <summary>Содержание</summary>
            {outline.map((o) => (
              <a href={`#part-${o.i}`} key={o.i}>
                {o.title}
              </a>
            ))}
          </details>
        )}
        <div className="article__body">
          <ArticleSections sections={sections} poiResolver={poiResolver} />
        </div>

        {/* CTA: give the reader a direct path from inspiration to action. */}
        <aside className="article__plan-cta">
          <p className="article__plan-cta-text">
            {lngLatWaypoints.length >= 2
              ? 'Точки уже на карте. Посмотрите профиль высот, измените порядок остановок или выберите другой способ передвижения.'
              : 'Найдите места из статьи на карте и постройте свой маршрут с профилем высот.'}
          </p>
          <Link href={plannerHref} className="article__plan-cta-btn">
            {lngLatWaypoints.length >= 2
              ? `Открыть маршрут · ${lngLatWaypoints.length} ${pluralRu(lngLatWaypoints.length, POINTS)}`
              : 'Открыть карту'}
          </Link>
          {lngLatWaypoints.length >= 2 && lngLatWaypoints.length < totalStops && (
            // Say what was dropped rather than quietly shipping a shorter route.
            <p className="article__plan-cta-note">
              В планировщик переносятся {lngLatWaypoints.length} из {totalStops}{' '}
              {pluralRu(totalStops, STOPS)} — у остальных пока нет однозначной точки в каталоге.
            </p>
          )}
        </aside>

        {/* Back link kept below the article as a secondary exit; the breadcrumb
            at the top is the primary one. */}
        <Link href="/blog" className="article__back article__back--footer">
          &larr; Весь журнал
        </Link>
      </main>
    </>
  );
}
