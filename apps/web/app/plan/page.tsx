import type { Metadata } from 'next';
import { RouteExplorer } from '../../components/RouteExplorer';
import { loadPublishedPois } from '../../lib/pois';
import { loadPublishedDevelopments } from '../../lib/developments';
import {
  BIGSOCHI_APP_ID,
  BIGSOCHI_DESTINATION_ID,
  BIGSOCHI_ORG_ID,
} from '../../lib/ecosystem';
import { safeJsonLd } from '../../lib/jsonLd';
import { publicPageAlternates } from '../../lib/seoMeta';
import { SITE_URL, absoluteUrl } from '../../lib/siteUrl';
import '../developments.css';
import '../relief.css';
import '../sun.css';

const description =
  'Постройте маршрут по Большому Сочи с учётом рельефа: профиль высот, время в пути, набор высоты, изохроны доступности и офлайн-карта региона.';

export const metadata: Metadata = {
  title: 'Планировщик маршрутов',
  description,
  alternates: publicPageAlternates('/plan'),
  openGraph: {
    type: 'website',
    siteName: 'BigSochi',
    locale: 'ru_RU',
    url: '/plan',
    title: 'Планировщик маршрутов Большого Сочи',
    description,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Планировщик маршрутов Большого Сочи',
    description,
  },
};

// Fullscreen planner - the map takes the full viewport under the site header
// and every functional element (search, panel, controls, offline packs) floats
// over it. No heading, no prose intro: the /features and blog pages carry
// discoverability copy; the planner earns its screen by being the tool.
export default async function PlanPage() {
  // Independent loads: the developments overlay is opt-in, so its failure must
  // not cost the planner its POIs (or vice versa). Parallel because neither
  // depends on the other.
  const [result, developmentsResult] = await Promise.all([
    loadPublishedPois(),
    loadPublishedDevelopments(),
  ]);
  const pois = result.ok ? result.value : [];
  const developments = developmentsResult.ok ? developmentsResult.value : [];
  const tilesUrl = process.env.NEXT_PUBLIC_TILES_URL ?? 'http://localhost:8080/sochi.pmtiles';

  const planUrl = absoluteUrl('/plan');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': BIGSOCHI_APP_ID,
        name: 'Планировщик маршрутов BigSochi',
        url: planUrl,
        description,
        inLanguage: 'ru-RU',
        applicationCategory: 'TravelApplication',
        operatingSystem: 'Any',
        isAccessibleForFree: true,
        provider: { '@id': BIGSOCHI_ORG_ID },
        areaServed: { '@id': BIGSOCHI_DESTINATION_ID },
        featureList: [
          'Расчёт пеших, велосипедных и автомобильных маршрутов с набором высоты',
          'Интерактивный профиль высот и рельефа',
          'Изохроны транспортной и пешей доступности 15/30/60 минут',
          'Офлайн-кэширование векторных карт региона PMTiles',
          'Слой новостроек Большого Сочи с фильтром эскроу 214-ФЗ',
        ],
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${planUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Планировщик', item: planUrl },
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
      <main className="page page--planner">
        <h1 className="sr-only">Карта и планировщик маршрутов Большого Сочи</h1>
        <RouteExplorer
          pois={pois}
          tilesUrl={tilesUrl}
          developments={developments}
          catalogAvailable={result.ok}
        />
      </main>
    </>
  );
}
