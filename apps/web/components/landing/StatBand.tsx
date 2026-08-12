import type { CategoryCount } from '@bigsochi/db';
import { Reveal } from '../motion/Reveal';
import { CountUp } from '../motion/CountUp';

// Tabular numerals, high contrast. Intentionally narrow: a band, not a section.
// Pulls real catalogue figures from the DB via the parent Server Component.
//
// The catalogue TOTAL deliberately lives in the hero and only there. Printing
// the same number twice within one scroll makes the page read as padding, and
// the two copies can only ever agree - never add information.

type Props = {
  readonly categoryCounts: readonly CategoryCount[];
};

type StatDef = {
  readonly label: string;
  readonly category: string | null;
  readonly suffix?: string;
};

const STATS: readonly StatDef[] = [
  { label: 'Водопадов', category: 'waterfall' },
  { label: 'Пещер', category: 'cave' },
  { label: 'Смотровых', category: 'viewpoint' },
  { label: 'Музеев', category: 'museum' },
  { label: 'Ресторанов', category: 'restaurant' },
];

export function StatBand({ categoryCounts }: Props) {
  return (
    <section className="lp-statband" aria-label="Каталог по категориям">
      <dl className="lp-statband__grid">
        {STATS.map(({ label, category }, i) => {
          const count = categoryCounts.find((c) => c.category === category)?.count ?? 0;
          return (
            // Staggered left-to-right so the band reads as a single sweep. The
            // figures count up rather than fade: on a dark band the movement is
            // the only thing that draws the eye down from the hero.
            <Reveal as="div" className="lp-statband__item" key={category} index={i} y={14}>
              <dt>{label}</dt>
              <dd>
                <CountUp value={count} />
              </dd>
            </Reveal>
          );
        })}
      </dl>
    </section>
  );
}
