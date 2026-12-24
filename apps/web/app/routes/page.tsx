import type { Metadata } from 'next';
import { computeStarterRoutes, type StarterRouteResult } from '../../lib/computeStarterRoutes';
import {
  BIGSOCHI_DESTINATION_ID,
  BIGSOCHI_ORG_ID,
  BIGSOCHI_WEBSITE_ID,
} from '../../lib/ecosystem';
import { safeJsonLd } from '../../lib/jsonLd';
import { photoUrl } from '../../lib/photography';
import { routeHeadline } from '../../lib/routeEditorial';
import { packTrack } from '../../lib/routePlate';
import { encodeRouteState } from '../../lib/routeUrlState';
import { publicPageAlternates } from '../../lib/seoMeta';
import { SITE_URL, absoluteUrl } from '../../lib/siteUrl';
import { RouteBrowser, type BrowserRoute } from '../../components/routes/RouteBrowser';

const description =
  'Пешие, велосипедные и автомобильные маршруты по Большому Сочи: Агурские водопады, Красная Поляна, Роза Хутор, Олимпийский парк. Реальные параметры из движка: дистанция, время, набор высоты.';

export const metadata: Metadata = {
  // Bare title - the layout template appends " - BigSochi", so restating the
  // brand here would double it.
  title: 'Маршруты Большого Сочи',
  description,
  alternates: publicPageAlternates('/routes'),
  openGraph: {
    type: 'website',
    siteName: 'BigSochi',
    locale: 'ru_RU',
    url: '/routes',
    title: 'Маршруты Большого Сочи',
    description,
    images: [photoUrl('mountains')],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Маршруты Большого Сочи',
    description,
    images: [photoUrl('mountains')],
  },
};

function buildRoutesJsonLd(computed: readonly StarterRouteResult[]) {
  const routesUrl = absoluteUrl('/routes');
  // Limit ItemList payload to top 50 routes to keep initial HTML crisp while
  // giving search & generative engines full factual telemetry for top trails.
  const slice = computed.slice(0, 50);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${routesUrl}#page`,
        url: routesUrl,
        name: 'Маршруты Большого Сочи',
        description,
        inLanguage: 'ru-RU',
        isPartOf: { '@id': BIGSOCHI_WEBSITE_ID },
        about: { '@id': BIGSOCHI_DESTINATION_ID },
        publisher: { '@id': BIGSOCHI_ORG_ID },
        mainEntity: { '@id': `${routesUrl}#list` },
      },
      {
        '@type': 'ItemList',
        '@id': `${routesUrl}#list`,
        url: routesUrl,
        name: 'Готовые маршруты по Большому Сочи с параметрами рельефа',
        numberOfItems: computed.length,
        itemListElement: slice.map((entry, idx) => {
          const plannerUrl = absoluteUrl(
            `/plan?${encodeRouteState({ points: entry.starter.points, mode: entry.starter.mode })}`,
          );
          const properties = [
            {
              '@type': 'PropertyValue',
              name: 'travelMode',
              value: entry.starter.mode,
            },
            ...(entry.kind === 'ok'
              ? [
                  {
                    '@type': 'PropertyValue',
                    name: 'distanceMeters',
                    value: Math.round(entry.route.distanceM),
                    unitCode: 'MTR',
                  },
                  {
                    '@type': 'PropertyValue',
                    name: 'elevationGainMeters',
                    value: Math.round(entry.route.ascentM),
                    unitCode: 'MTR',
                  },
                  {
                    '@type': 'PropertyValue',
                    name: 'durationSeconds',
                    value: Math.round(entry.route.durationS),
                    unitCode: 'SEC',
                  },
                ]
              : []),
          ];

          return {
            '@type': 'ListItem',
            position: idx + 1,
            item: {
              '@type': 'TouristTrip',
              name: routeHeadline(entry.starter),
              description: entry.starter.summary,
              url: plannerUrl,
              provider: { '@id': BIGSOCHI_ORG_ID },
              additionalProperty: properties,
              itinerary: {
                '@type': 'ItemList',
                numberOfItems: entry.starter.points.length,
                itemListElement: entry.starter.points.map((pt, stopIdx) => ({
                  '@type': 'ListItem',
                  position: stopIdx + 1,
                  item: {
                    '@type': 'Place',
                    geo: {
                      '@type': 'GeoCoordinates',
                      latitude: pt.lat,
                      longitude: pt.lng,
                    },
                  },
                })),
              },
            },
          };
        }),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${routesUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Маршруты', item: routesUrl },
        ],
      },
    ],
  };
}

// Rendered per-request via the global force-dynamic in app/layout.tsx (the nonce
// CSP forbids static output). Route geometry is cheap to recompute and identical
// until the routing graph is rebuilt, so the lost ISR caching costs little.
export default async function RoutesPage() {
  const tilesUrl = process.env.NEXT_PUBLIC_TILES_URL ?? 'http://localhost:8080/sochi.pmtiles';

  // Computed here, not in the browser: distance, duration and ascent ARE the
  // substance of this page, and a crawler that receives only a JS shell indexes
  // none of it. It also collapses 15 client round-trips into one render.
  const computed = await computeStarterRoutes();
  const routes: BrowserRoute[] = computed.map((r) => ({
    starter: r.starter,
    route: r.kind === 'ok' ? packTrack(r.route) : null,
  }));
  const unavailable = computed.filter((r) => r.kind === 'unavailable').length;
  const jsonLd = buildRoutesJsonLd(computed);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <main className="page page--routes">
        {unavailable > 0 && (
          // Said out loud rather than quietly rendering fewer numbers: a card
          // silently missing its stats reads as a route with no stats.
          <p className="routes-head__notice" role="status">
            Для части маршрутов ({unavailable}) расчёт временно недоступен.
          </p>
        )}

        <RouteBrowser tilesUrl={tilesUrl} routes={routes} />
      </main>
    </>
  );
}
