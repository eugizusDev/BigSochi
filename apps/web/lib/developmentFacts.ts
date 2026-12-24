// Building facts for the 27 developments, checked against public sources on
// FACTS_CHECKED_AT. Only what a source states is recorded: an unknown figure is
// left out and shown as unconfirmed, a disagreement is kept as a range or a note.
// Facade materials and styles are absent on purpose - no source backs them.

export const FACTS_CHECKED_AT = '2026-12-24';

export type FactRange = readonly [min: number, max: number];

export type FactSource = { readonly label: string; readonly url: string };

export type DevelopmentFacts = {
  readonly buildings?: FactRange;
  readonly floors?: FactRange;
  readonly siteAreaHa?: number;
  readonly architect?: string;
  // Where the sources disagree or stay silent; shown to the reader as is.
  readonly note?: string;
  readonly sources: readonly [FactSource, ...FactSource[]];
};

// Storeys are counted above ground: a declaration adds the underground ones.
const src = (label: string, url: string): FactSource => ({ label, url });

export const DEVELOPMENT_FACTS: Readonly<Record<string, DevelopmentFacts>> = {
  'zhk-kislorod': {
    buildings: [15, 15],
    floors: [19, 19],
    note: 'В декларации указано 20 этажей вместе с подземным. Часть каталогов пишет о 9 корпусах, это не совпадает с декларацией.',
    siteAreaHa: 6.72,
    sources: [src('GID.HOUSE', 'https://gid.house/novostrojka/kislorod-409')],
  },
  'zhk-letniy': {
    buildings: [7, 7],
    floors: [12, 12],
    siteAreaHa: 4.99,
    note: 'Проектные документы подтверждают этажность литеров 1 и 2, у остальных корпусов она взята с карты OpenStreetMap.',
    sources: [src('Яндекс Недвижимость', 'https://realty.yandex.ru/journal/post/obzor-zhk-letniy-v-sochi/')],
  },
  'zhk-gornyy-kvartal': {
    buildings: [6, 6],
    floors: [10, 16],
    siteAreaHa: 4.76,
    note: 'В декларации указано 11 и 17 этажей: она считает и подвальный.',
    sources: [
      src('MYBURG', 'https://sochi.myburg.ru/novostroyki/gornyy-kvartal/'),
      src('КРАСДОМ', 'https://krasdom.ru/novostroyki/sochi/10527-Gornyjj-kvartal-litera-4/'),
    ],
  },
  'gk-neskuchnyy-sad': {
    buildings: [2, 2],
    floors: [10, 10],
    siteAreaHa: 4.38,
    note: 'Комплекс теперь называется Greenmont. По разрешению это два корпуса, генплан с их контурами не опубликован.',
    sources: [
      src('СК «Неометрия»', 'https://spark.ru/startup/sk-neometriya/blog/85464/sk-neometriya-pristupila-k-stroitelstvu-gostinichnogo-kompleksa-premium-klassa'),
    ],
  },
  'zhk-lestoriya': {
    buildings: [6, 6],
    floors: [15, 17],
    note: 'У литеров 1 и 3 секции разной высоты. В декларации указано до 18 этажей: она считает и подземный.',
    sources: [src('Яндекс Недвижимость', 'https://realty.yandex.ru/sochi/kupit/novostrojka/lestoriya-3600294/planirovki/')],
  },
  'zhk-flora': {
    buildings: [7, 7],
    floors: [12, 12],
    siteAreaHa: 4.47,
    note: 'В декларации указано 13 этажей: она считает и подземный.',
    sources: [
      src('Яндекс Недвижимость', 'https://realty.yandex.ru/journal/post/podrobnyy-obzor-zhk-flora-v-sochi-so-vsemi-plyusami-i-minusami/'),
    ],
  },
  'zhk-svetskiy-les': {
    buildings: [7, 7],
    floors: [11, 20],
    siteAreaHa: 22,
    note: 'На модели 3 корпуса из 7: контуры остальных не опубликованы. Этажность в источниках расходится от 11–20 до 21, площадь — 22 или 23 га.',
    sources: [
      src('РБК Недвижимость', 'https://realty.rbc.ru/news/69f05dac9a79471f0b2b53fd'),
      src('РБК Недвижимость, июль', 'https://realty.rbc.ru/news/6a4f52c49a79477b79462f2c'),
    ],
  },
  'amaya-residence': {
    buildings: [4, 4],
    floors: [7, 8],
    siteAreaHa: 2.56,
    architect: 'фасады при участии UNK project, лобби — бюро Kononenko',
    note: 'По разрешению у корпуса 1 восемь надземных этажей, у корпусов 2–4 — семь.',
    sources: [
      src('Коммерсантъ', 'https://www.kommersant.ru/doc/6744709'),
      src('GID.HOUSE', 'https://gid.house/novostrojka/amaya-residence-549'),
    ],
  },
  'zhk-olivia': {
    buildings: [10, 10],
    floors: [7, 7],
    note: 'Площадь указана по сайту застройщика, в каталогах встречается до 6,7 га. Административное здание на модели не показано.',
    siteAreaHa: 1.8,
    sources: [src('GID.HOUSE', 'https://gid.house/novostrojka/olivia-oliviya-412')],
  },
  'marine-garden-sochi': {
    buildings: [20, 20],
    floors: [8, 11],
    siteAreaHa: 8,
    note: 'На модели 16 корпусов, которые есть на карте OpenStreetMap: 15 по 10 этажей и один трёхэтажный. Застройщик заявляет 20.',
    sources: [
      src('Яндекс Недвижимость', 'https://realty.yandex.ru/sochi/kupit/novostrojka/marine-garden-sochi-3289576/'),
      src('ИСК «Еврострой»', 'https://iskevrostroysochi.ru/marinne'),
    ],
  },
  'zhk-sochi-park': {
    buildings: [9, 9],
    floors: [19, 19],
    siteAreaHa: 4.36,
    note: 'В разрешениях указано 20 этажей вместе с подземным.',
    sources: [
      src('ИСК «Еврострой»', 'https://iskevrostroy.ru/projects/sochi-park'),
      src('КРАСДОМ', 'https://krasdom.ru/novostroyki/sochi/3792-Sochi-park-korpus-1/'),
    ],
  },
  'grand-cascade': {
    floors: [4, 5],
    architect: 'Роман Копничев',
    note: 'Этажность и архитектор указаны по странице застройщика. Каталоги пишут о 4–7 этажах и концепции MAD Architects. Модель построена по карте, там 3–4 этажа.',
    siteAreaHa: 1,
    sources: [
      src('Metrium', 'https://www.metrium.ru/novostroyki/novostroyki-sochi/gk-grand-kaskad/'),
      src('КРАСДОМ', 'https://krasdom.ru/sochi/novostroyki/4523-Grand-Cascade-Grand-Kaskad/'),
    ],
  },
  'polyana-pik': {
    buildings: [2, 2],
    floors: [9, 13],
    architect: '«АрхБюро 2.0»',
    note: 'Модель построена по карте OpenStreetMap, там секции 7–9 этажей. Каталоги указывают 7–10, 11 или 13 этажей.',
    sources: [
      src('KF.expert', 'https://kf.expert/kurortnaya/apartments/polyana-pik-ks110573'),
      src('Эксперт Плюс', 'https://ekspert-plus.ru/polyana-pik'),
    ],
  },
  'ak-moraviya': {
    buildings: [3, 3],
    floors: [4, 9],
    siteAreaHa: 2.32,
    note: 'Премия Urban Awards называет застройщиком ГК «Метрополис».',
    sources: [
      src('Urban Awards', 'https://www.urbanawards.ru/nominants/2714'),
      src('101Hotels', 'https://101hotels.com/main/cities/sochi/apart-otel_apartamentniy_kompleks_moraviya.html'),
    ],
  },
  'grand-royal-residences': {
    buildings: [5, 5],
    siteAreaHa: 4,
    note: 'На модели 4 этажа по карте OpenStreetMap, в публикациях этажность не указана. Часть каталогов пишет о 3 корпусах.',
    sources: [
      src('Metrium', 'https://www.metrium.ru/novostroyki/kurortnaya-nedvizhimost/grand-royal-residences/'),
      src('Базы отдыха России', 'https://mirturbaz.ru/russia/krasnodarskiy-kray/grand_royal_residences'),
    ],
  },
  'ak-luchezarnyy': {
    buildings: [11, 11],
    floors: [5, 6],
    siteAreaHa: 3.2,
    note: 'Виллы на модели показаны в 4 этажа: это оценка по изображению застройщика, документа нет.',
    sources: [
      src('Новостройки Сочи', 'https://sochi-new.com/luchezarniy'),
      src('Атлас Недвижимость', 'https://www.atlas-realty.ru/catalog/zhilye-kompleksy/ak-luchezarnyy/'),
    ],
  },
  'volna-residences': {
    buildings: [3, 4],
    floors: [4, 5],
    note: 'Площадь территории расходится: от 7,2 до 10 га вместе с отелем Volna Resort. Генплан не опубликован, точка на карте приблизительная.',
    sources: [
      src('ЦИАН', 'https://zhk-volna-residences-sochi-i.cian.ru/'),
      src('Сайт проекта', 'https://volnaresidences.ru/'),
    ],
  },
  'atrium-avenue': {
    buildings: [1, 1],
    floors: [6, 8],
    note: 'Каталоги указывают 6 этажей, карта OpenStreetMap — 8. Проектный документ не найден. На модели 8 этажей.',
    sources: [
      src('GID.HOUSE', 'https://gid.house/novostrojka/atrium-avenue-atrium-avenyu-415'),
      src('Этажи', 'https://sochi.etagi.com/zastr/jk/ak-atrium-avenue-atrium-avenyu-9085/'),
    ],
  },
  'mantera-residence': {
    buildings: [2, 2],
    floors: [6, 8],
    siteAreaHa: 6,
    architect: 'архитектурное бюро Megabudka',
    note: 'Указаны апартаментные корпуса. По разрешению на участке 6 га стоят также гостиница и конференц-центр, они есть на модели. Высота отдельных секций взята с карты OpenStreetMap, подиума — с фотографий.',
    sources: [
      src('РБК Стиль', 'https://style.rbc.ru/life/618d2c959a79471bd67497a8'),
      src('MYBURG', 'https://sochi.myburg.ru/novostroyki/mantera-seaview-residence/'),
    ],
  },
  'zk-lesochi': {
    buildings: [19, 19],
    floors: [3, 3],
    note: 'Генплан не опубликован, число домов взято из каталога.',
    sources: [src('Яндекс Недвижимость', 'https://realty.yandex.ru/krasnodarskiy_kray/kupit/novostrojka/lesochi-4008107/otzyvy/')],
  },
  'gk-livingston': {
    buildings: [3, 3],
    floors: [4, 11],
    siteAreaHa: 5.6,
    architect: 'студия HAAST',
    note: 'Число корпусов в источниках расходится: от 3 до 6. На модели четыре здания с карты OpenStreetMap, у главного 11 этажей по каталогам, на карте 10.',
    sources: [
      src('Metrium', 'https://www.metrium.ru/novostroyki/kurortnaya-nedvizhimost/livingston-grand-resort-spa/'),
      src('Яндекс Недвижимость', 'https://realty.yandex.ru/sochi/kupit/novostrojka/livingston-3687192/'),
    ],
  },
  'benefit-sea-breeze': {
    buildings: [1, 1],
    floors: [6, 6],
    note: 'Застройщик пишет о 6 этажах, на карте OpenStreetMap у этого дома указано 8. На модели 6. Дом на карте определён по форме, числу номеров и году.',
    sources: [src('Сайт проекта', 'https://benefit-sea.ru/')],
  },
  'benefit-sky-breeze': {
    buildings: [6, 6],
    note: 'Этажность в источниках не указана. Какие дома деревни входят в проект, не опубликовано.',
    sources: [src('Сайт проекта', 'https://benefit-sochi.ru/')],
  },
  'alean-resort-montvert': {
    floors: [5, 8],
    siteAreaHa: 15.7,
    note: 'Модель построена по изображению застройщика с воздуха: положение корпусов может отличаться на 15–30 м. Число корпусов в источниках расходится: 3 или 6.',
    sources: [
      src('РБК Недвижимость', 'https://realty.rbc.ru/news/6ad717729a794776ce98d880'),
      src('РИА Недвижимость', 'https://realty.ria.ru/20260604/developer-2096680520.html'),
    ],
  },
  'ak-fregat-south-rise': {
    buildings: [1, 1],
    floors: [15, 17],
    note: 'Модель показывает башню, которая на карте OpenStreetMap названа «Фрегат», там 15 этажей. Рядом стоят две похожие, документа с адресом корпуса мы не нашли. Площадь территории расходится: от 2,2 до 50 га.',
    sources: [
      src('Новостройки Сочи', 'https://sochi-new.com/fregat'),
      src('Пансионат «Фрегат»', 'https://fregat.adler-kurort-sochi.ru/'),
    ],
  },
  'ak-matisse': {
    buildings: [1, 1],
    floors: [7, 7],
    note: 'Каталоги называют застройщиком ООО «Галактика». На карте дом записан по адресу ул. Орджоникидзе, 13, на углу с Морским переулком.',
    sources: [src('Новостройки Сочи', 'https://sochi-new.com/matisse')],
  },
  'le-rond-sochi': {
    buildings: [1, 1],
    floors: [10, 10],
    siteAreaHa: 4.5,
    architect: 'интерьеры — Front Architecture и Sundukovy Sisters',
    note: 'На карте OpenStreetMap указано 8 этажей, в описаниях отеля 10. На модели 10.',
    sources: [
      src('Мультитур', 'https://www.multitour.ru/hotel/krasnodar/dagomis/le-rond-sochi-resort/'),
      src('Coral Travel', 'https://www.coral.ru/hotels/russia/le-rond-sochi-resort-spa-sochi/'),
    ],
  },
};

export function factsFor(slug: string): DevelopmentFacts | undefined {
  return DEVELOPMENT_FACTS[slug];
}

function formatRange([min, max]: FactRange): string {
  return min === max ? String(max) : `${min}–${max}`;
}

// "7 корп., 11–20 эт." - only the confirmed parts, null when neither is known.
export function formatBuildings(facts: DevelopmentFacts): string | null {
  const parts = [
    ...(facts.buildings ? [`${formatRange(facts.buildings)} корп.`] : []),
    ...(facts.floors ? [`${formatRange(facts.floors)} эт.`] : []),
  ];
  return parts.length > 0 ? parts.join(', ') : null;
}
