import 'server-only';
import {
  countPoisByCategory,
  findArticleBySlug,
  findPoisByCategory,
  findPoisBySlugs,
  listPublishedArticles,
  type ArticleRow,
} from '@bigsochi/db';
import {
  DEVELOPER_SCALE_LABEL,
  PROPERTY_CLASS_LABEL,
  PROPERTY_TYPE_LABEL,
  formatAreaRange,
  formatPriceRub,
  type DevelopmentWithDeveloper,
  type LngLat,
  type Poi,
  type PoiCategory,
  type TravelMode,
} from '@bigsochi/domain';
import { articles as staticArticles, type Section } from '../../content/articles';
import { insideRegion } from '../airway';
import { articleWordCount } from '../articleText';
import { blogSeoFor } from '../blogSeo';
import { computeStarterRoutes, type StarterRouteResult } from '../computeStarterRoutes';
import { getDb } from '../db';
import { documentsFor } from '../developmentDocuments';
import { MODEL_LEVEL, modelLevelFor } from '../developmentArchitecture';
import { FACTS_CHECKED_AT, factsFor, formatBuildings } from '../developmentFacts';
import { loadPublishedDevelopments } from '../developments';
import {
  DOMAVOICE_APP_URL,
  DOMAVOICE_BRAND_URL,
  DOMAVOICE_PRO_URL,
  ECOSYSTEM_DOMAINS,
} from '../ecosystem';
import { AEO_FAQ_ITEMS } from '../faqContent';
import { DATA_SOURCES, FEATURES } from '../featureList';
import {
  CATEGORY_ENTRIES,
  collectionNames,
  getCategoryEntry,
} from '../placeCategories';
import { PLACES, pluralRu } from '../plural';
import { routeHeadline } from '../routeEditorial';
import { encodeRouteState } from '../routeUrlState';
import { SITE_URL, absoluteUrl } from '../siteUrl';
import { STARTER_ROUTES } from '../starterRoutes';
import {
  renderArticleMarkdownDocument,
  sectionsToMarkdown,
  type StopLocation,
} from './articleRender';
import { mdLinkText, oneLine, yamlString } from './text';

// Machine-readable Markdown Twins (*.md) and LLM discovery indices (llms.txt,
// llms-full.txt) for AI agents, RAG pipelines, and generative answer engines.

const MODE_LABEL: Readonly<Record<TravelMode, string>> = {
  foot: 'Пешком',
  bike: 'На велосипеде',
  car: 'На автомобиле',
};

function frontMatterBlock(fields: Readonly<Record<string, string | number>>): string {
  const lines = Object.entries(fields).map(([key, value]) =>
    typeof value === 'number' ? `${key}: ${value}` : `${key}: ${yamlString(value)}`,
  );
  return ['---', ...lines, '---'].join('\n');
}

function formatDistanceKm(distanceM: number): string {
  return `${(distanceM / 1000).toFixed(1).replace('.', ',')} км`;
}

function formatDurationMin(durationS: number): string {
  const totalMin = Math.max(1, Math.round(durationS / 60));
  if (totalMin < 60) return `${totalMin} мин`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h} ч` : `${h} ч ${m} мин`;
}

function toLngLat(poi: Poi): LngLat {
  const [lng, lat] = poi.location.coordinates;
  return { lng, lat };
}

async function loadCountsFailSoft(): Promise<Map<PoiCategory, number>> {
  try {
    const rows = await countPoisByCategory(getDb());
    return new Map(rows.map((r) => [r.category, r.count]));
  } catch (err) {
    console.error('[machine] countPoisByCategory failed:', err);
    return new Map();
  }
}

async function loadArticlesFailSoft(): Promise<ArticleRow[]> {
  try {
    return await listPublishedArticles(getDb());
  } catch (err) {
    console.error('[machine] listPublishedArticles failed, using static fallback:', err);
    return staticArticles.map((a) => ({
      id: a.slug,
      slug: a.slug,
      title: a.title,
      excerpt: a.excerpt,
      status: 'published',
      publishedAt: a.publishedAt,
      readingMinutes: a.readingMinutes,
      sections: a.sections,
      createdAt: new Date(`${a.publishedAt}T12:00:00Z`),
      updatedAt: new Date(`${a.publishedAt}T12:00:00Z`),
    }));
  }
}

async function loadCategoryPoisFailSoft(category: PoiCategory, maxItems = 250): Promise<Poi[]> {
  try {
    const pois: Poi[] = [];
    const batchSize = 200;
    while (pois.length < maxItems) {
      const limit = Math.min(batchSize, maxItems - pois.length);
      const batch = await findPoisByCategory(getDb(), category, limit, pois.length);
      pois.push(...batch);
      if (batch.length < limit) break;
    }
    return pois;
  } catch (err) {
    console.error(`[machine] findPoisByCategory(${category}) failed:`, err);
    return [];
  }
}

async function loadStopLocationsForSections(
  sections: readonly Section[],
): Promise<Map<string, StopLocation>> {
  const slugs = sections.flatMap((s) =>
    s.kind === 'itinerary' ? s.stops.flatMap((st) => (st.poiSlug ? [st.poiSlug] : [])) : [],
  );
  if (slugs.length === 0) return new Map();
  try {
    const pois = await findPoisBySlugs(getDb(), slugs);
    return new Map(
      pois.map((poi) => {
        const pt = toLngLat(poi);
        return [
          poi.slug,
          {
            lat: pt.lat,
            lng: pt.lng,
            elevationM: poi.elevationM,
            plannerUrl: absoluteUrl(`/plan?${encodeRouteState({ points: [pt], mode: 'car' })}`),
          } satisfies StopLocation,
        ];
      }),
    );
  } catch (err) {
    console.error('[machine] findPoisBySlugs failed:', err);
    return new Map();
  }
}

function ecosystemMarkdownSection(): string {
  const lines = ECOSYSTEM_DOMAINS.map(
    (d) => `- **[${mdLinkText(d.name)}](${d.url})** (\`${d.host}\`): ${oneLine(d.summary)}`,
  );
  return ['## Экосистема доменов DomaVoice', '', ...lines].join('\n');
}

