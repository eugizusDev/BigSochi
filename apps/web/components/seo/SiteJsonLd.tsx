import {
  BIGSOCHI_DESTINATION_ID,
  BIGSOCHI_ORG_ID,
  BIGSOCHI_WEBSITE_ID,
  DOMAVOICE_BRAND_URL,
  DOMAVOICE_PRO_PORTAL_ID,
  DOMAVOICE_PRO_URL,
  PARENT_ORG_ID,
} from '../../lib/ecosystem';
import { safeJsonLd } from '../../lib/jsonLd';
import { SITE_URL, absoluteUrl } from '../../lib/siteUrl';

export function SiteJsonLd() {
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': PARENT_ORG_ID,
        name: 'Домавойс',
        alternateName: 'DomaVoice',
        url: DOMAVOICE_BRAND_URL,
        description:
          'Цифровой паспорт квартиры и дома, справочники приёмки новостроек по 214-ФЗ и региональные геоинформационные сервисы экосистемы Домавойс.',
        subOrganization: [
          { '@id': BIGSOCHI_ORG_ID },
          {
            '@type': 'Organization',
            '@id': DOMAVOICE_PRO_PORTAL_ID,
            name: 'Домавойс Про',
            alternateName: 'DomaVoice Pro',
            url: DOMAVOICE_PRO_URL,
          },
        ],
      },
      {
        '@type': 'Organization',
        '@id': BIGSOCHI_ORG_ID,
        name: 'BigSochi',
        alternateName: 'Домавойс Сочи',
        url: SITE_URL,
        parentOrganization: { '@id': PARENT_ORG_ID },
        logo: {
          '@type': 'ImageObject',
          url: absoluteUrl('/brand/v1/icon-512.png'),
          width: 512,
          height: 512,
        },
        description:
          'Интерактивная карта и планировщик маршрутов по Большому Сочи: 3D-рельеф, тени гор, профили высот, полевой журнал, каталог проверенных мест и слой новостроек по 214-ФЗ.',
        areaServed: {
          '@type': 'AdministrativeArea',
          name: 'Большой Сочи',
          containedInPlace: {
            '@type': 'AdministrativeArea',
            name: 'Краснодарский край, Россия',
          },
          geo: {
            '@type': 'GeoShape',
            box: '43.3 38.9 44.1 40.4',
          },
        },
        knowsAbout: [
          'Маршруты Большого Сочи с набором высоты и расчётом солнечных теней',
          'Красная Поляна и Роза Хутор',
          'Федеральная территория Сириус и Олимпийский парк',
          'Водопады, пещеры и смотровые площадки Западного Кавказа',
          'Новостройки Сочи и продажи по 214-ФЗ с эскроу-счетами',
        ],
      },
      {
        '@type': 'TouristDestination',
        '@id': BIGSOCHI_DESTINATION_ID,
        name: 'Большой Сочи',
        description:
          'Курортный и горный регион протяжённостью более 100 км вдоль Чёрного моря до вершин Западного Кавказа: Центральный Сочи, Хоста, Мацеста, Адлер, Сириус, Дагомыс, Лазаревское и Красная Поляна.',
        geo: {
          '@type': 'GeoCoordinates',
          latitude: 43.58548,
          longitude: 39.72311,
        },
        touristType: [
          'Пеший туризм и горный треккинг',
          'Пляжный и семейный отдых',
          'Горнолыжный спорт',
          'Автомобильные и велосипедные путешествия',
        ],
      },
      {
        '@type': 'WebSite',
        '@id': BIGSOCHI_WEBSITE_ID,
        url: SITE_URL,
        name: 'BigSochi',
        alternateName: 'BigSochi — путеводитель по Большому Сочи',
        inLanguage: 'ru-RU',
        publisher: { '@id': BIGSOCHI_ORG_ID },
        about: { '@id': BIGSOCHI_DESTINATION_ID },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_URL}/places?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(graph) }}
    />
  );
}
