import type { Metadata } from 'next';
import Link from 'next/link';
import { listPublishedArticles } from '@bigsochi/db';
import { getDb } from '../../lib/db';
import { absoluteUrl, SITE_URL } from '../../lib/siteUrl';
import { safeJsonLd } from '../../lib/jsonLd';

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
          <p className="hero__eyebrow">Блог</p>
          <h1 className="blog-index__title">Путешествия по Большому Сочи</h1>
          <p className="blog-index__lead">
            Маршруты, путеводители и практические советы для тех, кто едет в
            регион впервые или хочет открыть его с новой стороны.
          </p>
        </header>

        <ul className="blog-index__list" role="list">
          {articles.map((article) => (
            <li key={article.slug} className="blog-card">
              <Link href={`/blog/${article.slug}`} className="blog-card__link">
                <article>
                  <header className="blog-card__meta">
                    <time
                      dateTime={article.publishedAt ?? ''}
                      className="blog-card__date"
                    >
                      {/* publishedAt is always non-null for published rows (DB constraint) */}
                      {article.publishedAt ? formatDate(article.publishedAt) : ''}
                    </time>
                    <span className="blog-card__reading" aria-label="Время чтения">
                      {article.readingMinutes} мин
                    </span>
                  </header>
                  <h2 className="blog-card__title">{article.title}</h2>
                  <p className="blog-card__excerpt">{article.excerpt}</p>
                  <span className="blog-card__cta" aria-hidden="true">
                    Читать &rarr;
                  </span>
                </article>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
