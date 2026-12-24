import type { Metadata } from 'next';
import Link from 'next/link';
import { Panorama, PhotoCredits } from '../../components/Editorial';
import {
  BIGSOCHI_APP_ID,
  BIGSOCHI_DESTINATION_ID,
  BIGSOCHI_ORG_ID,
  BIGSOCHI_WEBSITE_ID,
} from '../../lib/ecosystem';
import { AEO_FAQ_ITEMS } from '../../lib/faqContent';
import { FEATURES, DATA_SOURCES } from '../../lib/featureList';
import { safeJsonLd } from '../../lib/jsonLd';
import { photoUrl } from '../../lib/photography';
import { publicPageAlternates } from '../../lib/seoMeta';
import { SITE_URL, absoluteUrl } from '../../lib/siteUrl';

const description =
  'Как спланировать поездку по Большому Сочи: найдите места на карте, сравните маршруты и перепады высот, сохраните путь офлайн и пролетите над ним с беркутом.';

export const metadata: Metadata = {
  title: 'Возможности планировщика и источники данных',
  description,
  alternates: publicPageAlternates('/features'),
  openGraph: {
    type: 'website',
    siteName: 'BigSochi',
    locale: 'ru_RU',
    url: '/features',
    title: 'Возможности BigSochi — маршруты и рельеф Большого Сочи',
    description,
    images: [photoUrl('mountains')],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Возможности BigSochi — маршруты и рельеф Большого Сочи',
    description,
    images: [photoUrl('mountains')],
  },
};

// Path data for each feature id. Drawn on a 24x24 grid, stroke-based.
const FEATURE_ICON: Readonly<Record<string, string>> = {
  'terrain-routing': 'M3 18 Q7 10 11 13 Q15 16 19 8 M19 8 L22 11 M19 8 L16 11',
  'elevation-profile': 'M2 18 L6 10 L10 14 L14 6 L18 12 L22 8 M2 21 H22 M8 18 V21 M14 18 V21',
  'sun-and-shade':
    'M12 7 a5 5 0 1 0 0 10 a5 5 0 1 0 0 -10 M12 2 V4 M12 20 V22 M4.93 4.93 L6.34 6.34 M17.66 17.66 L19.07 19.07 M2 12 H4 M20 12 H22 M4.93 19.07 L6.34 17.66 M17.66 6.34 L19.07 4.93',
  'multi-waypoint':
    'M12 3 C12 3 8 7 8 10.5 C8 12.9 10 14 12 14 C14 14 16 12.9 16 10.5 C16 7 12 3 12 3Z M12 14 L12 21 M9 21 H15 M5 9 C5 9 2 11 2 13.5 C2 15.5 3.5 16.5 5 16.5 M19 9 C19 9 22 11 22 13.5 C22 15.5 20.5 16.5 19 16.5',
  'poi-search':
    'M11 4 C7.1 4 4 7.1 4 11 C4 14.9 7.1 18 11 18 C14.9 18 18 14.9 18 11 C18 7.1 14.9 4 11 4Z M16 16 L21 21',
  'gem-suggestions':
    'M12 2 L15.09 8.26 L22 9.27 L17 14.14 L18.18 21.02 L12 17.77 L5.82 21.02 L7 14.14 L2 9.27 L8.91 8.26 Z',
  isochrones:
    'M12 12 m-9 0 a9 9 0 0 1 9-9 M12 12 m-6 0 a6 6 0 0 1 6-6 M12 12 m-3 0 a3 3 0 0 1 3-3 M12 3 V1 M21 12 H23 M12 21 V23',
  basemaps:
    'M2 5 L12 2 L22 5 L22 19 L12 22 L2 19 Z M12 2 V22 M2 5 L12 8 L22 5 M2 12 L12 15 L22 12',
  'offline-map':
    'M12 2 C8.7 2 5.8 3.6 4 6.1 L4 6 C2.7 7.5 2 9.4 2 11.5 C2 16.2 5.8 20 10.5 20 L12 20 M15 3.5 C17.5 4.5 19.5 6.5 20.5 9 M17 13 L21 17 L17 21 M21 17 H13',
  'self-hosted':
    'M3 9 L12 4 L21 9 V15 L12 20 L3 15 Z M12 4 V20 M3 9 L12 14 L21 9 M3 15 L12 20 M21 15 L12 20',
};

