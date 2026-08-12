'use client';

import { motion, useReducedMotion } from 'motion/react';
import type { GemSuggestion } from '@bigsochi/domain';
import { elevationColor } from './elevation';
import { CATEGORY_LABEL } from './poiVisual';
import { listContainer, listItem, MOTION } from './motionTokens';

export type HighlightSuggestionsProps = {
  readonly suggestions: readonly GemSuggestion[];
  readonly onAdd: (suggestion: GemSuggestion) => void;
  readonly isLoading?: boolean;
};

// A gem can sit directly on the route: the engine snaps it to a road node the
// route already crosses, so the road detour really is zero. Rounding that up to
// "+1 min" would be a lie, and it would also bury the most attractive case the
// whole mechanic exists for - a hidden place the traveller would otherwise pass
// straight by. Label it instead of pricing it.
const FREE_DETOUR_S = 60;

function formatDetour(detourS: number): string {
  return detourS < FREE_DETOUR_S ? 'по пути' : `+${Math.round(detourS / 60)} мин`;
}

// Three skeleton rows match the typical batch size so the container height
// barely shifts when real suggestions arrive.
const SKELETON_ROWS = 3;

function SkeletonRow() {
  return (
    <li className="gem-row gem-row--skeleton" aria-hidden="true">
      <span className="gem-skeleton gem-skeleton--name" />
      <span className="gem-skeleton gem-skeleton--meta" />
    </li>
  );
}

type SuggestionRowProps = {
  readonly suggestion: GemSuggestion;
  readonly onAdd: (suggestion: GemSuggestion) => void;
  readonly reducedMotion: boolean;
};

function RowContent({ suggestion }: { readonly suggestion: GemSuggestion }) {
  const { poi, detourS } = suggestion;
  return (
    <>
      <span className="gem-row__name">{poi.name}</span>
      <span className="gem-row__meta">
        <span className="gem-row__category">{CATEGORY_LABEL[poi.category]}</span>
        {poi.elevationM !== null && (
          <span
            className="gem-row__elev-dot"
            style={{ background: elevationColor(poi.elevationM) }}
            aria-hidden="true"
          />
        )}
        <span className="gem-row__detour">{formatDetour(detourS)}</span>
      </span>
    </>
  );
}

function SuggestionRow({ suggestion, onAdd, reducedMotion }: SuggestionRowProps) {
  const label = `Добавить ${suggestion.poi.name} - ${formatDetour(suggestion.detourS)}`;

  // Reduced-motion path renders a plain li: no transform work is shipped to a
  // user who asked for none.
  if (reducedMotion) {
    return (
      <li className="gem-row">
        <button
          type="button"
          className="gem-row__btn"
          onClick={() => onAdd(suggestion)}
          aria-label={label}
        >
          <RowContent suggestion={suggestion} />
        </button>
      </li>
    );
  }

  return (
    <motion.li
      variants={listItem}
      className="gem-row"
      whileTap={{ scale: 0.98 }}
      transition={MOTION.spring.micro}
    >
      <button
        type="button"
        className="gem-row__btn"
        onClick={() => onAdd(suggestion)}
        aria-label={label}
      >
        <RowContent suggestion={suggestion} />
      </button>
    </motion.li>
  );
}

export function HighlightSuggestions({
  suggestions,
  onAdd,
  isLoading = false,
}: HighlightSuggestionsProps) {
  const reducedMotion = useReducedMotion() ?? false;

  // An empty suggestions array is noise on a map UI - render nothing.
  if (!isLoading && suggestions.length === 0) {
    return null;
  }

  return (
    <section
      className="gem-panel"
      aria-label="Скрытые места рядом с маршрутом"
      aria-busy={isLoading}
    >
      <h2 className="gem-heading">Рядом с маршрутом</h2>

      {isLoading ? (
        // Skeleton sits in the same layout slot so the panel height is stable.
        <ul className="gem-list" aria-label="Загрузка предложений">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <SkeletonRow key={i} />
          ))}
        </ul>
      ) : reducedMotion ? (
        <ul className="gem-list">
          {suggestions.map((s) => (
            <SuggestionRow key={s.poi.id} suggestion={s} onAdd={onAdd} reducedMotion={true} />
          ))}
        </ul>
      ) : (
        <motion.ul className="gem-list" variants={listContainer} initial="hidden" animate="visible">
          {suggestions.map((s) => (
            <SuggestionRow key={s.poi.id} suggestion={s} onAdd={onAdd} reducedMotion={false} />
          ))}
        </motion.ul>
      )}
    </section>
  );
}
