// Real capabilities of the BigSochi planner - every claim here must remain
// true in the codebase. Remove an entry the moment the feature is pulled;
// do not add entries for things not yet shipped.

export type Feature = {
  readonly id: string;
  // Short label used as the section heading (h2 or h3).
  readonly title: string;
  // One-to-three sentence description. Plain prose, no HTML.
  readonly body: string;
  // Optional deep-link to the relevant part of the product.
  readonly href?: string;
};

// Ordered by salience: the most compelling capabilities first.
export const FEATURES: readonly Feature[] = [
  {
    id: 'terrain-routing',
    title: 'Маршруты с учётом рельефа',
    body: 'Выберите пеший, велосипедный или автомобильный маршрут. Сравните расстояние, время в пути и набор высоты.',
    href: '/plan',
  },
  {
    id: 'elevation-profile',
    title: 'Профиль высот',
    body: 'Проведите по графику под картой. Маркер покажет, где начинается крутой подъём и в какой точке тропа идёт вниз.',
    href: '/plan',
  },
  {
    id: 'sun-and-shade',
    title: 'Солнце и тени гор',
    body: 'Выберите дату и время старта. Карта покажет, какие склоны закрыты хребтами, а под маршрутом появится, сколько километров вы пройдёте в тени и успеете ли до заката.',
    href: '/plan',
  },
  {
    id: 'multi-waypoint',
    title: 'До десяти остановок',
    body: 'Добавляйте места из каталога или ставьте точки прямо на карте. Порядок остановок можно менять, а последний шаг — отменить.',
    href: '/plan',
  },
  {
    id: 'poi-search',
    title: 'Поиск по каталогу 2 500+ мест',
    body: 'Найдите водопад, кафе или смотровую площадку. Из карточки места можно сразу перейти к этой точке на карте.',
    href: '/places',
  },
  {
    id: 'gem-suggestions',
    title: 'Места по пути',
    body: 'Посмотрите, что есть рядом с маршрутом и сколько времени займёт заезд к интересному месту.',
    href: '/plan',
  },
  {
    id: 'isochrones',
    title: 'Что рядом за полчаса',
    body: 'Выберите старт и посмотрите, куда можно добраться за 15, 30 или 60 минут.',
    href: '/plan',
  },
  {
    id: 'basemaps',
    title: 'Четыре вида карты',
    body: 'Схема для улиц, тёмный HUD-рельеф для контрастных треков и ночной работы, спутник для местности и топографический рельеф для хребтов и долин.',
    href: '/plan',
  },
  {
    id: 'offline-map',
    title: 'Офлайн-карта региона',
    body: 'Заранее скачайте схему Большого Сочи в браузере. Она останется доступной без связи. Для расчёта нового пути по дорогам понадобится интернет.',
    href: '/plan',
  },
  {
    id: 'self-hosted',
    title: 'Полёт с беркутом',
    body: 'Переключитесь в режим «Полёт». Соедините точки по воздуху и пролетите между маяками вручную или на автопилоте.',
    href: '/plan',
  },
];

// Attribution is a licence obligation for the data sources, not a footnote.
export type DataSource = {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly licence: string;
  readonly url: string;
};

export const DATA_SOURCES: readonly DataSource[] = [
  {
    id: 'osm',
    name: 'OpenStreetMap',
    role: 'Карта и каталог 2 500+ мест',
    licence: 'ODbL 1.0',
    url: 'https://www.openstreetmap.org/copyright',
  },
  {
    id: 'mapzen',
    name: 'Mapzen / AWS Open Data',
    role: 'Данные о рельефе (цифровая модель высот)',
    licence: 'CC BY 4.0 / public domain',
    url: 'https://registry.opendata.aws/terrain-tiles/',
  },
  {
    id: 'copernicus-dem',
    name: 'Copernicus DEM GLO-30',
    role: 'Высоты карты: тени, 3D, горизонтали и срез',
    licence: '© DLR, Airbus, ESA',
    url: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
  },
  {
    id: 'graphhopper',
    name: 'GraphHopper',
    role: 'Движок маршрутизации с рельефом',
    licence: 'Apache 2.0',
    url: 'https://www.graphhopper.com/',
  },
  {
    id: 'maplibre',
    name: 'MapLibre GL JS',
    role: 'Рендеринг интерактивной карты',
    licence: 'BSD 3-Clause',
    url: 'https://maplibre.org/',
  },
];