export default function FeaturesPage() {
  const featuresUrl = absoluteUrl('/features');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'AboutPage',
        '@id': `${featuresUrl}#about`,
        url: featuresUrl,
        name: 'О проекте BigSochi — возможности и источники данных',
        description,
        inLanguage: 'ru-RU',
        isPartOf: { '@id': BIGSOCHI_WEBSITE_ID },
        about: [{ '@id': BIGSOCHI_DESTINATION_ID }, { '@id': BIGSOCHI_APP_ID }],
        publisher: { '@id': BIGSOCHI_ORG_ID },
        speakable: {
          '@type': 'SpeakableSpecification',
          cssSelector: ['.atlas-lead', '#feat-faq-title', '.feat-faq__answer'],
        },
      },
      {
        '@type': 'WebApplication',
        '@id': BIGSOCHI_APP_ID,
        name: 'BigSochi',
        url: absoluteUrl('/plan'),
        applicationCategory: 'TravelApplication',
        operatingSystem: 'Any',
        isAccessibleForFree: true,
        inLanguage: 'ru-RU',
        provider: { '@id': BIGSOCHI_ORG_ID },
        featureList: FEATURES.map((f) => `${f.title}: ${f.body}`),
      },
      {
        '@type': 'FAQPage',
        '@id': `${featuresUrl}#faq`,
        url: `${featuresUrl}#feat-faq-title`,
        inLanguage: 'ru-RU',
        mainEntity: AEO_FAQ_ITEMS.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${featuresUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'О проекте', item: featuresUrl },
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
      <main className="page feat-page">
        <Panorama photo="mountains" section="О проекте" title={<>Сочи <em>в вашем темпе</em></>}>
          <p>
            BigSochi помогает выбрать прогулку, оценить подъём и увидеть путь с высоты беркута.
          </p>
          <a className="brand-action brand-action--sun" href="/polet/">
            Крылья Сочи ↗
          </a>
        </Panorama>

        <ul className="feat-list" role="list">
          {FEATURES.map((feature) => {
            const iconPath = FEATURE_ICON[feature.id];
            return (
              <li key={feature.id} className="feat-item">
                <div className="feat-item__icon" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="28"
                    height="28"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {iconPath && <path d={iconPath} />}
                  </svg>
                </div>
                <div className="feat-item__body">
                  <h2 className="feat-item__title">{feature.title}</h2>
                  <p className="feat-item__desc">{feature.body}</p>
                  {feature.href && (
                    <Link href={feature.href} className="feat-item__link">
                      {feature.href === '/places' ? 'Выбрать место' : 'Открыть карту'} &rarr;
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {/* Attribution is a licence obligation for every OSM/Mapzen derivative
            product, not a footnote. Placed prominently, not hidden in the footer. */}
        <section className="feat-data" aria-labelledby="feat-data-title">
          <h2 className="feat-data__title" id="feat-data-title">
            Источники данных
          </h2>
          <p className="feat-data__lead">
            Береговая линия, тропы и высоты собраны из открытых источников. Для полёта используем
            рельеф NASA SRTM и обработанные снимки Copernicus Sentinel-2. Высоты карты получены из
            Copernicus DEM и изменены: produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014
            and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European
            Union and ESA; all rights reserved.
          </p>
          <ul className="feat-sources" role="list">
            {DATA_SOURCES.map((src) => (
              <li key={src.id} className="feat-source">
                <div className="feat-source__name">
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="feat-source__link"
                  >
                    {src.name}
                  </a>
                </div>
                <p className="feat-source__role">{src.role}</p>
                <span className="feat-source__badge">{src.licence}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Answer Engine Optimization (AEO) FAQ: every Question/Answer pair here
            matches the FAQPage JSON-LD verbatim and stays visible in server HTML. */}
        <section className="feat-faq" aria-labelledby="feat-faq-title">
          <h2 className="feat-data__title" id="feat-faq-title">
            Частые вопросы
          </h2>
          <div className="feat-faq__list">
            {AEO_FAQ_ITEMS.map((item) => (
              <article key={item.id} id={`faq-${item.id}`} className="feat-faq__item">
                <h3 className="feat-faq__question">{item.question}</h3>
                <p className="feat-faq__answer">{item.answer}</p>
              </article>
            ))}
          </div>
        </section>

        <PhotoCredits />
        <section className="feat-cta dark-surface" aria-label="Планировщик">
          <p className="feat-cta__text">Куда отправимся?</p>
          <Link href="/plan" className="feat-cta__btn">
            Открыть карту
          </Link>
        </section>
      </main>
    </>
  );
}