function plannerUrlGrammarSection(): string {
  return [
    '## Контракт глубоких ссылок планировщика (для ИИ-агентов)',
    '',
    'ИИ-агент может самостоятельно сконструировать рабочую ссылку на маршрут по Большому Сочи:',
    '',
    `- Базовый URL: \`${absoluteUrl('/plan')}?wp=<lat1>,<lng1>_<lat2>,<lng2>&mode=<foot|bike|car>\``,
    '- Параметр `wp`: от 1 до 10 точек в порядке `широта,долгота` (5 знаков после запятой, WGS-84), разделённых символом `_`.',
    '- Параметр `mode`: `foot` (пешком), `bike` (велосипед) или `car` (автомобиль).',
    `- 3D-полёт над тем же маршрутом («Крылья Сочи»): \`${absoluteUrl('/polet/')}?wp=<lat1>,<lng1>_<lat2>,<lng2>&mode=<foot|bike|car>&air=1\`.`,
    `- Пример (Дендрарий → гора Ахун → Агурские водопады, пешком): ${absoluteUrl('/plan?wp=43.57260,39.74400_43.54970,39.84190_43.54160,39.89690&mode=foot')}`,
  ].join('\n');
}

export async function renderHomeMarkdown(): Promise<string> {
  const [counts, articles] = await Promise.all([loadCountsFailSoft(), loadArticlesFailSoft()]);
  const totalPois = [...counts.values()].reduce((s, n) => s + n, 0);

  const fm = frontMatterBlock({
    title: 'Большой Сочи — от моря до вершин | BigSochi',
    description:
      'Интерактивная карта и планировщик маршрутов по Большому Сочи с учётом рельефа, каталог мест, полевой журнал, новостройки по 214-ФЗ и 3D-полёт «Крылья Сочи».',
    canonical_url: absoluteUrl('/'),
    markdown_url: absoluteUrl('/index.md'),
    region: 'Большой Сочи, Краснодарский край, Россия',
    language: 'ru-RU',
    ecosystem_parent: DOMAVOICE_BRAND_URL,
  });

  const categoryLines = CATEGORY_ENTRIES.map((entry) => {
    const count = counts.get(entry.category) ?? 0;
    const suffix = count > 0 ? ` (${count.toLocaleString('ru-RU')})` : '';
    return `- [${mdLinkText(collectionNames[entry.category])}${suffix}](${absoluteUrl(`/places/${entry.slug}`)}) · [Markdown](${absoluteUrl(`/places/${entry.slug}.md`)}): ${oneLine(entry.copy.intro)}`;
  });

  const recentArticles = articles.slice(0, 8).map((a) => {
    const seo = blogSeoFor(a.slug);
    return `- [${mdLinkText(a.title)}](${absoluteUrl(`/blog/${a.slug}`)}) · [Markdown](${absoluteUrl(`/blog/${a.slug}.md`)}) _(${seo.section}, ${a.readingMinutes} мин)_ — ${oneLine(a.excerpt)}`;
  });

  return [
    fm,
    '',
    '# BigSochi — путеводитель и планировщик по Большому Сочи',
    '',
    '> От черноморского побережья до вершин Западного Кавказа: интерактивная карта с профилями высот, проверенные маршруты, полевой журнал, слой новостроек по 214-ФЗ и 3D-полёт «Крылья Сочи». Часть экосистемы DomaVoice.',
    '',
    '## Ключевые разделы',
    '',
    `- [Планировщик маршрутов](${absoluteUrl('/plan')}) · [Markdown](${absoluteUrl('/plan.md')}): расчёт пеших, велосипедных и автомобильных маршрутов с набором высоты и офлайн-картой.`,
    `- [Готовые маршруты](${absoluteUrl('/routes')}) · [Markdown](${absoluteUrl('/routes.md')}): кураторские маршруты с реальной дистанцией и перепадом высот.`,
    `- [Каталог мест${totalPois > 0 ? ` (${totalPois.toLocaleString('ru-RU')} ${pluralRu(totalPois, PLACES)})` : ''}](${absoluteUrl('/places')}) · [Markdown](${absoluteUrl('/places.md')}): объекты по 11 категориям с координатами и высотами.`,
    `- [Новостройки и застройщики](${absoluteUrl('/developments')}) · [Markdown](${absoluteUrl('/developments.md')}): жилые комплексы и апарт-отели Большого Сочи с ценами и статусом эскроу по 214-ФЗ.`,
    `- [Полевой журнал (${articles.length})](${absoluteUrl('/blog')}) · [Markdown](${absoluteUrl('/blog.md')}): путеводители и маршруты по часам.`,
    `- [О проекте и ответы на вопросы](${absoluteUrl('/features')}) · [Markdown](${absoluteUrl('/features.md')}): возможности, источники данных и FAQ.`,
    `- [Крылья Сочи (3D-полёт)](${absoluteUrl('/polet/')}): интерактивный полёт беркута над рельефом Кавказа в браузере.`,
    '',
    '## Категории мест Большого Сочи',
    '',
    ...categoryLines,
    '',
    '## Избранные статьи журнала',
    '',
    ...recentArticles,
    '',
    plannerUrlGrammarSection(),
    '',
    ecosystemMarkdownSection(),
    '',
    '## Машиночитаемые потоки и индексы',
    '',
    `- Карта сайта для ИИ (краткая): ${absoluteUrl('/llms.txt')}`,
    `- Полный корпус знаний для ИИ: ${absoluteUrl('/llms-full.txt')}`,
    `- RSS 2.0 лента журнала: ${absoluteUrl('/feed.xml')}`,
    `- JSON Feed 1.1 лента журнала: ${absoluteUrl('/feed.json')}`,
    `- XML Sitemap: ${absoluteUrl('/sitemap.xml')}`,
    '',
  ].join('\n');
}

