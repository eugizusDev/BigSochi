// Slug <-> PoiCategory contract for the /places/* routes.
//
// Canonical slugs are the PoiCategory enum values themselves (readable latin)
// so they stay in sync with the existing CategoryGrid links that already use
// /places/${category}. Russian aliases (vodopady etc.) are listed in
// SLUG_ALIASES for future redirect middleware without touching this contract.

import type { PoiCategory } from '@bigsochi/domain';

export const collectionNames: Record<PoiCategory, string> = {
  restaurant: 'Где поесть', museum: 'Музеи', viewpoint: 'Смотровые',
  waterfall: 'Водопады', other: 'Другие места', cave: 'Пещеры',
  glamping: 'Глэмпинги', park: 'Парки', beach: 'Пляжи', resort: 'Курорты', trail: 'Тропы',
};

export type CategoryPageCopy = {
  // Russian h1 rendered in <h1> and <title>.
  readonly h1: string;
  // One-to-two sentence intro paragraph rendered below the h1.
  readonly intro: string;
  // Template for the <meta name="description"> content.
  // Use {count} as the placeholder for the real POI count.
  readonly metaDescription: (count: number) => string;
};

export type CategoryEntry = {
  readonly slug: string;
  readonly category: PoiCategory;
  readonly copy: CategoryPageCopy;
};

// Ordered by catalogue volume (desc) so the most content-rich pages come first
// in sitemaps and index grids.
const ENTRIES: readonly CategoryEntry[] = [
  {
    slug: 'restaurant',
    category: 'restaurant',
    copy: {
      h1: 'Гастрономия Большого Сочи',
      intro:
        'Кафе у моря, рестораны в центре и горные трактиры. Выберите место для завтрака или ужина и добавьте его в свой маршрут.',
      metaDescription: (count) =>
        `${count} заведений питания в Большом Сочи на интерактивной карте BigSochi. Рестораны, кафе и кавказская кухня с координатами.`,
    },
  },
  {
    slug: 'museum',
    category: 'museum',
    copy: {
      h1: 'Музеи и культурные объекты',
      intro:
        'Исторические, краеведческие и тематические музеи региона: от дендрария с вековыми деревьями до олимпийских объектов и горных этнографических экспозиций.',
      metaDescription: (count) =>
        `${count} музеев и культурных объектов Большого Сочи с координатами. Краеведение, история и природа на одной карте BigSochi.`,
    },
  },
  {
    slug: 'viewpoint',
    category: 'viewpoint',
    copy: {
      h1: 'Смотровые площадки Большого Сочи',
      intro:
        'От побережья до горных перевалов. Сравните высоту площадок и откройте на карте ту, с которой хотите увидеть Сочи.',
      metaDescription: (count) =>
        `${count} смотровых площадок Большого Сочи на карте с высотами. Лучшие виды региона - от морского горизонта до кавказских вершин.`,
    },
  },
  {
    slug: 'waterfall',
    category: 'waterfall',
    copy: {
      h1: 'Водопады Большого Сочи',
      intro:
        'Более двухсот водопадов от морского берега до субальпийских лугов: одиночные каскады, многоступенчатые системы и труднодоступные горные потоки. Каждый объект снабжён координатами GPS.',
      metaDescription: (count) =>
        `${count} водопадов Большого Сочи с координатами GPS на карте BigSochi. Агурские, Ореховские и другие каскады - с маршрутами и профилями высот.`,
    },
  },
  {
    slug: 'other',
    category: 'other',
    copy: {
      h1: 'Другие интересные места',
      intro:
        'Озёра, каньоны, памятники и исторические здания. Загляните на карту, чтобы найти остановку по пути.',
      metaDescription: (count) =>
        `${count} необычных мест Большого Сочи на карте BigSochi. Природные феномены и нестандартные объекты с координатами и описаниями.`,
    },
  },
  {
    slug: 'cave',
    category: 'cave',
    copy: {
      h1: 'Пещеры Большого Сочи',
      intro:
        'Карстовые пещеры западного Кавказа: от оборудованных туристических маршрутов до диких гротов для спелеологов. Каждый объект содержит координаты входа и отметку высоты.',
      metaDescription: (count) =>
        `${count} пещер Большого Сочи с координатами. Карстовые гроты западного Кавказа на карте BigSochi - для туристов и спелеологов.`,
    },
  },
  {
    slug: 'glamping',
    category: 'glamping',
    copy: {
      h1: 'Глэмпинг в Большом Сочи',
      intro:
        'Где остановиться на природе у побережья и в горах. Выберите площадку и посмотрите, какие маршруты проходят рядом.',
      metaDescription: (count) =>
        `${count} глэмпинг-объектов Большого Сочи на карте BigSochi. Комфортный отдых на природе в горах и у моря.`,
    },
  },
  {
    slug: 'park',
    category: 'park',
    copy: {
      h1: 'Парки и природные зоны',
      intro:
        'Национальные парки, заповедные территории и городские парки Большого Сочи. Места для прогулок с описаниями, координатами и отметками высот.',
      metaDescription: (count) =>
        `${count} парков и природных зон Большого Сочи на карте BigSochi. Заповедники и городские парки с маршрутами и координатами.`,
    },
  },
  {
    slug: 'beach',
    category: 'beach',
    copy: {
      h1: 'Пляжи Большого Сочи',
      intro:
        'Черноморские пляжи региона: галечные и песчаные, городские и дикие. Координаты, описания и ориентиры для самостоятельного поиска.',
      metaDescription: (count) =>
        `${count} пляжей Большого Сочи на карте BigSochi. Черноморские пляжи с координатами и описаниями для самостоятельного отдыха.`,
    },
  },
  {
    slug: 'resort',
    category: 'resort',
    copy: {
      h1: 'Курорты и горнолыжные комплексы',
      intro:
        'Курортные объекты Большого Сочи: горнолыжные комплексы, санатории и спортивные зоны. Координаты и описания для планирования поездки.',
      metaDescription: (count) =>
        `${count} курортных объектов Большого Сочи на карте BigSochi. Горнолыжные комплексы и санатории с координатами.`,
    },
  },
  {
    slug: 'trail',
    category: 'trail',
    copy: {
      h1: 'Туристические тропы и треки',
      intro:
        'Пешеходные маршруты и тропы Большого Сочи: от облагороженных экотроп до горных трекинговых маршрутов. Каждый объект снабжён координатами и отметкой высоты.',
      metaDescription: (count) =>
        `${count} туристических троп Большого Сочи на карте BigSochi. Пешеходные маршруты западного Кавказа с профилями высот.`,
    },
  },
];

// Russian URL alias -> canonical slug (= PoiCategory value).
// Kept here so future redirect middleware can import a single source of truth
// without touching page components.
export const SLUG_ALIASES: Readonly<Record<string, string>> = {
  vodopady: 'waterfall',
  peshchery: 'cave',
  smotrovye: 'viewpoint',
  plyazhi: 'beach',
  parki: 'park',
  muzei: 'museum',
  gastro: 'restaurant',
  glamping: 'glamping', // same in both systems
};

// O(1) lookup by slug for route resolution.
const BY_SLUG = new Map<string, CategoryEntry>(ENTRIES.map((e) => [e.slug, e]));

export function getCategoryEntry(slug: string): CategoryEntry | undefined {
  return BY_SLUG.get(slug);
}

// Ordered list for index page and generateStaticParams.
export const CATEGORY_ENTRIES: readonly CategoryEntry[] = ENTRIES;
