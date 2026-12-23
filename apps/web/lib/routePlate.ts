import type { ComputedRoute } from '@bigsochi/domain';
import type { Photo } from './photography';
import type { StarterRoute } from './starterRoutes';
import { circuitCaption, circuitEdition } from './routeEditorial';

// Curated regional illustrations. Captions describe the photograph, not
// necessarily the start of the walk (e.g. a nearby mountain panorama).
const plates = new Map<string, Photo>([
  ['agursky-waterfalls-loop', 'waterfall'], ['tiss-buxus-forest-walk', 'grove'],
  ['olympic-park-drive', 'olympic'], ['rosa-khutor-scenic-drive', 'resort'],
  ['krasnaya-polyana-ridge-hike', 'snow'], ['akhun-peak-loop', 'window'],
  ['arboretum-orlinye-skaly', 'garden'], ['matsesta-akhun-climb', 'tower'],
  ['khosta-belye-skaly-caves', 'path'], ['navalishino-vorontsovka-walk', 'grove'],
  ['riviera-arboretum-seafront', 'port'], ['coastal-bike-riviera-skypark', 'adler'],
  ['mzymta-valley-bike', 'river'], ['33-waterfalls-drive', 'lazarevsk'],
  ['zmeykovskie-falls-drive', 'mountains'],
]);

export function routePlate({ slug, title }: StarterRoute): Photo {
  const plate = plates.get(slug) ?? circuitEdition(slug)?.[1];
  if (plate) return plate;
  if (/агурские водопады/i.test(title)) return 'waterfall';
  if (/башня|Ахун/i.test(title)) return 'tower';
  if (/Прометея|Мацеста/i.test(title)) return 'window';
  if (/Сириус|Адлер|Сочифорния/i.test(title)) return 'adler';
  if (/Светлана|пляж/i.test(title)) return 'beach';
  if (/дендрарий/i.test(title)) return 'garden';
  if (/дача/i.test(title)) return 'arches';
  if (/Поляна|Альчурс|Ефремова/i.test(title)) return 'mountains';
  if (/столб|пик|2320/i.test(title)) return 'snow';
  if (/крепость|Мзымта/i.test(title)) return 'river';
  if (/Роза|Эсто-Садок|Санки|Горки/i.test(title)) return 'resort';
  if (/рощ|скалы|Хоста|каньон/i.test(title)) return 'grove';
  if (/водопад|тропа|нацпарк|дольмен/i.test(title)) return 'path';
  return 'city';
}

const notes = new Map([
  ['agursky-waterfalls-loop', 'От Дендрария вдоль моря, затем через Мацесту на Ахун. На середине пути, у башни, подъём сменяется спуском к Хосте.'],
  ['tiss-buxus-forest-walk', 'Над рекой Хостой тропа уходит под полог реликтового леса. На склонах между тисами видны известняковые уступы.'],
  ['rosa-khutor-scenic-drive', 'От Морского вокзала вдоль моря до Адлера. За поворотом в долину Мзымты дорога поднимается к Красной Поляне и Розе Хутор.'],
  ['krasnaya-polyana-ridge-hike', 'Пешком из Красной Поляны в сторону Эсто-Садка. За посёлком начинается подъём к Розе Хутор.'],
  ['matsesta-akhun-climb', 'Из долины Мацесты к смотровой башне на горе Ахун. Сверху видны изгиб побережья и заснеженные вершины Кавказа.'],
  ['khosta-belye-skaly-caves', 'По долине Хосты к Белым скалам. Между зарослями открываются известняковые гроты и узкие участки каньона.'],
  ['coastal-bike-riviera-skypark', 'Из центра Сочи через Мацесту и Хосту к Адлеру. Последний участок уходит от моря вверх по долине Мзымты.'],
  ['33-waterfalls-drive', 'Вдоль моря на северо-запад от Сочи, затем вверх по долине Шахе. Каскад водопадов находится на ручье Джегош.'],
]);

export function routeCaption(starter: StarterRoute): string {
  const note = notes.get(starter.slug);
  if (note) return note;
  return starter.slug.startsWith('komoot-') ? circuitCaption(starter) : starter.summary.replaceAll(' - ', ' — ');
}

// A millionth of a route is under 8 cm even on the longest drive. Avoid
// sending three redundant floating-point fields for each GraphHopper vertex.
export type Track = Omit<ComputedRoute, 'profile'> & {
  readonly heights: readonly [position: number, metres: number][];
};
export const SCALE = 1_000_000;

export function packTrack({ profile, ...track }: ComputedRoute): Track {
  return { ...track, heights: profile.map(p => [Math.round(p.progress * SCALE), p.elevationM]) };
}

export function elevationAt({ heights }: Track, position: number): number | undefined {
  const at = position * SCALE;
  let low = 0, high = heights.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (heights[mid]![0] < at) low = mid + 1;
    else high = mid;
  }
  const end = heights[low], start = heights[low - 1];
  if (!start || !end || start[0] === end[0]) return end?.[1];
  const ratio = Math.min(1, Math.max(0, (at - start[0]) / (end[0] - start[0])));
  return start[1] + ratio * (end[1] - start[1]);
}

export function profileShape({ heights }: Track) {
  const values = heights.map(p => p[1]);
  const bottom = Math.min(...values), top = Math.max(...values);
  const peak = heights.find(([, metres]) => metres === top);
  const span = Math.max(15, top - bottom);
  const y = (height: number) => 56 - (height - bottom) / span * 48;
  const line = heights.map(([at, h], i) =>
    `${i ? 'L' : 'M'}${(at / 1000).toFixed(1)} ${y(h).toFixed(1)}`).join('');
  return { line, y, area: `${line}L1000 60H0Z`, peak: peak && top > bottom
    ? { progress: peak[0] / SCALE, elevationM: top } : undefined };
}

type Dot = readonly [number, number];

// A GPS track has a thousand points for a drawing 120 units wide.
// Leave out the steps nobody can see.
function thinned(dots: readonly Dot[], step: number): readonly Dot[] {
  let last = dots[0];
  return dots.filter((dot, i) => {
    const kept = i === 0 || i === dots.length - 1
      || Math.hypot(dot[0] - last![0], dot[1] - last![1]) >= step;
    if (kept) last = dot;
    return kept;
  });
}

// A tiny north-up signature for the photograph. Preserve the aspect ratio
// in local metric coordinates, including when a track doubles back.
export function routeSignature({ geometry }: Track, step = 0.5) {
  const xs = geometry.coordinates.map(([lng]) => lng * .723);
  const ys = geometry.coordinates.map(([, lat]) => -lat);
  const w = Math.min(...xs), h = Math.min(...ys);
  const dx = Math.max(...xs) - w, dy = Math.max(...ys) - h;
  const k = Math.min(106 / (dx || 1e-8), 52 / (dy || 1e-8));
  const project = ([lng, lat]: readonly [number, number]) =>
    [60 + (lng * .723 - w - dx / 2) * k, 33 + (-lat - h - dy / 2) * k] as const;
  const dots = geometry.coordinates.map(project);
  const d = thinned(dots, step).map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  return { d, start: dots[0], end: dots.at(-1), project };
}
