import type { Metadata } from 'next';
import Link from 'next/link';
import { listPublishedArticles } from '@bigsochi/db';
import { getDb } from '../../lib/db';
import { absoluteUrl, SITE_URL } from '../../lib/siteUrl';
import { safeJsonLd } from '../../lib/jsonLd';
import { blogSeoFor } from '../../lib/blogSeo';
import { FieldJournal } from '../../components/blog/FieldJournal';
import type { Section } from '../../content/articles';

export const metadata: Metadata = {
  title: 'Блог о путешествиях по Большому Сочи',
  description:
    'Маршруты, советы и путеводители по Большому Сочи: Красная Поляна, Олимпийский парк, пещеры, водопады и черноморское побережье.',
  alternates: { canonical: '/blog' },
  openGraph: {
    type: 'website',
    url: '/blog',
    siteName: 'BigSochi',
    locale: 'ru_RU',
    title: 'Блог о путешествиях по Большому Сочи',
    description:
      'Маршруты, путеводители и практические советы по Большому Сочи — от Красной Поляны до черноморского побережья.',
  },
};

// Russian month names - avoids Intl.DateTimeFormat differences between
// build-server locale and what the reader expects.
const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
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
        name: 'Блог BigSochi',
        description:
          'Маршруты, путеводители и практические советы по Большому Сочи.',
        inLanguage: 'ru-RU',
        publisher: { '@id': `${SITE_URL}/#organization` },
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
          { '@type': 'ListItem', position: 2, name: 'Блог', item: absoluteUrl('/blog') },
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
        <nav className="crumbs" aria-label="Хлебные крошки">
          <ol className="crumbs__list">
            <li className="crumbs__item">
              <Link href="/" className="crumbs__link">Главная</Link>
            </li>
            <li className="crumbs__item" aria-hidden="true">/</li>
            <li className="crumbs__item crumbs__item--current" aria-current="page">Блог</li>
          </ol>
        </nav>

        <header className="blog-index__head">
          <p className="journal-kicker">Полевой журнал · BigSochi</p>
          <h1 className="blog-index__title">Путешествия по Большому Сочи</h1>
          <p className="blog-index__lead">
            Выберите прогулку, откройте точки на карте или пролетите над ними с беркутом.
          </p>
        </header>

        <FieldJournal entries={articles.map(a => {
          const seo = blogSeoFor(a.slug);
          const sections = a.sections as Section[];
          const stops = sections.flatMap(s => s.kind === 'itinerary' ? s.stops : []);
          const headings = sections.flatMap(s => s.kind === 'heading' ? [s.text] : []);
          return {
            slug: a.slug, title: a.title, excerpt: a.excerpt, minutes: a.readingMinutes,
            date: a.publishedAt ?? '', displayDate: a.publishedAt ? formatDate(a.publishedAt) : '',
            section: seo.section, stops: Math.min(10, stops.filter(s => s.poiSlug).length),
            terms: [...seo.keywords, ...headings, ...stops.map(s => s.title)].join(' '),
          };
        })} />
      </main>
    </>
  );
}
