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
    body:
      'Движок GraphHopper прокладывает путь по реальному рельефу западного Кавказа: учитывает набор и сброс высоты, выбирает оптимальный профиль покрытия - пешеходный, велосипедный или автомобильный. Плоские километры здесь не считаются.',
    href: '/plan',
  },
  {
    id: 'elevation-profile',
    title: 'Профиль высот со скрабом',
    body:
      'Под картой строится интерактивный профиль высот маршрута. Скраб по профилю синхронно перемещает маркер на карте - видно точку, соответствующую любому участку подъёма или спуска. Цвет ленты кодирует высотный пояс.',
    href: '/plan',
  },
  {
    id: 'multi-waypoint',
    title: 'Мульти-точечные маршруты',
    body:
      'До десяти точек в одном маршруте: кликайте на карте или ищите место из каталога. Точки можно переставлять перетаскиванием, а история шагов поддерживает undo и redo - случайный клик не сломает маршрут.',
    href: '/plan',
  },
  {
    id: 'poi-search',
    title: 'Поиск по каталогу 2 500+ мест',
    body:
      'Все точки из OpenStreetMap для Большого Сочи доступны в поиске прямо в планировщике: водопады, смотровые площадки, пещеры, рестораны. Найденное место добавляется в маршрут одним кликом.',
    href: '/places',
  },
  {
    id: 'gem-suggestions',
    title: 'Подсказки "жемчужин" рядом с маршрутом',
    body:
      'Пока строится маршрут, планировщик показывает интересные места поблизости с честной оценкой крюка: сколько метров и минут добавит заезд. Ни одна скрытая смотровая не останется незамеченной.',
    href: '/plan',
  },
  {
    id: 'isochrones',
    title: 'Изохроны: куда успеть за 15, 30 или 60 минут',
    body:
      'Нарисуйте зону досягаемости от любой точки карты: за 15, 30 или 60 минут пешком или на машине. Удобно спланировать, что можно успеть из базового лагеря.',
    href: '/plan',
  },
  {
    id: 'basemaps',
    title: 'Три подложки: схема, спутник, рельеф',
    body:
      'Переключайте слои прямо в планировщике: векторная схема для городской навигации, спутниковый снимок для проверки тропы, рельефная тень для понимания горного профиля.',
    href: '/plan',
  },
  {
    id: 'offline-map',
    title: 'Офлайн-карта региона',
    body:
      'Векторные тайлы всего Большого Сочи загружаются один раз и работают без интернета. В горах, где сотовая сеть пропадает за первым же хребтом, карта остаётся полностью функциональной.',
    href: '/plan',
  },
  {
    id: 'self-hosted',
    title: 'Собственная картография без коммерческих API',
    body:
      'Никаких ключей Google Maps и лимитов запросов. Тайловый сервер, движок маршрутизации и каталог мест работают на собственной инфраструктуре: скорость и доступность не зависят от внешних платформ.',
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
