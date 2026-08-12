'use client';

import { useEffect, useRef } from 'react';
import { useMotionValue, useSpring, useMotionValueEvent, useReducedMotion } from 'motion/react';

export type AnimatedNumberProps = {
  readonly value: number;
  readonly format?: (n: number) => string;
  readonly className?: string;
};

// Ticks a number toward its target. The spring writes straight to the DOM node
// instead of React state: a per-frame setState here would re-render the whole
// metrics panel 60 times a second.
export function AnimatedNumber({
  value,
  format = (n) => String(Math.round(n)),
  className,
}: AnimatedNumberProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const target = useMotionValue(value);
  const spring = useSpring(target, { stiffness: 120, damping: 22, mass: 0.6 });
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      // Jump straight to the value; a counting animation is exactly the kind of
      // motion reduced-motion users asked not to see.
      if (ref.current) {
        ref.current.textContent = format(value);
      }
      return;
    }
    target.set(value);
  }, [value, reduced, target, format]);

  useMotionValueEvent(spring, 'change', (v) => {
    if (ref.current && !reduced) {
      ref.current.textContent = format(v);
    }
  });

  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  );
}
