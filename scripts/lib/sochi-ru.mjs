// Russian names for the Sochi hiking dataset.
//
// These are RESTORATIONS, not translations. Komoot machine-translates
// user-submitted Russian labels into English for its international UI, so
// "Agura Waterfalls" is a round-trip of "Агурские водопады" and the English is
// the derived form. Putting the English on a Russian-language product would be
// serving a worse copy of data that started out correct.
//
// Priority when choosing a name:
//   1. A verified toponym already in the catalogue (OSM), discovered by spatial
//      proximity - e.g. komoot's "Efremov's Viewpoint" sits 16 m from the OSM
//      node "Кругозор Ефремова". OSM wins: it is what signage and locals use.
//   2. The established Russian name of the feature, where it is unambiguous
//      (Агурские водопады, Тисо-самшитовая роща, Сочинский дендрарий).
//   3. A descriptive Russian rendering for genuinely generic labels
//      ("Waterfall in Sochi National Park" -> "Водопад в Сочинском нацпарке").
//
// Anything not covered falls through to the English original rather than to a
// machine transliteration: a wrong Russian name is worse than a visibly foreign
// one, because it looks authoritative.

/** Highlight name (komoot English) -> Russian. */
export const POI_RU = new Map(Object.entries({
  'Krasnaya Polyana – Esto-Sadok Trail': 'Тропа Красная Поляна — Эсто-Садок',
  'Trailhead in Sochi National Park': 'Начало тропы, Сочинский нацпарк',
  'Keivu Waterfall': 'Водопад Кейва',
  'Keyva Waterfall': 'Водопад Кейва',
  'Sochi National Park': 'Сочинский национальный парк',
  'Waterfall and Pool in Sochi National Park': 'Водопад с купелью, Сочинский нацпарк',
  'Suspension Bridge in Sochi National Park': 'Подвесной мост, Сочинский нацпарк',
  'Prometheus Statue': 'Статуя Прометея',
  'Agura Waterfalls': 'Агурские водопады',
  'Waterfall in Sochi National Park': 'Водопад в Сочинском нацпарке',
  'Polikarya Waterfall': 'Водопад Поликаря',
  'Polikarya Falls': 'Водопады Поликаря',
  'Poykarya Waterfall': 'Водопад Пойкаря',
  'Cave in Sochi National Park': 'Ахунская пещера',
  'Chara Waterfall': 'Водопад «Чара»',
  "Efremov's Viewpoint": 'Кругозор Ефремова',
  'View of the Cliffs and the Sea, Sochi National Park': 'Вид на скалы и море, Сочинский нацпарк',
  'Uspensky Dacha (1884)': 'Дача Успенского (1884)',
  'Kamenniy Stolb': 'Каменный Столб',
  'Stone Pillar Viewpoint': 'Смотровая «Каменный Столб»',
  'Sochifornia Beach': 'Пляж «Сочифорния»',
  'Sochi Arboretum': 'Сочинский дендрарий',
  'Svetlana Guesthouse': 'Пансионат «Светлана»',
  'Mount Akhun Tower': 'Башня на горе Ахун',
  'Suspension Bridge at 2200 Meters, Sochi National Park': 'Подвесной мост на 2200 м',
  'Fisht Shelter': 'Приют «Фишт»',
  'Achipsinskaya Fortress': 'Ачипсинская крепость',
  'Alchurs Viewpoint': 'Смотровая Альчурс',
  'Rosa Khutor Resort': 'Курорт «Роза Хутор»',
  'Golden Waterfall': 'Золотой водопад',
  'Orekhovsky Waterfall': 'Ореховский водопад',
  'Trail to Mount Akhun': 'Тропа на гору Ахун',
  'View of the Mountains in Sochi National Park': 'Вид на горы, Сочинский нацпарк',
  'Phytophantasy Garden Corner by S. I. Venchagov': 'Уголок «Фитофантазия» С. И. Венчагова',
  'Wooden Suspension Bridge': 'Деревянный подвесной мост',
  'Natural Swimming Spot in Tiso-Boxwood Grove': 'Купель в Тисо-самшитовой роще',
  'Canyon in the Yew-Boxwood Grove': 'Каньон в Тисо-самшитовой роще',
  'River Beach on the Khosta River': 'Пляж на реке Хоста',
  'Fresh Spring': 'Родник',
  'Sochi River': 'Река Сочи',
  'Bridge Over the Agva River': 'Мост через реку Агва',
  'Cirque 1, Sochi National Park': 'Цирк 1, Сочинский нацпарк',
  'Cirque 2, Sochi National Park': 'Цирк 2, Сочинский нацпарк',
  'Dacha of P.A. Krasyuk': 'Дача П. А. Красюка',
  "A. P. Brazol's Dacha (1904)": 'Дача А. П. Бразоля (1904)',
  'Pokrovsky Dacha (Sanatorium Moscow)': 'Дача Покровского (санаторий «Москва»)',
  'Matsesta Embankment': 'Мацестинская набережная',
  'Fisht-Oshten Pass': 'Фишт-Оштеновский перевал',
  Cave: 'Пещера',
  'Rosa Peak – Polyana 2200': 'Роза Пик — Поляна 2200',
  // Also registered as separate fragments: when this highlight is chained with
  // another in a title ("Kamenniy Stolb – Rosa Peak – Polyana 2200"), the
  // whole-name lookup cannot fire and the parts have to resolve individually.
  'Rosa Peak': 'Роза Пик',
  'Polyana 2200': 'Поляна 2200',
  'Svanidze Waterfall': 'Водопад Сванидзе',
  'Wooden Bridge and Mountain View in Sochi National Park': 'Деревянный мост и вид на горы',
  'Achishko Waterfalls': 'Ачишховские водопады',
  'Sedaya Rock Formation': 'Скала Седая',
  'View of Rosa Khutor': 'Вид на Роза Хутор',
  'Forest Stream in Sochi National Park': 'Лесной ручей, Сочинский нацпарк',
  'Psakho River': 'Река Псахо',
  'Waterfall in the Canyon': 'Водопад в каньоне',
  'Nakhazo Camping Area': 'Кемпинг «Нахазо»',
  'Fisht Minor Glacier': 'Малый Фиштинский ледник',
  'Maly Fishtinsky Glacier': 'Малый Фиштинский ледник',
  'Nikolai Ostrovsky Museum': 'Литературно-мемориальный музей Н. Островского',
  'White Cliffs Canyon': 'Каньон «Белые скалы»',
  'Observation Deck at 1,822 Meters': 'Смотровая площадка на 1822 м',
  'Quarry in Sochi National Park': 'Карьер, Сочинский нацпарк',
  'Waterfall on the Mzymta River': 'Водопад на реке Мзымта',
  'Privalny Waterfall': 'Привальный водопад',
  'Dzykhra Reservoir': 'Дзыхринское водохранилище',
  'Lake Psenodakh': 'Озеро Псенодах',
  'Last Waterfall, Sochi National Park': 'Последний водопад, Сочинский нацпарк',
}));

