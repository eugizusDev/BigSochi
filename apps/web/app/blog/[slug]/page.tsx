import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { findArticleBySlug, findPoisBySlugs } from '@bigsochi/db';
import type { Poi, LngLat } from '@bigsochi/domain';
import { getDb } from '../../../lib/db';
import { encodeRouteState } from '../../../lib/routeUrlState';
import { pluralRu, POINTS, STOPS } from '../../../lib/plural';
import { absoluteUrl, SITE_URL } from '../../../lib/siteUrl';
import { safeJsonLd } from '../../../lib/jsonLd';
import { blogSeoFor } from '../../../lib/blogSeo';
import { articleWordCount } from '../../../lib/articleText';
import type { Section } from '../../../content/articles';
import { ArticleSections, type ResolvedPoi, type PoiResolver } from '../../../components/blog/ArticleSections';

// No generateStaticParams on purpose: prerendering articles as static HTML (the
// build marks such routes SSG) strips the per-request CSP nonce from their
// <script> tags, and strict-dynamic then blocks all client JS - dead nav, no
// hydration (see app/layout.tsx). Under the global force-dynamic each article
// renders per-request; an unknown slug falls through to notFound() below.
type Props = { params: Promise<{ slug: string }> };

const ORG_ID = `${SITE_URL}/#organization`;
const BLOG_ID = `${SITE_URL}/blog#blog`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await findArticleBySlug(getDb(), slug);
  if (!article) {
    // Explicit absolute title for the 404 path - relying on the template
    // fallback for a missing title is undocumented behaviour.
    return { title: { absolute: 'Статья не найдена - BigSochi' } };
  }

  const seo = blogSeoFor(slug);
  const canonical = `/blog/${slug}`;
  const modified =
    article.updatedAt instanceof Date ? article.updatedAt.toISOString() : undefined;

  return {
    // Title template in the root layout appends " - BigSochi", so the page
    // title is the bare headline here to avoid doubling the brand.
    title: article.title,
    description: article.excerpt,
    keywords: [...seo.keywords],
    // Absolute canonical (resolved via metadataBase) - the single URL a crawler
    // should index for this article, killing any query-string duplicates.
    alternates: { canonical },
    openGraph: {
      type: 'article',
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
      title: article.title,
      description: article.excerpt,
    },
  };
}

