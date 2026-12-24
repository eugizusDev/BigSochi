import type { Metadata } from 'next';
import { JournalCover } from '../../components/blog/JournalCover';
import { coverFor, photoUrl } from '../../lib/photography';
import { listPublishedArticles } from '@bigsochi/db';
import { getDb } from '../../lib/db';
import { BIGSOCHI_DESTINATION_ID, BIGSOCHI_ORG_ID } from '../../lib/ecosystem';
import { publicPageAlternates } from '../../lib/seoMeta';
import { absoluteUrl, SITE_URL } from '../../lib/siteUrl';
import { safeJsonLd } from '../../lib/jsonLd';
import { blogSeoFor } from '../../lib/blogSeo';
import { FieldJournal } from '../../components/blog/FieldJournal';
import type { Section } from '../../content/articles';

const description =
  'Маршруты, путеводители и практические советы по Большому Сочи — от Красной Поляны до черноморского побережья.';

export const metadata: Metadata = {
  title: 'Полевой журнал о Большом Сочи',
  description:
    'Маршруты, советы и путеводители по Большому Сочи: Красная Поляна, Олимпийский парк, пещеры, водопады и черноморское побережье.',
  alternates: publicPageAlternates('/blog'),
  openGraph: {
    type: 'website',
    url: '/blog',
    siteName: 'BigSochi',
    locale: 'ru_RU',
    title: 'Полевой журнал о Большом Сочи',
    images: [photoUrl('mountains')],
    description,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Полевой журнал о Большом Сочи',
    description,
    images: [photoUrl('mountains')],
  },
};

// Russian month names - avoids Intl.DateTimeFormat differences between
// build-server locale and what the reader expects.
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

export default async function BlogIndexPage() {
  // Published articles only; fail-soft to empty list on DB error so the
  // marketing page still renders rather than showing a 500.
  let articles: Awaited<ReturnType<typeof listPublishedArticles>> = [];
  try {
    articles = await listPublishedArticles(getDb());
  } catch (err) {
    console.error('[blog] listPublishedArticles failed:', err);
  }

  // Blog + BreadcrumbList graph. The Blog node carries an ItemList of every
  // published post (with its own url + date) so a crawler discovers the whole
  // set from the index alone, and an AI answer engine can enumerate our
  // coverage without fetching each page. BreadcrumbList gives the SERP trail.
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Blog',
        '@id': `${SITE_URL}/blog#blog`,
        url: absoluteUrl('/blog'),
        name: 'Журнал BigSochi',
        description: 'Маршруты, путеводители и практические советы по Большому Сочи.',
        inLanguage: 'ru-RU',
        about: { '@id': BIGSOCHI_DESTINATION_ID },
        publisher: { '@id': BIGSOCHI_ORG_ID },
        blogPost: articles.map((a) => ({
          '@type': 'BlogPosting',
          '@id': `${absoluteUrl(`/blog/${a.slug}`)}#article`,
          headline: a.title,
          description: a.excerpt,
          url: absoluteUrl(`/blog/${a.slug}`),
          datePublished: a.publishedAt ?? undefined,
        })),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${SITE_URL}/blog#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Журнал', item: absoluteUrl('/blog') },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />

      <main className="page blog-index">
        <JournalCover articleCount={articles.length} />

        <FieldJournal
          entries={articles.map((a) => {
            const seo = blogSeoFor(a.slug);
            const sections = a.sections as Section[];
            const stops = sections.flatMap((s) => (s.kind === 'itinerary' ? s.stops : []));
            const headings = sections.flatMap((s) => (s.kind === 'heading' ? [s.text] : []));
            return {
              cover: photoUrl(coverFor(a.slug), true),
              slug: a.slug,
              title: a.title,
              excerpt: a.excerpt,
              minutes: a.readingMinutes,
              date: a.publishedAt ?? '',
              displayDate: a.publishedAt ? formatDate(a.publishedAt) : '',
              section: seo.section,
              stops: Math.min(10, stops.filter((s) => s.poiSlug).length),
              terms: [...seo.keywords, ...headings, ...stops.map((s) => s.title)].join(' '),
            };
          })}
        />
      </main>
    </>
  );
}