export async function renderPlanMarkdown(): Promise<string> {
  const fm = frontMatterBlock({
    title: 'Планировщик маршрутов Большого Сочи | BigSochi',
    description:
      'Интерактивная карта и расчёт маршрутов по Большому Сочи с профилем высот, изохронами доступности и офлайн-режимом.',
    canonical_url: absoluteUrl('/plan'),
    markdown_url: absoluteUrl('/plan.md'),
    region: 'Большой Сочи, Краснодарский край, Россия',
    language: 'ru-RU',
  });

  const landmarks = [
    ['Морской вокзал Сочи', '43.58040, 39.72320', '5 м'],
    ['Пляж Ривьера', '43.59100, 39.71900', '4 м'],
    ['Сочинский Дендрарий', '43.57260, 39.74400', '42 м'],
    ['Мацеста', '43.54560, 39.78910', '18 м'],
    ['Гора Ахун (смотровая башня)', '43.54970, 39.84190', '663 м'],
    ['Агурские водопады', '43.54160, 39.89690', '155 м'],
    ['Тисо-самшитовая роща (Хоста)', '43.53300, 39.87600', '65 м'],
    ['Воронцовские пещеры', '43.53860, 39.93100', '419 м'],
    ['Олимпийский парк (Сириус)', '43.40580, 39.95600', '7 м'],
    ['Скайпарк (Ахштырское ущелье)', '43.47900, 39.97600', '330 м'],
    ['Красная Поляна', '43.67970, 40.20650', '540 м'],
    ['Роза Хутор', '43.66020, 40.30200', '560 м'],
    ['33 водопада (долина Шахе)', '43.84150, 39.55830', '95 м'],
  ] as const;

  const landmarkRows = landmarks.map(
    ([name, coords, elev]) => `| ${name} | \`${coords}\` | ${elev} |`,
  );

  return [
    fm,
    '',
    '# Планировщик маршрутов Большого Сочи',
    '',
    '> Постройте пеший, велосипедный или автомобильный маршрут от побережья до Красной Поляны с точным расчётом набора высоты, времени в пути и подсказками об интересных местах вдоль линии.',
    '',
    plannerUrlGrammarSection(),
    '',
    '## Опорные координаты для построения маршрутов',
    '',
    '| Ориентир | Координаты (`lat, lng`) | Высота |',
    '|---|---|---|',
    ...landmarkRows,
    '',
    '## Режимы и слои планировщика',
    '',
    '- **Четыре базовые карты**: векторная схема улиц, тёмный контрастный рельеф, спутниковые снимки и топографическая карта хребтов.',
    '- **Обзор региона 400 км**: переключение масштаба в радиусе 200 км вокруг центра Сочи.',
    '- **Изохроны доступности**: зона досягаемости за 15, 30 или 60 минут от выбранной точки старта.',
    '- **Слой новостроек**: опциональное наложение девелоперских проектов Большого Сочи поверх туристической карты.',
    '- **Офлайн-режим**: сохранение векторных тайлов и выбранных треков в кэше браузера для работы в горах без сотовой связи.',
    '',
  ].join('\n');
}

export async function renderRoutesMarkdown(): Promise<string> {
  let computed: StarterRouteResult[];
  try {
    computed = await computeStarterRoutes();
  } catch (err) {
    console.error('[machine] computeStarterRoutes failed, falling back to static seed:', err);
    computed = STARTER_ROUTES.map((starter) => ({ kind: 'unavailable', starter }));
  }

  const fm = frontMatterBlock({
    title: 'Готовые маршруты Большого Сочи | BigSochi',
    description:
      'Пешие, велосипедные и автомобильные маршруты по Большому Сочи с дистанцией, временем в пути, набором высоты и ссылками на планировщик.',
    canonical_url: absoluteUrl('/routes'),
    markdown_url: absoluteUrl('/routes.md'),
    route_count: computed.length,
    region: 'Большой Сочи, Краснодарский край, Россия',
    language: 'ru-RU',
  });

  const blocks = computed.map((entry, idx) => {
    const headline = routeHeadline(entry.starter);
    const plannerHref = absoluteUrl(
      `/plan?${encodeRouteState({ points: entry.starter.points, mode: entry.starter.mode })}`,
    );
    const coords = entry.starter.points
      .map((p) => `(${p.lat.toFixed(5)}, ${p.lng.toFixed(5)})`)
      .join(' → ');

    const stats =
      entry.kind === 'ok'
        ? [
            `- **Дистанция**: ${formatDistanceKm(entry.route.distanceM)}`,
            `- **Время в пути**: ${formatDurationMin(entry.route.durationS)}`,
            `- **Набор / сброс высоты**: +${Math.round(entry.route.ascentM)} м / −${Math.round(entry.route.descentM)} м`,
          ]
        : ['- **Параметры**: доступны при интерактивном расчёте в планировщике'];

    return [
      `## ${idx + 1}. ${headline}`,
      '',
      oneLine(entry.starter.summary),
      '',
      `- **Режим**: ${MODE_LABEL[entry.starter.mode]} (\`${entry.starter.mode}\`)`,
      ...stats,
      `- **Опорные точки (${entry.starter.points.length})**: ${coords}`,
      `- **Открыть на карте**: ${plannerHref}`,
    ].join('\n');
  });

  return [
    fm,
    '',
    '# Маршруты Большого Сочи',
    '',
    `> В каталоге ${computed.length} проверенных маршрутов: от набережных у Морского вокзала и Агурского ущелья до хребтов Красной Поляны и Розы Хутор. Дистанция и перепад высот рассчитаны по реальному графу дорог и троп.`,
    '',
    ...blocks.flatMap((b) => [b, '']),
  ].join('\n');
}