// Russian month names - consistent with the index page.
const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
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

  if (!article) notFound();

  // Cast sections from opaque DB unknown to the domain union. The DB stores
  // exactly what we wrote (a Section[] serialised as jsonb) so this is safe.
  const sections = (article.sections as Section[]) ?? [];

  const poiResolver = await buildPoiResolver(sections);

  // Collect raw LngLat waypoints for the combined planner CTA. This is separate
  // from the per-stop links (which each point to a single POI) because the CTA
  // button encodes the full route in one URL.
  const allPoiSlugs = sections.flatMap((s) =>
    s.kind === 'itinerary' ? s.stops.flatMap((st) => (st.poiSlug ? [st.poiSlug] : [])) : [],
  );
  // Resolve once more for LngLat coords we need for the combined route URL.
  // We already have a map of ResolvedPoi (elevation + plannerHref per single POI),
  // but building the combined route needs coordinates. Fetch them from DB again
  // only when there are itinerary stops - the extra round-trip is on the same
  // connection and the result is small.
  let lngLatWaypoints: LngLat[] = [];
  let totalStops = 0;
  if (allPoiSlugs.length > 0) {
    try {
      const pois = await findPoisBySlugs(getDb(), allPoiSlugs);
      const coordMap = new Map<string, LngLat>(
        pois.map((poi) => [poi.slug, toLngLat(poi)]),
      );
      lngLatWaypoints = sections.flatMap((section) =>
        section.kind === 'itinerary'
          ? section.stops.flatMap((stop) => {
              const coords = stop.poiSlug ? coordMap.get(stop.poiSlug) : undefined;
              return coords ? [coords] : [];
            })
          : [],
      );
      totalStops = sections.reduce(
        (n, section) => (section.kind === 'itinerary' ? n + section.stops.length : n),
        0,
      );
    } catch {
      // Fail soft - CTA will fall back to the plain planner link.
    }
  }

  const plannerHref =
    lngLatWaypoints.length >= 2
      ? `/plan?${encodeRouteState({ points: lngLatWaypoints, mode: 'car' })}`
      : '/plan';

  const seo = blogSeoFor(slug);
  const url = absoluteUrl(`/blog/${slug}`);
  const modified =
    article.updatedAt instanceof Date ? article.updatedAt.toISOString() : article.publishedAt;

  // A @graph of three linked entities rather than three separate <script> tags:
  //   Article       - the rich-result payload (author/publisher/dates/word count)
  //   BreadcrumbList - the Главная > Блог > title trail Google renders in SERPs
  // The Article carries a Speakable block (voice/AI-answer eligibility) and an
  // `about` node tying it to the Sochi destination entity, plus `isPartOf` the
  // Blog and `publisher`/`author` referencing the sitewide Organization @id so
  // the crawler folds them into one knowledge-graph node instead of inventing a
  // new org per article.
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
        author: { '@type': 'Organization', '@id': ORG_ID, name: 'BigSochi' },
        publisher: { '@id': ORG_ID },
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        isPartOf: { '@type': 'Blog', '@id': BLOG_ID, name: 'Блог BigSochi' },
        about: [{ '@type': 'TouristDestination', name: 'Большой Сочи' }],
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
          { '@type': 'ListItem', position: 2, name: 'Блог', item: absoluteUrl('/blog') },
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
        <header className="article__header">
          {/* Visible breadcrumb trail. Mirrors the BreadcrumbList JSON-LD so the
              crawler's structured trail and the user's on-page trail agree, and
              gives the reader a real way back up the hierarchy - not just to the
              blog index but to the home page. */}
          <nav className="crumbs" aria-label="Хлебные крошки">
            <ol className="crumbs__list">
              <li className="crumbs__item">
                <Link href="/" className="crumbs__link">Главная</Link>
              </li>
              <li className="crumbs__item" aria-hidden="true">/</li>
              <li className="crumbs__item">
                <Link href="/blog" className="crumbs__link">Блог</Link>
              </li>
              <li className="crumbs__item" aria-hidden="true">/</li>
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
        </header>

        <div className="article__body">
          <ArticleSections sections={sections} poiResolver={poiResolver} />
        </div>

        {/* CTA: give the reader a direct path from inspiration to action. */}
        <aside className="article__plan-cta">
          <p className="article__plan-cta-text">
            {lngLatWaypoints.length >= 2
              ? 'Готовы проехать этот маршрут? Планировщик уже знает точки — откройте его, чтобы получить профиль высот, расчёт времени в пути и подсказки по местам вдоль дороги.'
              : 'Готовы проехать этот маршрут? Откройте планировщик, добавьте нужные точки и получите профиль высот и расчёт времени в пути.'}
          </p>
          <Link href={plannerHref} className="article__plan-cta-btn">
            {lngLatWaypoints.length >= 2
              ? `Открыть маршрут в планировщике (${lngLatWaypoints.length} ${pluralRu(lngLatWaypoints.length, POINTS)})`
              : 'Открыть планировщик маршрутов'}
          </Link>
          {lngLatWaypoints.length >= 2 && lngLatWaypoints.length < totalStops && (
            // Say what was dropped rather than quietly shipping a shorter route.
            <p className="article__plan-cta-note">
              В планировщик переносятся {lngLatWaypoints.length} из {totalStops}{' '}
              {pluralRu(totalStops, STOPS)} — у остальных пока нет однозначной
              точки в каталоге.
            </p>
          )}
        </aside>

        {/* Back link kept below the article as a secondary exit; the breadcrumb
            at the top is the primary one. */}
        <Link href="/blog" className="article__back article__back--footer">
          &larr; Все статьи блога
        </Link>
      </main>
    </>
  );
}
