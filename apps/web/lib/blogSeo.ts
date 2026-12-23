// Per-article SEO metadata that is NOT stored in the DB: curated keyword sets
// and an editorial section label, keyed by slug.
//
// Why a curated map and not derived-from-content:
//   * Keyword meta is still a minor Yandex signal (the primary engine for a
//     Russian Sochi site), and it feeds our own Article JSON-LD `keywords`.
//     Derived keywords (tf-idf over the body) drift toward stopwords and
//     generic terms; a hand-picked set targets the exact high-frequency
//     queries each article was written to capture.
//   * It stays accurate. We wrote these articles against known query clusters,
//     so the keywords are the real search intent, not a guess.
//
// A slug with no entry falls back to DEFAULT_KEYWORDS - correct, just generic.

export type BlogSeo = {
  readonly keywords: readonly string[];
  // Maps to schema.org Article.articleSection - the editorial category.
  readonly section: string;
};

const DEFAULT_SECTION = 'Путешествия по Сочи';

const DEFAULT_KEYWORDS: readonly string[] = [
  'сочи',
  'большой сочи',
  'отдых в сочи',
  'что посмотреть в сочи',
  'путешествие по сочи',
];

const BY_SLUG: Readonly<Record<string, BlogSeo>> = {
  'sochi-s-vysoty-berkuta': { section: 'С воздуха', keywords: ['полёт орла', 'беркут', 'Ахун', 'Красная Поляна', 'игра'] },
  'akhun-i-agura-s-vozduha': { section: 'С воздуха', keywords: ['Орлиные скалы', 'Агурские водопады', 'Ахун', 'полёт'] },
  'mzymta-iz-doliny-k-vershinam': { section: 'С воздуха', keywords: ['Мзымта', 'Роза Хутор', 'Каменный Столб', 'полёт'] },
  'dozhd-v-sochi-dva-muzeya': { section: 'Город', keywords: ['Музей истории Сочи', 'дождь', 'Островский', 'центр'] },
  'matsesta-ot-reki-k-chayu': { section: 'Маршруты', keywords: ['Мацеста', 'чайные плантации', 'морской вокзал'] },
  'dva-sada-sochi': { section: 'Город', keywords: ['Дендрарий', 'Дерево дружбы', 'сады Сочи'] },
  'dagomys-progulka-u-vody': { section: 'Побережье', keywords: ['Дагомыс', 'пляж', 'электричка', 'без машины'] },
  'lazarevskoe-volkonskiy-dolmen': { section: 'Природа', keywords: ['Лазаревское', 'Свирское ущелье', 'Волконский дольмен'] },
  'adler-i-sirius-ptitsy': { section: 'Побережье', keywords: ['птицы', 'Адлер', 'Сириус', 'орнитологический парк'] },
  'hosta-roshcha-i-peshchera': { section: 'Природа', keywords: ['Хоста', 'Тисо-самшитовая роща', 'Воронцовские пещеры'] },
  'odnodnevnyy-marshrut-po-sochi-na-mashine': {
    section: 'Маршруты',
    keywords: [
      'маршрут по сочи на машине',
      'сочи за один день',
      'что посмотреть в сочи за день',
      'однодневный маршрут сочи',
      'сочи на автомобиле',
    ],
  },
  'chto-posmotret-v-sochi': {
    section: 'Достопримечательности',
    keywords: [
      'что посмотреть в сочи',
      'достопримечательности сочи',
      'куда сходить в сочи',
      'интересные места сочи',
      'главные места сочи',
    ],
  },
  'krasnaya-polyana-putevoditel': {
    section: 'Курорты',
    keywords: [
      'красная поляна',
      'красная поляна что посмотреть',
      'красная поляна летом',
      'канатные дороги красная поляна',
      'роза хутор',
    ],
  },
  'olimpiyskiy-park-sochi': {
    section: 'Достопримечательности',
    keywords: [
      'олимпийский парк сочи',
      'сириус сочи',
      'поющие фонтаны сочи',
      'сочи автодром',
      'олимпийский парк что посмотреть',
    ],
  },
  'marshrut-po-sochi-na-3-dnya': {
    section: 'Маршруты',
    keywords: [
      'сочи на 3 дня',
      'маршрут по сочи',
      'сочи на выходные',
      'что успеть в сочи за 3 дня',
      'план поездки в сочи',
    ],
  },
  'vodopady-sochi': {
    section: 'Природа',
    keywords: [
      'водопады сочи',
      'агурские водопады',
      '33 водопада',
      'змейковские водопады',
      'водопад поликаря',
    ],
  },
  'plyazhi-sochi': {
    section: 'Пляжи',
    keywords: [
      'пляжи сочи',
      'лучшие пляжи сочи',
      'дикие пляжи сочи',
      'пляжи адлера',
      'где купаться в сочи',
    ],
  },
  'sochi-zimoy-gornolyzhnye-kurorty': {
    section: 'Зимний отдых',
    keywords: [
      'сочи зимой',
      'горнолыжка сочи',
      'роза хутор',
      'газпром поляна',
      'красная поляна зимой',
      'ски-пасс сочи',
    ],
  },
  'pohody-i-trekking-v-sochi': {
    section: 'Треккинг',
    keywords: [
      'походы сочи',
      'треккинг сочи',
      'горные маршруты сочи',
      'ачишхо',
      'бзерпинский карниз',
      'кавказский заповедник',
    ],
  },
  'sochi-s-detmi': {
    section: 'Семейный отдых',
    keywords: [
      'сочи с детьми',
      'отдых с детьми в сочи',
      'куда сходить с ребёнком в сочи',
      'сочи парк',
      'дельфинарий сочи',
    ],
  },
  'abhaziya-iz-sochi-na-den': {
    section: 'Экскурсии',
    keywords: [
      'абхазия из сочи',
      'экскурсия в абхазию',
      'озеро рица',
      'гагра',
      'новый афон',
      'граница с абхазией',
    ],
  },
  'gde-poest-v-sochi': {
    section: 'Гастрономия',
    keywords: [
      'где поесть в сочи',
      'рестораны сочи',
      'кухня сочи',
      'хачапури сочи',
      'вино краснодарского края',
    ],
  },
  'otdyh-v-sochi-byudzhetno': {
    section: 'Бюджетный отдых',
    keywords: [
      'отдых в сочи бюджетно',
      'сколько стоит отдых в сочи',
      'дешёвый отдых сочи',
      'цены в сочи',
      'как сэкономить в сочи',
    ],
  },
};

export function blogSeoFor(slug: string): BlogSeo {
  return BY_SLUG[slug] ?? { keywords: DEFAULT_KEYWORDS, section: DEFAULT_SECTION };
}
