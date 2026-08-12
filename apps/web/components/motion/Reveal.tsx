'use client';

import { useRef, type ReactNode } from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { MOTION } from '@bigsochi/ui';

// Scroll-triggered reveal. The house style for every section on the marketing
// surface, so the page reads as one composition instead of a pile of
// independently-tuned animations.
//
// Two deliberate choices:
//
//  - `once: true`. Content that re-animates every time it re-enters the
//    viewport is a novelty on first scroll and an irritation on the second.
//  - margin '-12% 0px'. Firing exactly at the viewport edge makes the reveal
//    look late, because the eye lands on content slightly before it is fully
//    on screen. Starting 12% early makes it feel like the content was always
//    there and you simply arrived.
//
// Reduced motion collapses to an instant, opacity-only appearance - no
// translation, no clip. The content is never withheld.

// Explicit allowlist rather than `motion[as]`. A dynamic proxy index is not a
// guaranteed API surface across motion versions, and when it misses it fails
// SILENTLY - `as="p"` renders a div, which puts invalid nesting inside a
// <header> and quietly changes the document semantics. Three tags cover every
// call site; adding a fourth should be a deliberate edit, not a runtime guess.
const TAGS = {
  div: motion.div,
  p: motion.p,
  span: motion.span,
} as const;

export type RevealTag = keyof typeof TAGS;

export type RevealProps = {
  readonly children: ReactNode;
  /** Stagger position within a group. Each step adds ~70ms. */
  readonly index?: number;
  /** Extra delay in seconds, applied on top of the index stagger. */
  readonly delay?: number;
  /** Distance travelled on entry, in px. Larger for bigger blocks. */
  readonly y?: number;
  readonly as?: RevealTag;
  readonly className?: string;
};

export function Reveal({
  children,
  index = 0,
  delay = 0,
  y = 22,
  as = 'div',
  className,
}: RevealProps) {
  // HTMLElement, not HTMLDivElement: the same ref lands on a <p> or <span>
  // depending on `as`, and narrowing it to div would be a lie the cast hides.
  const ref = useRef<HTMLElement | null>(null);
  const inView = useInView(ref, { once: true, margin: '-12% 0px' });
  const reduced = useReducedMotion();
  const Component = TAGS[as];

  const total = delay + index * 0.07;

  if (reduced) {
    return (
      <Component
        ref={ref as React.Ref<never>}
        className={className}
        initial={{ opacity: 0 }}
        animate={inView ? { opacity: 1 } : { opacity: 0 }}
        transition={{ duration: 0.2 }}
      >
        {children}
      </Component>
    );
  }

  return (
    <Component
      ref={ref as React.Ref<never>}
      className={className}
      initial={{ opacity: 0, y }}
      animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y }}
      transition={{
        duration: MOTION.duration.slow,
        ease: MOTION.ease.out,
        delay: total,
      }}
    >
      {children}
    </Component>
  );
}

// Editorial line reveal: the text slides up from behind a hard mask, as if it
// were printed on a card being pushed out of a slot. This is the single most
// recognisable "expensive site" typographic move, and it only works with a real
// overflow-hidden wrapper - a plain fade does not read the same way.
export function RevealLine({
  children,
  index = 0,
  delay = 0,
  className,
}: {
  readonly children: ReactNode;
  readonly index?: number;
  readonly delay?: number;
  readonly className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, margin: '-8% 0px' });
  const reduced = useReducedMotion();

  // ref stays attached in this branch too: an observer registered against a
  // node that never mounts is dead weight, and detaching it here would make
  // the two branches disagree about what `inView` means.
  if (reduced) {
    return (
      <span ref={ref} className={className}>
        {children}
      </span>
    );
  }

  return (
    // display: block + overflow hidden is the mask. The inner span is what
    // actually moves; animating the outer one would move the mask with it.
    <span ref={ref} className={className} style={{ display: 'block', overflow: 'hidden' }}>
      <motion.span
        style={{ display: 'block', willChange: 'transform' }}
        initial={{ y: '110%' }}
        animate={inView ? { y: '0%' } : { y: '110%' }}
        transition={{
          duration: 0.9,
          ease: MOTION.ease.out,
          delay: delay + index * 0.09,
        }}
      >
        {children}
      </motion.span>
    </span>
  );
}