export async function renderPlacesIndexMarkdown(): Promise<string> {
  const counts = await loadCountsFailSoft();
  const total = [...counts.values()].reduce((s, n) => s + n, 0);

  const fm = frontMatterBlock({
    title: 'Места Большого Сочи — каталог по категориям | BigSochi',
    description:
      'Каталог достопримечательностей, природных объектов, пляжей, музеев и гастрономии Большого Сочи с GPS-координатами и высотами.',
    canonical_url: absoluteUrl('/places'),
    markdown_url: absoluteUrl('/places.md'),
    total_places: total,
    region: 'Большой Сочи, Краснодарский край, Россия',
    language: 'ru-RU',
  });

  const sections = CATEGORY_ENTRIES.map((entry) => {
    const count = counts.get(entry.category) ?? 0;
    const countText = count > 0 ? ` — ${count.toLocaleString('ru-RU')} ${pluralRu(count, PLACES)}` : '';
    return [
      `## ${entry.copy.h1}${countText}`,
      '',
      entry.copy.intro,
      '',
      `- Веб-страница: ${absoluteUrl(`/places/${entry.slug}`)}`,
      `- Машиночитаемый список (Markdown с координатами): ${absoluteUrl(`/places/${entry.slug}.md`)}`,
    ].join('\n');
  });

  return [
    fm,
    '',
    '# Места Большого Сочи — каталог по категориям',
    '',
    `> ${total > 0 ? `${total.toLocaleString('ru-RU')} ${pluralRu(total, PLACES)} в каталоге` : 'Каталог проверенных объектов'} по 11 категориям от черноморского берега до альпийских вершин Кавказа. Координаты основаны на OpenStreetMap, высоты — на цифровой модели рельефа.`,
    '',
    ...sections.flatMap((s) => [s, '']),
  ].join('\n');
}

export async function renderPlacesCategoryMarkdown(categorySlug: string): Promise<string | null> {
  const entry = getCategoryEntry(categorySlug);
  if (!entry) return null;

  const [counts, pois] = await Promise.all([
    loadCountsFailSoft(),
    loadCategoryPoisFailSoft(entry.category, 250),
  ]);
  const total = counts.get(entry.category) ?? pois.length;

  const fm = frontMatterBlock({
    title: `${entry.copy.h1} | BigSochi`,
    description: entry.copy.metaDescription(total),
    canonical_url: absoluteUrl(`/places/${entry.slug}`),
    markdown_url: absoluteUrl(`/places/${entry.slug}.md`),
    category: entry.category,
    total_count: total,
    exported_count: pois.length,
    region: 'Большой Сочи, Краснодарский край, Россия',
    language: 'ru-RU',
  });

  const itemLines = pois.map((poi, idx) => {
    const pt = toLngLat(poi);
    const elev = poi.elevationM !== null ? ` · высота ${Math.round(poi.elevationM)} м` : '';
    const desc = poi.description ? ` — ${oneLine(poi.description)}` : '';
    const mapUrl = absoluteUrl(`/plan?${encodeRouteState({ points: [pt], mode: 'foot' })}`);
    return `${idx + 1}. **${poi.name}** (\`${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}\`${elev})${desc} · [На карте](${mapUrl})`;
  });

  const truncationNote =
    total > pois.length
      ? `\n_Показаны первые ${pois.length} из ${total.toLocaleString('ru-RU')} объектов категории. Полный интерактивный поиск доступен на ${absoluteUrl(`/places/${entry.slug}`)} и в планировщике ${absoluteUrl('/plan')}._\n`
      : '';

  return [
    fm,
    '',
    `# ${entry.copy.h1}`,
    '',
    `> ${entry.copy.intro}`,
    '',
    `Всего объектов в категории «${collectionNames[entry.category]}»: **${total.toLocaleString('ru-RU')}**.`,
    truncationNote,
    '## Объекты с координатами',
    '',
    ...(itemLines.length > 0 ? itemLines : ['_Список объектов временно недоступен._']),
    '',
  ].join('\n');
}

function renderDevelopmentEntry(dev: DevelopmentWithDeveloper, index: number): string {
  const [lng, lat] = dev.location.coordinates;
  const priceFrom = formatPriceRub(dev.priceFromRub);
  const priceTo = formatPriceRub(dev.priceToRub);
  const priceRange =
    priceFrom && priceTo
      ? `${priceFrom} – ${priceTo}`
      : priceFrom
        ? `от ${priceFrom}`
        : priceTo
          ? `до ${priceTo}`
          : 'по запросу';
  const ppm2 = dev.pricePerM2FromRub
    ? ` (от ${dev.pricePerM2FromRub.toLocaleString('ru-RU')} ₽/м²)`
    : '';
  const area = formatAreaRange(dev.areaMinM2, dev.areaMaxM2);
  const escrow = dev.escrow214 ? 'Эскроу 214-ФЗ' : 'Без отметки эскроу 214-ФЗ';
  const status = dev.isCompleted
    ? 'Сдан'
    : dev.deadline
      ? `Срок сдачи: ${dev.deadline}`
      : 'Строится';
  const precision =
    dev.geoPrecision === 'exact' ? 'точное здание' : 'привязка до улицы';
  const plannerUrl = absoluteUrl(
    `/plan?${encodeRouteState({ points: [{ lat, lng }], mode: 'car' })}`,
  );
  const building = factsFor(dev.slug);
  const model = MODEL_LEVEL[modelLevelFor(dev.slug)];
  const tourUrl = absoluteUrl(`/developments?tour=${dev.slug}`);

  const facts = [
    `- **Застройщик**: ${dev.developerName} (${DEVELOPER_SCALE_LABEL[dev.developerScale]})`,
    `- **Класс и юридический тип**: ${PROPERTY_CLASS_LABEL[dev.propertyClass]} · ${PROPERTY_TYPE_LABEL[dev.propertyType]}`,
    ...(building
      ? [
          `- **Корпуса и этажность**: ${formatBuildings(building) ?? 'не подтверждены'}`,
          ...(building.siteAreaHa !== undefined
            ? [`- **Территория**: ${building.siteAreaHa.toLocaleString('ru-RU')} га`]
            : []),
          ...(building.architect ? [`- **Архитектура и дизайн**: ${building.architect}`] : []),
          ...(building.note ? [`- **Расхождения в источниках**: ${building.note}`] : []),
          `- **Источники** (сверено ${FACTS_CHECKED_AT}): ${[...documentsFor(dev.slug), ...building.sources].map((s) => `[${s.label}](${s.url})`).join(', ')}`,
          `- **${model.label}**: [открыть](${tourUrl}). ${model.note}`,
        ]
      : []),
    `- **Район и адрес**: ${dev.district}${dev.locality ? `, ${dev.locality}` : ''} — ${oneLine(dev.address)}`,
    `- **Ценовой диапазон**: ${priceRange}${ppm2}`,
    ...(area ? [`- **Площади лотов**: ${area}`] : []),
    `- **Статус и защита дольщиков**: ${status}${dev.readinessPercent !== null ? ` (готовность ${dev.readinessPercent}%)` : ''} · ${escrow}`,
    ...(dev.hotelOperator ? [`- **Отельный оператор**: ${dev.hotelOperator}`] : []),
    `- **Координаты**: \`${lat.toFixed(5)}, ${lng.toFixed(5)}\` (${precision}) · [На карте](${plannerUrl})`,
    ...(dev.dataNote ? [`- **Примечание к данным**: ${oneLine(dev.dataNote)}`] : []),
  ];

  return [
    `### ${index + 1}. ${dev.name}`,
    ...(dev.description ? ['', oneLine(dev.description)] : []),
    '',
    ...facts,
  ].join('\n');
}

