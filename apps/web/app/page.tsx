import type { Metadata } from 'next';
import { countPoisByCategory, listPublishedArticles, listPublishedStarterRoutes } from '@bigsochi/db';
import { collectionNames } from '../lib/placeCategories';
import { getDb } from '../lib/db';
import {
  BIGSOCHI_DESTINATION_ID,
  BIGSOCHI_ORG_ID,
  BIGSOCHI_WEBSITE_ID,
} from '../lib/ecosystem';
import { safeJsonLd } from '../lib/jsonLd';
import { publicPageAlternates } from '../lib/seoMeta';
import { SITE_URL, absoluteUrl } from '../lib/siteUrl';
import { FlightStory } from '../components/landing/FlightStory';
import { RouteDesigner } from '../components/landing/RouteDesigner';
import { Arrow } from '../components/landing/Scenery';
import { ART } from '../components/landing/flight';
import { pluralRu, PLACES } from '../lib/plural';
import './expedition.css';
import './fieldbook.css';

const title = 'Большой Сочи — от моря до вершин | BigSochi';
const description =
  'Соберите маршрут по Большому Сочи на интерактивной карте и пролетите его с беркутом. От пляжа Ривьера через Дендрарий и Ахун до Красной Поляны.';
const images = [
  { url: `${ART}/share.jpg`, width: 1200, height: 630, alt: 'Беркут над Кавказским хребтом' },
];

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: publicPageAlternates('/', '/index.md'),
  openGraph: {
    type: 'website',
    siteName: 'BigSochi',
    locale: 'ru_RU',
    url: '/',
    title,
    description,
    images,
  },
  twitter: { card: 'summary_large_image', title, description, images },
};

const reading = ['dva-sada-sochi', 'akhun-i-agura-s-vozduha', 'mzymta-iz-doliny-k-vershinam'];

async function published<T>(query: (db: ReturnType<typeof getDb>) => Promise<T[]>): Promise<T[]> {
  try {
    return await query(getDb());
  } catch (err) {
    console.error('[landing] Failed to load published data', err);
    return [];
  }
}

function Credits() {
  return (
    <details className="exp-credits" id="flight-credits">
      <summary>Авторы фотографий и данные карты</summary>
      <p>
        <a href="https://commons.wikimedia.org/?curid=106600391">Вид с Розы Хутор</a> — Александр
        Байдуков.{' '}
        <a href="https://commons.wikimedia.org/?curid=142133890">Беркут</a> — © Giles Laurent,
        gileslaurent.com. Кадрирование, маски, поворот и цветокоррекция. Исходники и адаптации —{' '}
        <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.
      </p>
      <p>
        <a href="https://commons.wikimedia.org/?curid=96063019">Кавказские горы</a> — Oleg Afonin,
        кадрирование, <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>. Рельеф —
        NASA SRTM. Спутниковая основа содержит изменённые данные Copernicus Sentinel-2. Берег, реки
        и дороги — <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>.
      </p>
    </details>
  );
}

export default async function HomePage() {
  const [categories, routes, articles] = await Promise.all([
    published(countPoisByCategory),
    published(listPublishedStarterRoutes),
    published(listPublishedArticles),
  ]);
  const total = categories.reduce((sum, item) => sum + item.count, 0);
  const picks = reading.flatMap((slug) => articles.filter((a) => a.slug === slug));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${SITE_URL}/#webpage`,
        url: SITE_URL,
        name: title,
        description,
        inLanguage: 'ru-RU',
        isPartOf: { '@id': BIGSOCHI_WEBSITE_ID },
        about: { '@id': BIGSOCHI_DESTINATION_ID },
        publisher: { '@id': BIGSOCHI_ORG_ID },
        speakable: {
          '@type': 'SpeakableSpecification',
          cssSelector: ['#journal-heading', '.exp-index'],
        },
        hasPart: [
          { '@type': 'WebPage', name: 'Планировщик маршрутов', url: absoluteUrl('/plan') },
          { '@type': 'CollectionPage', name: 'Готовые маршруты', url: absoluteUrl('/routes') },
          { '@type': 'CollectionPage', name: 'Каталог мест', url: absoluteUrl('/places') },
          { '@type': 'CollectionPage', name: 'Новостройки Сочи', url: absoluteUrl('/developments') },
          { '@type': 'Blog', name: 'Журнал BigSochi', url: absoluteUrl('/blog') },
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
      <main className="expedition">
        <FlightStory />
        <div className="exp-book">
          <RouteDesigner />
          <section className="exp-journal" aria-labelledby="journal-heading">
            <a className="exp-photo" href="/blog/sochi-s-vysoty-berkuta">
              <img src={`${ART}/peaks.webp`} width="1344" height="890" loading="lazy" alt="" />
              <span>
                Сочи с высоты беркута <Arrow />
              </span>
            </a>
            <div>
              <div className="exp-tag">Журнал BigSochi</div>
              <h2 id="journal-heading">
                С земли <em>и с воздуха</em>
              </h2>
              {picks.map((a) => (
                <a className="exp-article" href={`/blog/${a.slug}`} key={a.slug}>
                  <span>{a.title}</span>
                  <small>{a.readingMinutes} мин</small>
                  <Arrow />
                </a>
              ))}
              <a className="exp-link" href="/blog">
                Весь журнал {articles.length > 0 && `· ${articles.length}`}
              </a>
            </div>
          </section>
          <section className="exp-index" aria-label="Каталог Большого Сочи">
            <a href="/places">
              {total > 0
                ? `${total.toLocaleString('ru-RU')} ${pluralRu(total, PLACES)}`
                : 'Каталог мест'}{' '}
              <Arrow />
            </a>
            <a href="/routes">
              Готовые маршруты {routes.length > 0 && `· ${routes.length}`} <Arrow />
            </a>
            <a href="/developments">
              Новостройки <Arrow />
            </a>
          </section>
          <nav className="exp-categories" aria-label="Категории мест">
            {categories
              .filter((row) => row.count >= 5)
              .map((row) => (
                <a key={row.category} href={`/places/${row.category}`}>
                  {collectionNames[row.category]} <span>{row.count.toLocaleString('ru-RU')}</span>
                </a>
              ))}
          </nav>
          <Credits />
        </div>
      </main>
    </>
  );
}
