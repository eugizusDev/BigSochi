import type { ComputedRoute, TravelMode } from '@bigsochi/domain';

// Difficulty rules live here, not inside a component, because they are now read
// by three callers: the card badge, the filter control, and the server render.
// Duplicating the thresholds is how a filter starts disagreeing with the badge
// it filters on.
//
//   easy   : ascent/km < 30 m  AND duration < 90 min
//   medium : below the hard cut, above the easy cut
//   hard   : ascent/km >= 80 m OR  duration >= 180 min
//
// Rationale: ascent density (metres climbed per kilometre travelled) is the
// primary fatigue driver on mountain terrain. Raw distance misleads on a flat
// coastal run; raw ascent misleads on a long gentle valley climb.

export type Difficulty = 'easy' | 'medium' | 'hard';

const HARD_ASCENT_PER_KM = 80;
const HARD_DURATION_MIN = 180;
const MEDIUM_ASCENT_PER_KM = 30;
const MEDIUM_DURATION_MIN = 90;

export function deriveDifficulty(route: Pick<ComputedRoute, 'distanceM' | 'ascentM' | 'durationS'>): Difficulty {
  const distKm = route.distanceM / 1000;
  const ascentPerKm = distKm > 0 ? route.ascentM / distKm : 0;
  const durationMin = route.durationS / 60;

  if (ascentPerKm >= HARD_ASCENT_PER_KM || durationMin >= HARD_DURATION_MIN) {
    return 'hard';
  }
  if (ascentPerKm >= MEDIUM_ASCENT_PER_KM || durationMin >= MEDIUM_DURATION_MIN) {
    return 'medium';
  }
  return 'easy';
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Легко',
  medium: 'Умеренно',
  hard: 'Сложно',
};

export const DIFFICULTY_ORDER: readonly Difficulty[] = ['easy', 'medium', 'hard'];

export const MODE_LABEL: Record<TravelMode, string> = {
  foot: 'Пешком',
  bike: 'Вело',
  car: 'Авто',
};

export const MODE_ORDER: readonly TravelMode[] = ['foot', 'bike', 'car'];

// Line colours for the map overview. Assigned by index rather than stored in the
// route data: colour is a rendering concern, and hardcoding it per route would
// let two adjacent routes drift into the same hue as the list grows.
//
// Six hues, chosen to stay distinguishable against the schematic basemap's green
// landuse and blue water - which rules out mid-greens and mid-blues.
const OVERVIEW_PALETTE: readonly string[] = [
  '#1f6feb', // azure
  '#d1462f', // terracotta
  '#7b4bd8', // violet
  '#0f8a6a', // deep teal
  '#c2710c', // amber
  '#b0338a', // magenta
];

export function overviewColor(index: number): string {
  // Non-null: index is taken modulo the palette length, and the palette is a
  // non-empty literal.
  return OVERVIEW_PALETTE[index % OVERVIEW_PALETTE.length] as string;
}

// --- Display formatting -----------------------------------------------------

export function formatDistanceKm(m: number): string {
  return (m / 1000).toFixed(1).replace('.', ',');
}

export function formatDuration(s: number): string {
  const minutes = Math.round(s / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) {
    return `${m} мин`;
  }
  if (m === 0) {
    return `${h} ч`;
  }
  return `${h} ч ${m} мин`;
}