export async function renderDevelopmentsMarkdown(): Promise<string> {
  const result = await loadPublishedDevelopments();
  const list = result.ok ? result.value : [];
  const escrowCount = list.filter((d) => d.escrow214).length;

  const fm = frontMatterBlock({
    title: 'Новостройки и застройщики Большого Сочи | BigSochi',
    description:
      'Справочник жилых комплексов, апарт-отелей и гостиничных проектов Большого Сочи с ценами, юридическим статусом, координатами и продажами по 214-ФЗ.',
    canonical_url: absoluteUrl('/developments'),
    markdown_url: absoluteUrl('/developments.md'),
    projects_count: list.length,
    escrow_214fz_count: escrowCount,
    b2b_portal_url: DOMAVOICE_PRO_URL,
    region: 'Большой Сочи, Краснодарский край, Россия',
    language: 'ru-RU',
  });

  return [
    fm,
    '',
    '# Новостройки и застройщики Большого Сочи',
    '',
    `> Независимый геоинформационный слой девелоперских проектов Большого Сочи и федеральной территории Сириус. В каталоге **${list.length}** проектов (из них **${escrowCount}** с продажами через эскроу-счета по 214-ФЗ). Юридический статус (квартиры vs апартаменты) и точность геокодирования (до здания или до улицы) указаны явно для каждого объекта.`,
    '',
    `Для застройщиков и партнёров верификация карточек и аналитика доступны в B2B-кабинете [DomaVoice Pro](${DOMAVOICE_PRO_URL}).`,
    '',
    '## Каталог объектов',
    '',
    ...(list.length > 0
      ? list.flatMap((d, idx) => [renderDevelopmentEntry(d, idx), ''])
      : ['_Данные каталога новостроек временно недоступны._', '']),
  ].join('\n');
}

export async function renderBlogIndexMarkdown(): Promise<string> {
  const articles = await loadArticlesFailSoft();

  const fm = frontMatterBlock({
    title: 'Полевой журнал о Большом Сочи | BigSochi',
    description:
      'Путеводители, маршруты по часам и практические советы по Большому Сочи: от побережья до Красной Поляны.',
    canonical_url: absoluteUrl('/blog'),
    markdown_url: absoluteUrl('/blog.md'),
    rss_feed_url: absoluteUrl('/feed.xml'),
    json_feed_url: absoluteUrl('/feed.json'),
    articles_count: articles.length,
    language: 'ru-RU',
  });

  const entries = articles.map((a, idx) => {
    const seo = blogSeoFor(a.slug);
    return [
      `## ${idx + 1}. [${mdLinkText(a.title)}](${absoluteUrl(`/blog/${a.slug}`)})`,
      '',
      `- **Markdown-версия для агентов**: ${absoluteUrl(`/blog/${a.slug}.md`)}`,
      `- **Рубрика**: ${seo.section} · **Дата**: ${a.publishedAt ?? '2026-08-02'} · **Чтение**: ${a.readingMinutes} мин`,
      `- **Ключевые темы**: ${seo.keywords.join(', ')}`,
      `- **Кратко**: ${oneLine(a.excerpt)}`,
    ].join('\n');
  });

  return [
    fm,
    '',
    '# Полевой журнал BigSochi',
    '',
    `> ${articles.length} редакционных путеводителей и маршрутов по Большому Сочи с привязкой остановок к координатам карты и профилям высот.`,
    '',
    `- Подписка RSS 2.0: ${absoluteUrl('/feed.xml')}`,
    `- Подписка JSON Feed 1.1: ${absoluteUrl('/feed.json')}`,
    '',
    ...entries.flatMap((e) => [e, '']),
  ].join('\n');
}

