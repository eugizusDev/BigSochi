import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { CategoryCount } from '@bigsochi/db';
import { CATEGORY_LABEL, poiTone, CATEGORY_ICON_PATH } from '@bigsochi/ui';
import { pluralRu, PLACES, type PluralForms } from '../../lib/plural';
import { Reveal } from '../motion/Reveal';

// Categories with fewer than MIN_COUNT POIs don't warrant a browsable page yet.
const MIN_COUNT = 5;

// Tone colours must match globals.css semantic mapping.
const TONE_COLOR: Record<string, string> = {
  water: 'var(--color-azure)',
  nature: 'var(--color-emerald)',
  built: 'var(--color-slate-raised)',
};

type Props = {
  readonly categoryCounts: readonly CategoryCount[];
};

const CATEGORIES: PluralForms = {
  one: 'категория',
  few: 'категории',
  many: 'категорий',
};

export function CategoryGrid({ categoryCounts }: Props) {
  const visible = categoryCounts.filter((c) => c.count >= MIN_COUNT);

  if (visible.length === 0) {
    return null;
  }

  // Sum the VISIBLE categories only. Summing all of them while printing
  // visible.length next to it stated a place count the grid does not link to.
  const shown = visible.reduce((sum, c) => sum + c.count, 0);

  return (
    <section className="lp-catgrid" aria-labelledby="lp-catgrid-title">
      <Reveal as="div">
        <header className="lp-catgrid__head">
          <h2 id="lp-catgrid-title" className="lp-catgrid__title">
            Исследуй по категориям
          </h2>
          <p className="lp-catgrid__sub">
            {visible.length} {pluralRu(visible.length, CATEGORIES)}, {shown.toLocaleString('ru-RU')}{' '}
            {pluralRu(shown, PLACES)} с координатами и описаниями
          </p>
        </header>
      </Reveal>

      <ul className="lp-catgrid__list" role="list">
        {visible.map(({ category, count }, i) => {
          const tone = poiTone(category);
          const color = TONE_COLOR[tone];
          const icon = CATEGORY_ICON_PATH[category] ?? CATEGORY_ICON_PATH.other;
          const label = CATEGORY_LABEL[category] ?? category;

          return (
            // The <li> stays: a <ul> may only contain <li>, so the Reveal
            // wrapper goes INSIDE it rather than replacing it.
            // Stagger capped at 8 steps (~560ms). Uncapped, an 11-category
            // grid would leave the last tile arriving three quarters of a
            // second after the first - long enough to read as lag, not rhythm.
            <li key={category}>
              <Reveal as="div" className="lp-catgrid__cell" index={Math.min(i, 8)} y={16}>
                <Link
                  href={`/places/${category}`}
                  className="lp-cattile"
                  style={{ '--cat-tone': color } as CSSProperties}
                >
                  <span className="lp-cattile__icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="28"
                      height="28"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d={icon} />
                    </svg>
                  </span>
                  <span className="lp-cattile__label">{label}</span>
                  <span className="lp-cattile__count">{count.toLocaleString('ru-RU')}</span>
                </Link>
              </Reveal>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
