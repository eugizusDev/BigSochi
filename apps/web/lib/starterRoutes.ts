import type { LngLat, TravelMode } from '@bigsochi/domain';

// Curated starter routes for /routes. These are pure coordinate data - no
// distance/duration/ascent is stored here because those numbers must come from
// the routing engine. Hardcoding them would drift from reality and mislead users.
//
// Coordinates are taken from the POI catalogue (verified against OSM):
//   Krasnaya Polyana    40.2065 / 43.6797
//   Rosa Khutor         40.302  / 43.6602
//   Olympic Park        39.956  / 43.4058
//   Sochi Arboretum     39.744  / 43.5726
//   Akhun Mountain      39.8419 / 43.5497
//   Vorontsovka Caves   39.931  / 43.5386
//   Agursky Waterfalls  39.8969 / 43.5416
//   Tiss-Buxus Grove    39.876  / 43.533
//   Skypark             39.976  / 43.479
//   Riviera Beach       39.719  / 43.591
//   Orlinye Skaly (E)   39.8785 / 43.5566   379 m
//   Orlinye Skaly (W)   39.8228 / 43.5597   379 m
//   Matsesta            39.7891 / 43.5456
//   Akhun (lower)       39.8098 / 43.5565
//   Beloskalskaya cave  39.8818 / 43.5356   180 m
//   Belye Skaly falls   39.8989 / 43.5616
//   Navalishino gorge   39.8958 / 43.5534
//   Akhshtyr cave       39.9958 / 43.5209
//   33 Waterfalls       39.5583 / 43.8415
//   Zmeykovsky falls    39.8162 / 43.6361
//
// Every stop above is verified routable by scripts/check-starter-routes.mjs.
// Run it after editing this file: a stop can sit in the catalogue and still be
// unreachable by a given profile, and nothing else in the toolchain catches it.
//
// PROVENANCE: these itineraries are composed from OUR catalogue. Komoot and
// Outdooractive tracks are user-generated content under their own terms -
// copying that geometry would be both a licence problem and a content-
// authenticity one. The places here are public (OSM); the sequencing is
// editorial, and every metre of geometry comes from our own router.

export type StarterRoute = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly mode: TravelMode;
  // Ordered stops: the routing engine interpolates the actual path between them.
  // Two stops = A-to-B, three+ = A via B to C (etc.).
  readonly points: readonly LngLat[];
};

