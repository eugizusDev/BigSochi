'use client';

import { useEffect, useRef } from 'react';
import { animate, useInView, useReducedMotion } from 'motion/react';

// Count-up for headline figures. Fires once, when the number scrolls into view.
//
// CRITICAL constraint: these figures are the page's SEO payload. The server
// renders the real catalogue counts, and they must be in the shipped HTML.
// So this component renders the FINAL value in JSX and animates by writing to
// `textContent` imperatively. Three things fall out of that, all of them
// wanted:
//
//   * the crawler and a JS-off reader see the true figure;
//   * there is no hydration mismatch, because server and client render the
//     same string (an earlier revision seeded state to 0 and mismatched
//     whenever useReducedMotion resolved differently on the client);
//   * React never re-renders during the count - a 60fps setState per counter,
//     times three counters, for 1.6 s, is a lot of reconciliation to buy an
//     effect the compositor could not help with anyway.
//
// Why an easing curve and not a linear ramp: a linear count reads as a loading
// spinner ("the number is still arriving"). easeOutExpo front-loads the motion
// so the value is legible almost immediately and then settles - it reads as
// emphasis rather than as latency.

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export type CountUpProps = {
  readonly value: number;
  readonly durationS?: number;
  /** Locale-formatted output. Defaults to ru-RU grouping. */
  readonly format?: (n: number) => string;
};

const defaultFormat = (n: number): string => Math.round(n).toLocaleString('ru-RU');

export function CountUp({ value, durationS = 1.6, format = defaultFormat }: CountUpProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, margin: '-15% 0px' });
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || !inView) {
      // Reduced motion or off-screen: the JSX-rendered final value stands.
      return;
    }
    const controls = animate(0, value, {
      duration: durationS,
      ease: EASE_OUT_EXPO,
      onUpdate: (v) => {
        el.textContent = format(v);
      },
      // Snap to the canonical formatting at the end so the DOM ends up byte
      // identical to what React rendered - otherwise the next React update
      // would silently "correct" a visibly different string.
      onComplete: () => {
        el.textContent = format(value);
      },
    });
    return () => controls.stop();
  }, [inView, value, durationS, reduced, format]);

  return (
    // tabular-nums stops the digits jittering horizontally as they change,
    // which is the difference between "animated" and "broken".
    <span ref={ref} style={{ fontVariantNumeric: 'tabular-nums' }}>
      {format(value)}
    </span>
  );
}