/** Trailhead / settlement name -> Russian. Some CSV rows are already Russian. */
export const PLACE_RU = new Map(Object.entries({
  Khosta: 'Хоста',
  'Rosa Khutor': 'Роза Хутор',
  Estosadok: 'Эсто-Садок',
  'Yew-and-Boxwood Tree Grove': 'Тисо-самшитовая роща',
  'RusSki Gorki Jumping Center': 'комплекс «Русские Горки»',
  'Krasnaya Polyana': 'Красная Поляна',
  'Height 2320': 'Высота 2320',
  Sochi: 'Сочи',
  'Agur Waterfalls': 'Агурские водопады',
  Orekhovskiy: 'Ореховка',
  Adler: 'Адлер',
  'Akhun tower': 'башня Ахун',
  'Staraya Matsesta': 'Старая Мацеста',
  Galitsyno: 'Галицыно',
  Semyonovka: 'Семёновка',
  'Verkhniy Yurt': 'Верхний Юрт',
  'Krasnaya Volya': 'Красная Воля',
  'Akhshtyrskaya Cave': 'Ахштырская пещера',
  'Mamaisky Forest Park': 'Мамайский лесопарк',
  'Slava Metreveli Central Stadium': 'стадион им. Славы Метревели',
  'Bobsleigh track "Sanki"': 'санно-бобслейная трасса «Санки»',
  'Школа № 38': 'школа № 38',
  'Научный парк': 'Научный парк',
  Сириус: 'Сириус',
  Сочи: 'Сочи',
  Мацеста: 'Мацеста',
  Дольмен: 'Дольмен',
  'Эсто-Садок': 'Эсто-Садок',
  'Роза Хутор': 'Роза Хутор',
  Ореховка: 'Ореховка',
  'Приют Ветров': 'Приют Ветров',
  'Горный хрусталь': 'Горный хрусталь',
  'Зелёная Роща': 'Зелёная Роща',
  'ручей Ярмолинского': 'ручей Ярмолинского',
  'Водопад Менделя': 'Водопад Менделя',
  'Аибга 1': 'Аибга 1',
  'Малый Ахун (в сторону Адлера)': 'Малый Ахун',
  'Водопад "Чара"': 'Водопад «Чара»',
}));