// Mix of coastal, mountain, hiking, cycling and driving routes. The list is a
// browsable catalogue (like komoot/discover), so all three travel modes must be
// represented - a "sport" filter with one populated option is a dead control.
export const STARTER_ROUTES: readonly StarterRoute[] = [
  {
    slug: 'agursky-waterfalls-loop',
    title: 'Агурские водопады',
    summary:
      'Лесная прогулка от дендрария через Орлиные скалы к водопадам - самый популярный пешеходный маршрут Сочи.',
    mode: 'foot',
    points: [
      { lng: 39.744, lat: 43.5726 }, // Sochi Arboretum - trailhead
      { lng: 39.8419, lat: 43.5497 }, // Akhun Mountain - midpoint viewpoint
      { lng: 39.8969, lat: 43.5416 }, // Agursky Waterfalls - endpoint
    ],
  },
  {
    slug: 'tiss-buxus-forest-walk',
    title: 'Тисо-самшитовая роща',
    summary:
      'Заповедный лес с реликтовыми деревьями и пещерами вблизи Хосты. Пешеходная кольцевая тропа с разметкой.',
    mode: 'foot',
    points: [
      { lng: 39.876, lat: 43.533 }, // Tiss-Buxus Grove entrance
      { lng: 39.931, lat: 43.5386 }, // Vorontsovka Caves - nearby attraction
    ],
  },
  {
    slug: 'olympic-park-drive',
    title: 'Адлер - Олимпийский парк',
    summary:
      'Короткий выезд из центра Адлера к Олимпийскому парку: трасса Формулы-1, факел и набережная у моря.',
    mode: 'car',
    points: [
      { lng: 39.92309, lat: 43.42666 }, // Adler centre
      { lng: 39.94233, lat: 43.41528 }, // Approach from the Mzymta
      { lng: 39.96034, lat: 43.40359 }, // Road access, outside the pedestrian park
    ],
  },
  {
    slug: 'rosa-khutor-scenic-drive',
    title: 'Сочи - Роза Хутор',
    summary:
      'Горный серпантин по долине реки Мзымта: от побережья до горнолыжного курорта на высоте 560 м.',
    mode: 'car',
    points: [
      { lng: 39.7232, lat: 43.5804 }, // Sochi sea terminal
      { lng: 40.2065, lat: 43.6797 }, // Krasnaya Polyana - village stop
      { lng: 40.302, lat: 43.6602 }, // Rosa Khutor - final destination
    ],
  },
  {
    slug: 'krasnaya-polyana-ridge-hike',
    title: 'Красная Поляна - хребет',
    summary:
      'Высокогорный пеший маршрут из посёлка на хребет: субальпийские луга, панорамы Главного Кавказского хребта.',
    mode: 'foot',
    points: [
      { lng: 40.2065, lat: 43.6797 }, // Krasnaya Polyana village
      { lng: 40.302, lat: 43.6602 }, // Rosa Khutor upper cable car
    ],
  },
  {
    slug: 'akhun-peak-loop',
    title: 'Гора Ахун и Воронцовские пещеры',
    summary:
      'Два главных природных объекта Большого Сочи в одном маршруте: башня на Ахуне и сталактитовые пещеры.',
    mode: 'foot',
    points: [
      { lng: 39.8419, lat: 43.5497 }, // Akhun Mountain
      { lng: 39.8969, lat: 43.5416 }, // Agursky Waterfalls via
      { lng: 39.931, lat: 43.5386 }, // Vorontsovka Caves
    ],
  },
  {
    slug: 'arboretum-orlinye-skaly',
    title: 'Дендрарий - Орлиные скалы',
    summary:
      'Подъём от субтропического парка к скальному обрыву над Агурским ущельем. Классическая полудневная прогулка с видом на море.',
    mode: 'foot',
    points: [
      { lng: 39.744, lat: 43.5726 }, // Sochi Arboretum
      { lng: 39.8228, lat: 43.5597 }, // Orlinye Skaly - western viewpoint
      { lng: 39.8785, lat: 43.5566 }, // Orlinye Skaly - eastern viewpoint
    ],
  },
  {
    slug: 'matsesta-akhun-climb',
    title: 'Мацеста - гора Ахун',
    summary:
      'От бальнеологического курорта в долине Мацесты наверх к смотровой башне 1936 года. Набор высоты почти от нуля до 663 м.',
    mode: 'foot',
    points: [
      { lng: 39.7891, lat: 43.5456 }, // Matsesta
      { lng: 39.8098, lat: 43.5565 }, // Akhun - lower viewpoint
      { lng: 39.8419, lat: 43.5497 }, // Akhun summit
    ],
  },
  {
    slug: 'khosta-belye-skaly-caves',
    title: 'Хоста - Белые скалы',
    summary:
      'Тисо-самшитовая роща, известняковые гроты Белоскальского массива и водопад в верховьях. Реликтовый лес без набора высоты.',
    mode: 'foot',
    points: [
      { lng: 39.876, lat: 43.533 }, // Tiss-Buxus Grove
      { lng: 39.8818, lat: 43.5356 }, // Beloskalskaya cave
      { lng: 39.8989, lat: 43.5616 }, // Belye Skaly waterfall
    ],
  },
  {
    slug: 'navalishino-vorontsovka-walk',
    title: 'Навалишинское ущелье - Воронцовка',
    summary:
      'Каньон реки Хоста и выход к главной пещерной системе Западного Кавказа. Тропа идёт по дну ущелья вдоль воды.',
    mode: 'foot',
    points: [
      { lng: 39.8958, lat: 43.5534 }, // Navalishino gorge
      { lng: 39.931, lat: 43.5386 }, // Vorontsovka Caves
    ],
  },
  {
    slug: 'riviera-arboretum-seafront',
    title: 'Ривьера - Дендрарий',
    summary:
      'Городской маршрут вдоль набережной: от пляжа Ривьера через центр к парку с коллекцией субтропических растений.',
    mode: 'foot',
    points: [
      { lng: 39.719, lat: 43.591 }, // Riviera Beach
      { lng: 39.744, lat: 43.5726 }, // Sochi Arboretum
    ],
  },
  {
    slug: 'coastal-bike-riviera-skypark',
    title: 'Вдоль моря: Ривьера - Скайпарк',
    summary:
      'Длинный прибрежный перегон на велосипеде через Мацесту, Хосту и Адлер. Почти без набора высоты, но с постоянным видом на воду.',
    mode: 'bike',
    points: [
      { lng: 39.719, lat: 43.591 }, // Riviera Beach
      { lng: 39.876, lat: 43.533 }, // Tiss-Buxus Grove - midway
      { lng: 39.976, lat: 43.479 }, // Skypark
    ],
  },
  {
    slug: 'mzymta-valley-bike',
    title: 'Долина Мзымты на велосипеде',
    summary:
      'Велосипедный подъём по долине от Олимпийского парка к Красной Поляне. Долгий равномерный набор вдоль реки.',
    mode: 'bike',
    points: [
      { lng: 39.956, lat: 43.4058 }, // Olympic Park
      { lng: 39.9958, lat: 43.5209 }, // Akhshtyr cave - valley stop
      { lng: 40.2065, lat: 43.6797 }, // Krasnaya Polyana
    ],
  },
  {
    slug: '33-waterfalls-drive',
    title: '33 водопада',
    summary:
      'Выезд на северо-запад к каскаду в долине реки Шахе - самая посещаемая водопадная система побережья.',
    mode: 'car',
    points: [
      { lng: 39.719, lat: 43.591 }, // Riviera Beach - Sochi start
      { lng: 39.5583, lat: 43.8415 }, // 33 Waterfalls
    ],
  },
  {
    slug: 'zmeykovskie-falls-drive',
    title: 'Змейковские водопады',
    summary:
      'Короткий выезд в долину реки Мацеста к цепочке небольших водопадов. Удобно совместить с бальнеологическим курортом.',
    mode: 'car',
    points: [
      { lng: 39.7891, lat: 43.5456 }, // Matsesta
      { lng: 39.8162, lat: 43.6361 }, // Zmeykovsky waterfall
    ],
  },
];
