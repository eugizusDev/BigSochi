import type { PoiCategory } from '@bigsochi/domain';

// Semantic tones from docs/design/01: azure = water, emerald = nature,
// slate = built. Terracotta is deliberately absent - it is reserved for
// warnings (difficult sections, closures), never for decoration.
export type PoiTone = 'water' | 'nature' | 'built';

const TONE_BY_CATEGORY: Record<PoiCategory, PoiTone> = {
  waterfall: 'water',
  beach: 'water',
  viewpoint: 'nature',
  trail: 'nature',
  park: 'nature',
  cave: 'nature',
  museum: 'built',
  restaurant: 'built',
  glamping: 'built',
  resort: 'built',
  other: 'built',
};

export const poiTone = (category: PoiCategory): PoiTone => TONE_BY_CATEGORY[category] ?? 'built';

export const CATEGORY_LABEL: Record<PoiCategory, string> = {
  waterfall: 'Водопад',
  viewpoint: 'Смотровая',
  trail: 'Тропа',
  beach: 'Пляж',
  park: 'Парк',
  museum: 'Музей',
  restaurant: 'Гастро',
  cave: 'Пещера',
  glamping: 'Глэмпинг',
  resort: 'Курорт',
  other: 'Место',
};
