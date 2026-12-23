// Regional imagery illustrates a topic, never an unverified individual place.
type Licence = 'by/3.0' | 'by-sa/3.0' | 'by-sa/4.0' | 'zero/1.0' | 'by/2.0';

function frame(caption: string, author: string, source: number, licence: Licence = 'by-sa/4.0') {
  return { caption, author, source, licence };
}

export const photos = {
  port: frame('Морской вокзал Сочи', 'Trace', 195626190),
  coast: frame('Центральный район Сочи', 'SKas', 195626192),
  olympic: frame('Олимпийский парк', 'Stolbovsky', 195626189, 'by/3.0'),
  adler: frame('Адлер', 'SKas', 195626191),
  beach: frame('Пляж «Маяк» и морской порт', 'Евгений Лодянов', 72677187),
  snow: frame('Горы Красной Поляны', 'SKas', 44594373),
  city: frame('Центр Сочи с воздуха', 'Евгений Лодянов', 72677188),
  horizon: frame('Адлер с горы Ахун', 'SKas', 44291996),
  lazarevsk: frame('Лазаревский район', 'Andrey.F.B.', 16681920, 'by-sa/3.0'),
  mountains: frame('Вид с Ахуна на Красную Поляну', 'SKas', 44295175),
  arches: frame('Санаторий имени Орджоникидзе', 'Free2free', 25108145, 'by-sa/3.0'),
  tea: frame('Чайные плантации Ахинтама', 'Akhintam', 45232393),
  theatre: frame('Зимний театр', 'Kemal KOZBAEV', 36251379, 'by-sa/3.0'),
  waterfall: frame('Верхний Агурский водопад', 'Alexander V. Solomin', 25030264, 'zero/1.0'),
  bamboo: frame('Бамбуковая роща Дендрария', 'Александр Байдуков', 106595032),
  blossom: frame('Цветение в Дендрарии', 'Mrs.Snipping', 116607704),
  garden: frame('Аллея Дендрария', 'Mrs.Snipping', 116607707),
  path: frame('Тропа в тисо-самшитовой роще', 'Кирюхин Олег', 60732639),
  grove: frame('Тисо-самшитовая роща', 'Bansoft', 35874178, 'by-sa/3.0'),
  tower: frame('Башня на горе Ахун', 'Andrey Dumchev', 27381342, 'by-sa/3.0'),
  window: frame('Вид с башни на Ахуне', 'Andrey Dumchev', 27381345, 'by-sa/3.0'),
  river: frame('Река Мзымта', 'Haldey', 11086039, 'by-sa/3.0'),
  resort: frame('Горный курорт', 'Sergei Kazantsev', 32976740, 'by-sa/3.0'),
  ski: frame('Горнолыжные склоны Розы Хутор', 'Sergei Kazantsev', 32069538, 'by-sa/3.0'),
  peaks: frame('Кавказские горы', 'Oleg Afonin', 96063019, 'by/2.0'),
};

export type Photo = keyof typeof photos;

export function photoUrl(photo: Photo, small = false) {
  if (photo === 'peaks') return '/hero/flight-v1/peaks.webp';
  return `/brand/v1/photo/${photo}${small ? '-sm' : ''}.webp`;
}

const covers = new Map<string, Photo>([
  ['sochi-s-vysoty-berkuta', 'peaks'], ['dozhd-v-sochi-dva-muzeya', 'theatre'],
  ['dva-sada-sochi', 'garden'], ['matsesta-ot-reki-k-chayu', 'port'],
  ['dagomys-progulka-u-vody', 'horizon'], ['akhun-i-agura-s-vozduha', 'tower'],
  ['mzymta-iz-doliny-k-vershinam', 'river'], ['adler-i-sirius-ptitsy', 'adler'],
  ['lazarevskoe-volkonskiy-dolmen', 'lazarevsk'], ['hosta-roshcha-i-peshchera', 'path'],
  ['olimpiyskiy-park-sochi', 'olympic'], ['sochi-zimoy-gornolyzhnye-kurorty', 'ski'],
  ['krasnaya-polyana-putevoditel', 'resort'], ['pohody-i-trekking-v-sochi', 'mountains'],
  ['vodopady-sochi', 'waterfall'], ['plyazhi-sochi', 'beach'], ['chto-posmotret-v-sochi', 'arches'],
  ['gde-poest-v-sochi', 'tea'], ['marshrut-po-sochi-na-3-dnya', 'city'],
  ['sochi-s-detmi', 'blossom'], ['abhaziya-iz-sochi-na-den', 'snow'],
  ['odnodnevnyy-marshrut-po-sochi-na-mashine', 'coast'], ['otdyh-v-sochi-byudzhetno', 'bamboo'],
]);

export function coverFor(slug: string): Photo {
  return covers.get(slug) ?? 'coast';
}

const categories = new Map<string, Photo>([
  ['restaurant', 'tea'], ['museum', 'theatre'], ['viewpoint', 'window'], ['waterfall', 'waterfall'],
  ['other', 'port'], ['cave', 'grove'], ['glamping', 'mountains'], ['park', 'garden'],
  ['beach', 'beach'], ['resort', 'resort'], ['trail', 'path'],
]);

export function categoryPhoto(slug: string): Photo {
  return categories.get(slug) ?? 'coast';
}