/** Bare English fragments that appear inside generated route titles. */
const TITLE_FRAGMENT_RU = new Map(Object.entries({
  Hiking: 'Пеший маршрут',
}));

const ru = (map, key) => map.get(key) ?? map.get(key?.trim()) ?? null;

/**
 * Wrap a trailhead in guillemets, unless it already carries its own.
 *
 * Russian typography nests as «... „...“ ...», never «... «...» ...», so
 * quoting a name that is already quoted - «Водопад «Чара»» - is wrong twice
 * over: the wrong mark AND a doubled closing pair the reader has to untangle.
 * A name that already announces itself with quotes needs no further help.
 */
function quoted(name) {
  return /[«»"]/.test(name) ? name : `«${name}»`;
}

/** POI name -> Russian, falling back to the original when unmapped. */
export function poiNameRu(name) {
  return ru(POI_RU, name) ?? name;
}

/** Place name -> Russian, falling back to the original when unmapped. */
export function placeNameRu(name) {
  return ru(PLACE_RU, name) ?? name;
}

/**
 * Rewrite a komoot route title into Russian.
 *
 * Titles are machine-generated from a fixed template - "A – B loop from C" -
 * so they can be recomposed rather than translated as prose. Everything before
 * " loop from " is a dash-joined list of highlights; everything after is the
 * trailhead. Both halves are looked up in the maps above.
 *
 * Russian typography differs here in two ways that matter: the separator is an
 * em dash with spaces, and "кольцевой маршрут" is the established term for a
 * loop (a literal "петля" reads as a knot, not a walk).
 */
export function routeTitleRu(title) {
  const LOOP = ' loop from ';
  const at = title.indexOf(LOOP);

  if (at === -1) {
    return TITLE_FRAGMENT_RU.get(title) ?? title;
  }

  const head = title.slice(0, at);
  const start = quoted(placeNameRu(title.slice(at + LOOP.length)));

  if (head === 'Hiking') {
    return `Кольцевой маршрут от ${start}`;
  }

  // Try the whole head as one name BEFORE splitting: some highlights carry an
  // en dash inside their own name ("Rosa Peak – Polyana 2200"), and splitting
  // first turns one known name into two unknown fragments.
  const whole = POI_RU.get(head);
  if (whole) {
    return `${whole}, кольцо от ${start}`;
  }

  // The highlight list uses an en dash in the source; keep the parts, swap the
  // separator for the Russian em dash.
  const parts = head.split(/\s+–\s+/).map((p) => poiNameRu(p));
  return `${parts.join(' — ')}, кольцо от ${start}`;
}

/** Komoot highlight category -> BigSochi poi.category (a CHECK-constrained enum). */
const CATEGORY_MAP = new Map(Object.entries({
  waterfall: 'waterfall',
  viewpoint: 'viewpoint',
  summit: 'viewpoint',
  trail: 'trail',
  beach: 'beach',
  forest: 'park',
  cave: 'cave',
  // The catalogue already files heritage and monuments under `museum`
  // (Ачипсинская крепость, memorials), so follow the established convention
  // rather than dumping them into `other`.
  historical_site: 'museum',
  man_made_monument: 'museum',
  settlement: 'resort',
}));

export function poiCategoryFromKomoot(komootCategory, name) {
  if (typeof name === 'string' && /museum|музей/i.test(name)) return 'museum';
  return CATEGORY_MAP.get(komootCategory) ?? 'other';
}

/** Russian label for a difficulty grade, for UI copy. */
export const DIFFICULTY_RU = new Map(Object.entries({
  EASY: 'лёгкий',
  MODERATE: 'средний',
  DIFFICULT: 'сложный',
  easy: 'лёгкий',
  moderate: 'средний',
  difficult: 'сложный',
}));

/** Russian labels for komoot surface and way-type codes. */
export const SURFACE_RU = new Map(Object.entries({
  asphalt: 'асфальт',
  paved: 'мощёное покрытие',
  unpaved: 'грунт',
  gravel: 'гравий',
  concrete: 'бетон',
  ground: 'земля',
  unknown: 'не определено',
}));

export const WAYTYPE_RU = new Map(Object.entries({
  hiking_path: 'горная тропа',
  way: 'тропа',
  footway: 'пешеходная дорожка',
  street: 'улица',
  minor_road: 'просёлочная дорога',
  track: 'грунтовая дорога',
  unknown: 'не определено',
}));
