import type { Section } from '../content/articles';

// Plain-text and word-count extraction from an article's structured sections.
// Used for the Article JSON-LD `wordCount` (a real rich-result field) and for
// any future reading-time recompute. Pure and section-kind-exhaustive: a new
// Section kind is a compile error here, so the count can never silently omit a
// new block type.

function sectionText(section: Section): string {
  switch (section.kind) {
    case 'paragraph':
    case 'heading':
    case 'note':
      return section.text;
    case 'list':
      return [section.title, ...section.items].join(' ');
    case 'itinerary':
      return [
        section.title,
        ...section.stops.flatMap((s) => [s.title, s.text]),
      ].join(' ');
    default: {
      // Exhaustiveness guard: `never` here means every kind is handled.
      const _exhaustive: never = section;
      return _exhaustive;
    }
  }
}

// Unicode-aware word split: \p{L}\p{N} keeps Cyrillic words whole (a naive
// \w+ would treat each Cyrillic run correctly in modern JS, but being explicit
// documents the intent and covers hyphenated/apostrophe forms).
export function articleWordCount(sections: readonly Section[]): number {
  const text = sections.map(sectionText).join(' ');
  const matches = text.match(/[\p{L}\p{N}]+/gu);
  return matches ? matches.length : 0;
}
