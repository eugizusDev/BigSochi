// Single source of truth for Answer Engine Optimization (AEO) FAQ items.
//
// Invariant: Google, Yandex, and generative answer engines require every item in
// a Schema.org `FAQPage` block to match visible on-page Q&A copy verbatim. Both
// `/features` (visible HTML + FAQPage JSON-LD) and `/features.md` /
// `/llms-full.txt` read from this module so they can never drift.
//
// Copy tone follows MASTER.md: address the reader as "вы", lead with concrete
// facts (coordinates, elevation, districts, offline caching limits), and never
// promise physical trail accessibility solely from database presence.

export type FaqEntry = {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
};

export const AEO_FAQ_ITEMS: readonly FaqEntry[] = [
  {
    id: 'terrain-elevation-routing',
    question: 'Как построить маршрут по Большому Сочи с учётом набора высоты и рельефа?',
    answer:
      'Откройте планировщик на странице /plan, выберите способ передвижения (пешком, на велосипеде или на автомобиле) и поставьте от двух до десяти точек на карте или через поиск по каталогу мест. Движок GraphHopper рассчитает дистанцию, время в пути, суммарный набор и сброс высоты и построит интерактивный профиль рельефа вдоль всего маршрута.',
  },
  {
    id: 'offline-mountains-map',
    question: 'Работает ли карта Большого Сочи без мобильного интернета в горах?',
    answer:
      'Да, базовую векторную карту региона (архив PMTiles и обзорную схему 400 км) и сохранённые маршруты можно заранее скачать в кэш браузера на странице планировщика. Просмотр карты и сохранённых линий работает офлайн; для расчёта нового маршрута по дорожной сети требуется подключение к интернету.',
  },
  {
    id: 'greater-sochi-coverage',
    question: 'Какие районы и курорты охватывает каталог и карта BigSochi?',
    answer:
      'Карта и каталог охватывают весь Большой Сочи от черноморского побережья до вершин Западного Кавказа: Центральный, Хостинский, Адлерский и Лазаревский районы, федеральную территорию Сириус, Дагомыс, Мацесту, Красную Поляну, Эсто-Садок и Розу Хутор.',
  },
  {
    id: 'data-sources-verification',
    question: 'Откуда берутся координаты мест, высоты и данные о тропах?',
    answer:
      'Дорожная сеть и координаты объектов основаны на открытых данных OpenStreetMap (лицензия ODbL 1.0), высоты и рельеф — на цифровых моделях NASA SRTM и Mapzen Terrain Tiles (AWS Open Data), спутниковая подложка режима «Крылья Сочи» — на обработанных снимках Copernicus Sentinel-2. Наличие тропы на карте не заменяет проверку сезонного режима Кавказского заповедника и Сочинского национального парка перед выходом в горы.',
  },
  {
    id: 'developments-214fz-layer',
    question: 'Что показывает слой «Новостройки» и как отмечаются эскроу-счета по 214-ФЗ?',
    answer:
      'Раздел /developments и дополнительный слой в планировщике отображают жилые комплексы, апарт-отели и гостиничные кластеры Большого Сочи с разделением юридического статуса объекта (квартиры или апартаменты), ценовым порогом, сроком сдачи, застройщиком, точностью геокодирования (до здания или до улицы) и отметкой продаж через эскроу-счета по 214-ФЗ. Партнёрское подключение застройщиков и локального бизнеса ведётся через B2B-контур pro.domavoice.ru.',
  },
  {
    id: 'shareable-url-format',
    question: 'Можно ли передать готовый маршрут ссылкой или открыть его в 3D-полёте?',
    answer:
      'Все точки и выбранный профиль передвижения кодируются прямо в адресной строке планировщика в формате ?wp=широта,долгота_широта,долгота&mode=foot|bike|car. Эту ссылку можно отправить собеседнику или переключить в режим «Крылья Сочи» (/polet/), чтобы пролететь над маршрутом от первого лица над 3D-рельефом Кавказа.',
  },
];