export async function renderArticleSlugMarkdown(slug: string): Promise<string | null> {
  let article: ArticleRow | null = null;
  try {
    article = await findArticleBySlug(getDb(), slug);
  } catch (err) {
    console.error(`[machine] findArticleBySlug(${slug}) failed, checking static seed:`, err);
    const seed = staticArticles.find((a) => a.slug === slug);
    if (seed) {
      article = {
        id: seed.slug,
        slug: seed.slug,
        title: seed.title,
        excerpt: seed.excerpt,
        status: 'published',
        publishedAt: seed.publishedAt,
        readingMinutes: seed.readingMinutes,
        sections: seed.sections,
        createdAt: new Date(`${seed.publishedAt}T12:00:00Z`),
        updatedAt: new Date(`${seed.publishedAt}T12:00:00Z`),
      };
    }
  }

  if (!article || article.status !== 'published') {
    return null;
  }

  const sections = (article.sections as Section[]) ?? [];
  const stopMap = await loadStopLocationsForSections(sections);
  const seo = blogSeoFor(slug);

  const stops = sections.flatMap((s) => (s.kind === 'itinerary' ? s.stops : []));
  const located = stops
    .flatMap((s) => {
      const loc = s.poiSlug ? stopMap.get(s.poiSlug) : undefined;
      return loc ? [{ point: { lat: loc.lat, lng: loc.lng }, label: s.title }] : [];
    })
    .slice(0, 10);

  const waypoints = located.map((s) => s.point);
  const canFly = located.length > 1 && waypoints.every(insideRegion);
  const mode = ['Маршруты', 'Природа'].includes(seo.section) ? 'car' : 'foot';
  const query = new URLSearchParams(encodeRouteState({ points: waypoints, mode }));
  for (const stop of located) query.append('label', stop.label.slice(0, 70));
  if (seo.section === 'С воздуха' && canFly) query.set('air', '1');

  const plannerUrl = located.length > 1 ? absoluteUrl(`/plan?${query}`) : undefined;
  const flightQuery = new URLSearchParams(query);
  flightQuery.set('air', '1');
  flightQuery.set('surface', 'satellite');
  const flightUrl = canFly ? absoluteUrl(`/polet/?${flightQuery}`) : undefined;

  const publishedAt = article.publishedAt ?? '2026-08-02';
  const updatedAt =
    article.updatedAt instanceof Date ? article.updatedAt.toISOString().slice(0, 10) : publishedAt;

  return renderArticleMarkdownDocument({
    slug: article.slug,
    title: article.title,
    excerpt: article.excerpt,
    canonicalUrl: absoluteUrl(`/blog/${article.slug}`),
    markdownUrl: absoluteUrl(`/blog/${article.slug}.md`),
    section: seo.section,
    keywords: seo.keywords,
    publishedAt,
    updatedAt,
    readingMinutes: article.readingMinutes,
    wordCount: articleWordCount(sections),
    sections,
    resolveStop: (poiSlug) => stopMap.get(poiSlug),
    ...(plannerUrl ? { plannerUrl } : {}),
    ...(flightUrl ? { flightUrl } : {}),
    brandPortalUrl: DOMAVOICE_BRAND_URL,
  });
}

export async function renderFeaturesMarkdown(): Promise<string> {
  const fm = frontMatterBlock({
    title: 'Возможности BigSochi, источники данных и частые вопросы',
    description:
      'Как устроен путеводитель и планировщик маршрутов BigSochi: расчёт рельефа, офлайн-карты, источники данных и ответы на частые вопросы.',
    canonical_url: absoluteUrl('/features'),
    markdown_url: absoluteUrl('/features.md'),
    ecosystem_parent: DOMAVOICE_BRAND_URL,
    language: 'ru-RU',
  });

  const featureLines = FEATURES.map(
    (f) =>
      `- **${f.title}**: ${oneLine(f.body)}${f.href ? ` ([Перейти](${absoluteUrl(f.href)}))` : ''}`,
  );

  const sourceLines = DATA_SOURCES.map(
    (s) => `- **[${mdLinkText(s.name)}](${s.url})** — ${oneLine(s.role)} _(лицензия: ${s.licence})_`,
  );

  const faqBlocks = AEO_FAQ_ITEMS.flatMap((faq) => [
    `### ${faq.question}`,
    '',
    faq.answer,
    '',
  ]);

  return [
    fm,
    '',
    '# Возможности BigSochi и открытые источники данных',
    '',
    '> BigSochi помогает выбрать прогулку по Большому Сочи, оценить реальный подъём на рельефе, скачать офлайн-карту в горы и увидеть маршрут с высоты беркута в режиме «Крылья Сочи».',
    '',
    '## Возможности платформы',
    '',
    ...featureLines,
    '',
    '## Источники данных и лицензии',
    '',
    ...sourceLines,
    '',
    '## Частые вопросы (FAQ)',
    '',
    ...faqBlocks,
    ecosystemMarkdownSection(),
    '',
  ].join('\n');
}

export async function renderMarkdownTwinBySegments(
  segments: readonly string[],
): Promise<{ readonly markdown: string; readonly canonicalPath: string } | null> {
  if (segments.length === 0 || (segments.length === 1 && segments[0] === 'index')) {
    return { markdown: await renderHomeMarkdown(), canonicalPath: '/' };
  }
  if (segments.length === 1) {
    switch (segments[0]) {
      case 'plan':
        return { markdown: await renderPlanMarkdown(), canonicalPath: '/plan' };
      case 'routes':
        return { markdown: await renderRoutesMarkdown(), canonicalPath: '/routes' };
      case 'places':
        return { markdown: await renderPlacesIndexMarkdown(), canonicalPath: '/places' };
      case 'developments':
        return { markdown: await renderDevelopmentsMarkdown(), canonicalPath: '/developments' };
      case 'blog':
        return { markdown: await renderBlogIndexMarkdown(), canonicalPath: '/blog' };
      case 'features':
        return { markdown: await renderFeaturesMarkdown(), canonicalPath: '/features' };
      default:
        return null;
    }
  }
  if (segments.length === 2 && segments[0] === 'places' && segments[1]) {
    const md = await renderPlacesCategoryMarkdown(segments[1]);
    return md ? { markdown: md, canonicalPath: `/places/${segments[1]}` } : null;
  }
  if (segments.length === 2 && segments[0] === 'blog' && segments[1]) {
    const md = await renderArticleSlugMarkdown(segments[1]);
    return md ? { markdown: md, canonicalPath: `/blog/${segments[1]}` } : null;
  }
  return null;
}

