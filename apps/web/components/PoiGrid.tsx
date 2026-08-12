'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import type { Poi } from '@bigsochi/domain';
import { PoiCard, listContainer } from '@bigsochi/ui';
import { pluralRu, PLACES } from '../lib/plural';

export type PoiGridProps = {
  readonly pois: Poi[];
  readonly onHover?: (poiId: string | null) => void;
  readonly onSelect?: (poiId: string) => void;
};

// Featured tiles are chosen by a REAL signal - the highest points in the
// catalogue - so the grid-breaking rhythm carries information instead of
// decorating randomly.
const FEATURED_COUNT = 2;

// This grid sits under the planner, where its job is "what could I add to this
// route", not "browse everything". Rendering all 200 loaded POIs produced a
// 7000px wall of cards below the map and buried the footer. Browsing the full
// catalogue is what /places is for.
const VISIBLE_LIMIT = 12;

// Same ordering the catalogue pages use: editorial tier first, then elevation.
// Anchors and gems are the places worth adding to a route; a restaurant that
// happens to sort first alphabetically is not.
const TIER_RANK: Record<string, number> = { anchor: 0, gem: 1, standard: 2 };

export function PoiGrid({ pois, onHover, onSelect }: PoiGridProps) {
  const shown = useMemo(
    () =>
      [...pois]
        .sort(
          (a, b) =>
            (TIER_RANK[a.tier] ?? 3) - (TIER_RANK[b.tier] ?? 3) ||
            (b.elevationM ?? -Infinity) - (a.elevationM ?? -Infinity) ||
            a.name.localeCompare(b.name, 'ru'),
        )
        .slice(0, VISIBLE_LIMIT),
    [pois],
  );

  const featuredIds = useMemo(() => {
    const ranked = [...shown]
      .filter((p) => p.elevationM !== null)
      .sort((a, b) => (b.elevationM ?? 0) - (a.elevationM ?? 0))
      .slice(0, FEATURED_COUNT)
      .map((p) => p.id);
    return new Set(ranked);
  }, [shown]);

  if (pois.length === 0) {
    return null;
  }

  return (
    <section className="catalog" aria-labelledby="catalog-heading">
      <header className="catalog__head">
        <h2 id="catalog-heading">Точки притяжения</h2>
        <p>Наведите на карточку - место подсветится на карте. Клик добавит её в маршрут.</p>
      </header>

      <motion.div
        className="catalog__grid"
        variants={listContainer}
        initial="hidden"
        whileInView="visible"
        // amount 0.05 keeps the reveal from depending on a large slice of the
        // grid being visible, which never happens on short viewports.
        viewport={{ once: true, amount: 0.05 }}
      >
        {shown.map((poi) => (
          <PoiCard
            key={poi.id}
            poi={poi}
            featured={featuredIds.has(poi.id)}
            onHover={onHover}
            onSelect={onSelect}
          />
        ))}
      </motion.div>

      {pois.length > shown.length && (
        // State the truncation. A grid that silently shows 12 of 200 reads as
        // "this is the whole catalogue" - which is the wrong impression to
        // leave on the page whose whole pitch is catalogue depth.
        <p className="catalog__more">
          Показаны {shown.length} из {pois.length.toLocaleString('ru-RU')}{' '}
          {pluralRu(pois.length, PLACES)} в этой области карты.{' '}
          <Link href="/places" className="catalog__more-link">
            Весь каталог по категориям
          </Link>
        </p>
      )}
    </section>
  );
}
