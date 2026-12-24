import type { Metadata } from 'next';
import {
  PROPERTY_CLASS_LABEL,
  PROPERTY_TYPE_LABEL,
  type DevelopmentWithDeveloper,
} from '@bigsochi/domain';
import { DevelopmentExplorer } from '../../components/DevelopmentExplorer';
import { factsFor, formatBuildings } from '../../lib/developmentFacts';
import { loadPublishedDevelopments } from '../../lib/developments';
import {
  BIGSOCHI_DESTINATION_ID,
  BIGSOCHI_ORG_ID,
  BIGSOCHI_WEBSITE_ID,
  DOMAVOICE_PRO_PORTAL_ID,
} from '../../lib/ecosystem';
import { safeJsonLd } from '../../lib/jsonLd';
import { photoUrl } from '../../lib/photography';
import { publicPageAlternates } from '../../lib/seoMeta';
import { SITE_URL, absoluteUrl } from '../../lib/siteUrl';
import '../developments.css';

const description =
  'Карта новостроек Большого Сочи: жилые комплексы, апарт-отели и курортные кластеры с координатами, ценами, классом и застройщиком. Фильтры по классу, району и продажам через эскроу-счета по 214-ФЗ.';

export const metadata: Metadata = {
  title: 'Новостройки и застройщики Большого Сочи',
  description,
  alternates: publicPageAlternates('/developments'),
  openGraph: {
    type: 'website',
    siteName: 'BigSochi',
    locale: 'ru_RU',
    url: '/developments',
    title: 'Новостройки и застройщики Большого Сочи',
    description,
    images: [photoUrl('city')],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Новостройки и застройщики Большого Сочи',
    description,
    images: [photoUrl('city')],
  },
};

function buildDevelopmentsJsonLd(developments: readonly DevelopmentWithDeveloper[]) {
  const devUrl = absoluteUrl('/developments');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${devUrl}#page`,
        url: devUrl,
        name: 'Новостройки и застройщики Большого Сочи',
        description,
        inLanguage: 'ru-RU',
        isPartOf: { '@id': BIGSOCHI_WEBSITE_ID },
        about: { '@id': BIGSOCHI_DESTINATION_ID },
        publisher: { '@id': BIGSOCHI_ORG_ID },
        maintainer: { '@id': DOMAVOICE_PRO_PORTAL_ID },
        mainEntity: { '@id': `${devUrl}#list` },
      },
      {
        '@type': 'ItemList',
        '@id': `${devUrl}#list`,
        url: devUrl,
        name: 'Реестр новостроек и апарт-отелей Большого Сочи',
        numberOfItems: developments.length,
        itemListElement: developments.map((dev, index) => {
          const [lng, lat] = dev.location.coordinates;
          const hasPrice = dev.priceFromRub !== null || dev.priceToRub !== null;
          const facts = factsFor(dev.slug);
          const buildings = facts ? formatBuildings(facts) : null;
          return {
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'ApartmentComplex',
              name: dev.name,
              url: `${devUrl}?tour=${dev.slug}`,
              ...(dev.description !== null ? { description: dev.description } : {}),
              address: {
                '@type': 'PostalAddress',
                streetAddress: dev.address,
                addressLocality: dev.locality ?? dev.district,
                addressRegion: 'Краснодарский край',
                addressCountry: 'RU',
              },
              geo: {
                '@type': 'GeoCoordinates',
                latitude: lat,
                longitude: lng,
              },
              brand: {
                '@type': 'Organization',
                name: dev.developerName,
              },
              additionalProperty: [
                {
                  '@type': 'PropertyValue',
                  name: 'propertyClass',
                  value: PROPERTY_CLASS_LABEL[dev.propertyClass],
                },
                {
                  '@type': 'PropertyValue',
                  name: 'propertyType',
                  value: PROPERTY_TYPE_LABEL[dev.propertyType],
                },
                {
                  '@type': 'PropertyValue',
                  name: 'escrow214FZ',
                  value: dev.escrow214,
                },
                ...(buildings !== null
                  ? [{ '@type': 'PropertyValue', name: 'buildingsAndFloors', value: buildings }]
                  : []),
                ...(dev.deadline !== null
                  ? [{ '@type': 'PropertyValue', name: 'deliveryDeadline', value: dev.deadline }]
                  : []),
              ],
              ...(hasPrice
                ? {
                    offers: {
                      '@type': 'AggregateOffer',
                      priceCurrency: 'RUB',
                      ...(dev.priceFromRub !== null ? { lowPrice: dev.priceFromRub } : {}),
                      ...(dev.priceToRub !== null ? { highPrice: dev.priceToRub } : {}),
                    },
                  }
                : {}),
            },
          };
        }),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${devUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Новостройки', item: devUrl },
        ],
      },
    ],
  };
}

// Rendered per-request via the global force-dynamic in app/layout.tsx (the
// nonce CSP forbids static output). Every figure the explorer prints is a live
// catalogue count, so per-request rendering keeps it current.
export default async function DevelopmentsPage() {
  const result = await loadPublishedDevelopments();
  const developments = result.ok ? result.value : [];
  const tilesUrl = process.env.NEXT_PUBLIC_TILES_URL ?? 'http://localhost:8080/sochi.pmtiles';
  const jsonLd = buildDevelopmentsJsonLd(developments);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <main className="page page--developments">
        <DevelopmentExplorer
          developments={developments}
          tilesUrl={tilesUrl}
          catalogAvailable={result.ok}
        />
      </main>
    </>
  );
}
