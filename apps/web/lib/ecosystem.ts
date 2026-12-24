import { SITE_URL } from './siteUrl';

// Canonical multi-domain topology for the DomaVoice («Домавойс») ecosystem:
//
//   domavoice.ru       - parent brand & digital apartment/home passport platform
//                        («Домавойс — цифровой паспорт квартиры и дома», 214-ФЗ
//                        acceptance guides, engineering network graph; indexable)
//   app.domavoice.ru   - authenticated homeowner cabinet (noindex, nofollow)
//   pro.domavoice.ru   - «Домавойс Про» B2B contour for developers (214-ФЗ),
//                        property managers (УК) and contractors
//   sochi.domavoice.ru - BigSochi: Greater Sochi regional geo-hub, 3D relief &
//                        sun-shadow route planner, field journal, 214-ФЗ
//                        developments registry & WebGL flight «Крылья Сочи»

function cleanOrigin(raw: string | undefined, fallback: string): string {
  const candidate = raw && raw.trim() !== '' ? raw.trim().replace(/\/+$/, '') : fallback;
  return URL.canParse(candidate) ? candidate : fallback;
}

export type EcosystemDomain = {
  readonly role: 'brand' | 'app' | 'pro' | 'regional_hub';
  readonly name: string;
  readonly host: string;
  readonly url: string;
  readonly entityId: string;
  readonly indexPolicy: 'index' | 'noindex' | 'hybrid_b2b';
  readonly summary: string;
};

export const DOMAVOICE_BRAND_URL = cleanOrigin(
  process.env.DOMAVOICE_BRAND_URL,
  'https://domavoice.ru',
);
export const DOMAVOICE_APP_URL = cleanOrigin(
  process.env.DOMAVOICE_APP_URL,
  'https://app.domavoice.ru',
);
export const DOMAVOICE_PRO_URL = cleanOrigin(
  process.env.DOMAVOICE_PRO_URL,
  'https://pro.domavoice.ru',
);

// Public 32-hex verification key for IndexNow (Yandex, Bing / ChatGPT Search,
// DuckDuckGo). Served at `/<INDEXNOW_KEY>.txt` in both Next.js and REG.RU builds.
export const INDEXNOW_KEY =
  process.env.INDEXNOW_KEY && /^[a-f0-9]{32}$/.test(process.env.INDEXNOW_KEY)
    ? process.env.INDEXNOW_KEY
    : '7b4e9c2a1d8f4063a5c1e9d2b704f836';

export const PARENT_ORG_ID = `${DOMAVOICE_BRAND_URL}/#organization`;
export const BIGSOCHI_ORG_ID = `${SITE_URL}/#organization`;
export const BIGSOCHI_WEBSITE_ID = `${SITE_URL}/#website`;
export const BIGSOCHI_DESTINATION_ID = `${SITE_URL}/#destination`;
export const BIGSOCHI_APP_ID = `${SITE_URL}/plan#application`;
export const DOMAVOICE_CLIENT_APP_ID = `${DOMAVOICE_APP_URL}/#application`;
export const DOMAVOICE_PRO_PORTAL_ID = `${DOMAVOICE_PRO_URL}/#portal`;

export const ECOSYSTEM_DOMAINS: readonly EcosystemDomain[] = [
  {
    role: 'brand',
    name: 'Домавойс (DomaVoice)',
    host: new URL(DOMAVOICE_BRAND_URL).host,
    url: DOMAVOICE_BRAND_URL,
    entityId: PARENT_ORG_ID,
    indexPolicy: 'index',
    summary:
      'Головная платформа экосистемы «Домавойс» — цифровой паспорт квартиры и дома: скрытые коммуникации, гарантии и приёмка новостроек по 214-ФЗ, руководства и ИИ-ассистент.',
  },
  {
    role: 'regional_hub',
    name: 'BigSochi (Домавойс Сочи)',
    host: new URL(SITE_URL).host,
    url: SITE_URL,
    entityId: BIGSOCHI_ORG_ID,
    indexPolicy: 'index',
    summary:
      'Региональный гео-хаб Большого Сочи: интерактивная карта с 3D-рельефом и расчётом солнечных теней гор, маршруты с профилем высот, полевой журнал, каталог мест, новостройки по 214-ФЗ и 3D-полёт «Крылья Сочи».',
  },
  {
    role: 'pro',
    name: 'Домавойс Про (DomaVoice Pro)',
    host: new URL(DOMAVOICE_PRO_URL).host,
    url: DOMAVOICE_PRO_URL,
    entityId: DOMAVOICE_PRO_PORTAL_ID,
    indexPolicy: 'hybrid_b2b',
    summary:
      'Бизнес-контур для застройщиков (214-ФЗ), управляющих компаний, локального бизнеса и мастеров: работа с объектами, актами, гарантиями и верификацией карточек.',
  },
  {
    role: 'app',
    name: 'Кабинет Домавойс (DomaVoice App)',
    host: new URL(DOMAVOICE_APP_URL).host,
    url: DOMAVOICE_APP_URL,
    entityId: DOMAVOICE_CLIENT_APP_ID,
    indexPolicy: 'noindex',
    summary:
      'Веб-кабинет владельца цифрового паспорта объекта и голосового/ИИ-ассистента Домавойс (закрытый сессионный контур, X-Robots-Tag: noindex, nofollow).',
  },
];