// --- llms.txt & llms-full.txt (llmstxt.org specification) --------------------

function llmsLine(title: string, pathOrUrl: string, summary: string): string {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : absoluteUrl(pathOrUrl);
  return `- [${mdLinkText(title)}](${url}): ${oneLine(summary)}`;
}

export async function buildLlmsTxt(): Promise<string> {
  const [counts, articles, developmentsResult] = await Promise.all([
    loadCountsFailSoft(),
    loadArticlesFailSoft(),
    loadPublishedDevelopments(),
  ]);
  const totalPois = [...counts.values()].reduce((s, n) => s + n, 0);
  const developmentsCount = developmentsResult.ok ? developmentsResult.value.length : 0;

  const categoryLines = CATEGORY_ENTRIES.map((entry) => {
    const count = counts.get(entry.category) ?? 0;
    const label =
      count > 0
        ? `${collectionNames[entry.category]} (${count.toLocaleString('ru-RU')})`
        : collectionNames[entry.category];
    return llmsLine(label, `/places/${entry.slug}.md`, entry.copy.intro);
  });

  const articleLines = articles.map((a) =>
    llmsLine(a.title, `/blog/${a.slug}.md`, `${a.excerpt} (${a.readingMinutes} мин)`),
  );

  return [
    '# BigSochi (DomaVoice Сочи)',
    '',
    `> Интерактивная карта, планировщик маршрутов с профилем высот и полевой путеводитель по Большому Сочи (Адлер, Сириус, Красная Поляна, Роза Хутор, Хоста, Мацеста, Дагомыс, Лазаревское), Краснодарский край, Россия. Каждая публичная страница имеет Markdown-двойник (*.md) и поддерживает HTTP Content Negotiation через заголовок \`Accept: text/markdown\`.`,
    '',
    `Регион: Большой Сочи (bbox 38.9..40.4 E, 43.3..44.1 N). Язык: русский (ru-RU). Канонический хост: ${SITE_URL}.`,
    `Синтаксис глубоких ссылок планировщика: \`${absoluteUrl('/plan')}?wp=<lat>,<lng>_<lat>,<lng>&mode=<foot|bike|car>\` (до 10 точек WGS-84).`,
    '',
    '## Ключевые разделы и Markdown-двойники',
    '',
    llmsLine('Главная и обзор региона', '/index.md', 'Сводка каталога, маршрутов и структуры BigSochi.'),
    llmsLine(
      'Планировщик маршрутов и контракт URL',
      '/plan.md',
      'Спецификация ссылок ?wp=...&mode=... и опорные координаты Большого Сочи для конструирования маршрутов агентами.',
    ),
    llmsLine(
      'Готовые маршруты',
      '/routes.md',
      'Кураторские пешие, вело- и автомаршруты с рассчитанной дистанцией, временем и набором высоты.',
    ),
    llmsLine(
      `Каталог мест${totalPois > 0 ? ` (${totalPois.toLocaleString('ru-RU')} объектов)` : ''}`,
      '/places.md',
      'Все 11 категорий достопримечательностей, природных объектов, пляжей и гастрономии с GPS-координатами.',
    ),
    llmsLine(
      `Новостройки и застройщики${developmentsCount > 0 ? ` (${developmentsCount} проектов)` : ''}`,
      '/developments.md',
      'Жилые комплексы и апарт-отели Большого Сочи с ценами, классом, сроками сдачи и статусом эскроу по 214-ФЗ.',
    ),
    llmsLine(
      `Полевой журнал (${articles.length} статей)`,
      '/blog.md',
      'Оглавление путеводителей и маршрутов по часам.',
    ),
    llmsLine(
      'Возможности, лицензии данных и FAQ',
      '/features.md',
      'Ответы на частые вопросы, атрибуция OpenStreetMap / SRTM / Sentinel-2 и устройство офлайн-карт.',
    ),
    '',
    '## Категории мест Большого Сочи',
    '',
    ...categoryLines,
    '',
    '## Статьи полевого журнала',
    '',
    ...articleLines,
    '',
    '## Ленты синдикации и полный корпус',
    '',
    llmsLine('Полный текстовый корпус сайта (llms-full.txt)', '/llms-full.txt', 'Единый Markdown-файл со всеми статьями журнала, маршрутами, FAQ и сводкой новостроек.'),
    llmsLine('RSS 2.0 лента журнала', '/feed.xml', 'Полный текст статей в <content:encoded> с координатами остановок.'),
    llmsLine('JSON Feed 1.1 лента журнала', '/feed.json', 'Машиночитаемая JSON-лента со ссылками на .md двойники и маршруты в планировщике.'),
    llmsLine('Карта сайта XML', '/sitemap.xml', 'Полный перечень канонических URL для поисковых систем.'),
    '',
    '## Экосистема DomaVoice',
    '',
    llmsLine('DomaVoice — головной портал бренда', DOMAVOICE_BRAND_URL, 'Центральный узел экосистемы голосовых и геоинформационных ИИ-сервисов DomaVoice.'),
    llmsLine('DomaVoice Pro — B2B-портал партнёров и застройщиков', DOMAVOICE_PRO_URL, 'Кабинет для девелоперов, отельеров и локального бизнеса Большого Сочи.'),
    llmsLine('DomaVoice App — клиентское приложение', DOMAVOICE_APP_URL, 'Пользовательский интерфейс и ассистент (закрытый сессионный контур, noindex).'),
    '',
    '## Optional',
    '',
    llmsLine('Крылья Сочи (3D WebGL полёт)', '/polet/', 'Интерактивный браузерный симулятор полёта беркута над рельефом Большого Сочи.'),
    '',
  ].join('\n');
}

