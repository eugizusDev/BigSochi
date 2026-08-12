import type { PoiCategory } from '@bigsochi/domain';

// Registry of toggleable map content groups presented in the "Map content" panel.
// Each entry maps a user-visible toggle to one or more POI categories so that
// the UI only exposes meaningful buckets (e.g. "Peaks & viewpoints") rather than
// raw schema values. The orchestrator renders the toggle panel; this module owns
// the data contract between panel and map.

export type MapContentEntry = {
  /** Stable machine id - safe to persist in URL state. */
  readonly id: string;
  /** Russian label shown in the toggle panel. */
  readonly label: string;
  /** The domain categories covered by this toggle. */
  readonly categories: readonly PoiCategory[];
};

// Order matters: it reflects the visual priority in the toggle panel (natural
// highlights first, built infrastructure last).
export const MAP_CONTENT_REGISTRY: readonly MapContentEntry[] = [
  {
    id: 'peaks-viewpoints',
    label: 'Вершины и смотровые',
    categories: ['viewpoint'],
  },
  {
    id: 'waterfalls',
    label: 'Водопады',
    categories: ['waterfall'],
  },
  {
    id: 'beaches',
    label: 'Пляжи',
    categories: ['beach'],
  },
  {
    id: 'trails',
    label: 'Тропы',
    categories: ['trail'],
  },
  {
    id: 'parks',
    label: 'Парки и заповедники',
    categories: ['park'],
  },
  {
    id: 'caves',
    label: 'Пещеры',
    categories: ['cave'],
  },
  {
    id: 'culture',
    label: 'Культура и история',
    categories: ['museum'],
  },
  {
    id: 'stays',
    label: 'Глэмпинг и курорты',
    categories: ['glamping', 'resort'],
  },
  {
    id: 'food',
    label: 'Гастрономия',
    categories: ['restaurant'],
  },
  {
    id: 'other',
    label: 'Прочее',
    categories: ['other'],
  },
];

/** Flat set of ALL domain categories covered by the registry. */
export const ALL_REGISTRY_CATEGORIES: ReadonlySet<PoiCategory> = new Set(
  MAP_CONTENT_REGISTRY.flatMap((e) => e.categories),
);