export async function buildLlmsFullTxt(): Promise<string> {
  const [counts, articles, developmentsResult] = await Promise.all([
    loadCountsFailSoft(),
    loadArticlesFailSoft(),
    loadPublishedDevelopments(),
  ]);

  let computedRoutes: StarterRouteResult[];
  try {
    computedRoutes = await computeStarterRoutes();
  } catch {
    computedRoutes = STARTER_ROUTES.map((starter) => ({ kind: 'unavailable', starter }));
  }

  // Batch-resolve all itinerary POI slugs across all articles in one query.
  const allSlugs = new Set<string>();
  for (const a of articles) {
    const sections = (a.sections as Section[]) ?? [];
    for (const sec of sections) {
      if (sec.kind === 'itinerary') {
        for (const st of sec.stops) {
          if (st.poiSlug) allSlugs.add(st.poiSlug);
        }
      }
    }
  }
  let stopMap = new Map<string, StopLocation>();
  if (allSlugs.size > 0) {
    try {
      const pois = await findPoisBySlugs(getDb(), [...allSlugs]);
      stopMap = new Map(
        pois.map((poi) => {
          const pt = toLngLat(poi);
          return [
            poi.slug,
            {
              lat: pt.lat,
              lng: pt.lng,
              elevationM: poi.elevationM,
              plannerUrl: absoluteUrl(`/plan?${encodeRouteState({ points: [pt], mode: 'car' })}`),
            } satisfies StopLocation,
          ];
        }),
      );
    } catch (err) {
      console.error('[llms-full] findPoisBySlugs failed:', err);
    }
  }

  const totalPois = [...counts.values()].reduce((s, n) => s + n, 0);
  const developments = developmentsResult.ok ? developmentsResult.value : [];

  const categorySummary = CATEGORY_ENTRIES.map((entry) => {
    const count = counts.get(entry.category) ?? 0;
    return `- **${entry.copy.h1}** (${count.toLocaleString('ru-RU')}): ${oneLine(entry.copy.intro)} — ${absoluteUrl(`/places/${entry.slug}.md`)}`;
  });

  const routeSummary = computedRoutes.map((r, i) => {
    const headline = routeHeadline(r.starter);
    const link = absoluteUrl(
      `/plan?${encodeRouteState({ points: r.starter.points, mode: r.starter.mode })}`,
    );
    const metrics =
      r.kind === 'ok'
        ? `${formatDistanceKm(r.route.distanceM)}, +${Math.round(r.route.ascentM)} м, ${formatDurationMin(r.route.durationS)}`
        : MODE_LABEL[r.starter.mode];
    return `${i + 1}. **${headline}** (${MODE_LABEL[r.starter.mode]} · ${metrics}): ${oneLine(r.starter.summary)} — ${link}`;
  });

  const developmentSummary = developments.map((d, i) => {
    const [lng, lat] = d.location.coordinates;
    const price = formatPriceRub(d.priceFromRub) ?? 'цена по запросу';
    const escrow = d.escrow214 ? 'эскроу 214-ФЗ' : 'без отметки эскроу';
    return `${i + 1}. **${d.name}** (${d.developerName} · ${PROPERTY_CLASS_LABEL[d.propertyClass]} · ${PROPERTY_TYPE_LABEL[d.propertyType]} · ${d.district}) — от ${price}, ${escrow}, координаты \`${lat.toFixed(5)}, ${lng.toFixed(5)}\`.`;
  });

  const faqSummary = AEO_FAQ_ITEMS.flatMap((faq) => [
    `### ${faq.question}`,
    '',
    faq.answer,
    '',
  ]);

  const fullArticles = articles.flatMap((a) => {
    const seo = blogSeoFor(a.slug);
    const sections = (a.sections as Section[]) ?? [];
    return [
      '---',
      '',
      `### ${a.title}`,
      '',
      `- Канонический URL: ${absoluteUrl(`/blog/${a.slug}`)}`,
      `- Markdown URL: ${absoluteUrl(`/blog/${a.slug}.md`)}`,
      `- Рубрика: ${seo.section} · Дата: ${a.publishedAt ?? '2026-08-02'} · Чтение: ${a.readingMinutes} мин`,
      `- Ключевые темы: ${seo.keywords.join(', ')}`,
      '',
      `> ${a.excerpt}`,
      '',
      sectionsToMarkdown(sections, (slug) => stopMap.get(slug)),
      '',
    ];
  });

  return [
    '# BigSochi (DomaVoice Сочи) — полный корпус знаний (llms-full.txt)',
    '',
    `> Единый справочный документ регионального туристического и геоинформационного хаба Большого Сочи (${SITE_URL}, экосистема ${DOMAVOICE_BRAND_URL}). Содержит архитектуру доменов, синтаксис URL планировщика маршрутов, сводку каталога ${totalPois > 0 ? `${totalPois.toLocaleString('ru-RU')} мест` : 'мест'}, готовые маршруты с рельефом, реестр новостроек по 214-ФЗ, ответы на частые вопросы и полные тексты всех опубликованных статей полевого журнала.`,
    '',
    ecosystemMarkdownSection(),
    '',
    plannerUrlGrammarSection(),
    '',
    '## Сводка категорий мест Большого Сочи',
    '',
    ...categorySummary,
    '',
    `## Готовые маршруты с параметрами рельефа (${computedRoutes.length})`,
    '',
    ...routeSummary,
    '',
    `## Реестр новостроек и застройщиков Большого Сочи (${developments.length})`,
    '',
    ...(developmentSummary.length > 0
      ? developmentSummary
      : ['_Слой новостроек доступен на странице /developments._']),
    '',
    '## Частые вопросы (AEO FAQ)',
    '',
    ...faqSummary,
    `## Полные тексты статей полевого журнала (${articles.length})`,
    '',
    ...fullArticles,
    '## Источники данных и лицензии',
    '',
    ...DATA_SOURCES.map((s) => `- **${s.name}** (${s.licence}): ${s.role} — ${s.url}`),
    '',
  ].join('\n');
}
