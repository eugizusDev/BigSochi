'use client';

import Link from 'next/link';
import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';

// Magnetic CTA: the button leans toward the cursor as it approaches, then
// springs back on exit. The effect that makes a hero CTA feel like a physical
// object rather than a rectangle with a hover colour.
//
// Three things keep it from being a gimmick:
//
//  - The pull is CAPPED (`strength`, default 0.28 of half-width). An
//    unbounded magnet detaches the label from its own hit area, and the user
//    clicks nothing.
//  - The label counter-moves at a fraction of the container's travel, so the
//    text appears to lag inside the glass. That parallax is what registers as
//    depth; without it the whole thing just slides.
//  - Pointer-move tracking is skipped entirely for coarse pointers and for
//    reduced motion, so touch users get a plain, instantly-responsive link.
//
// The transform is written to motion values, so cursor movement never causes a
// React render - it goes straight to the compositor.

const SPRING = { stiffness: 220, damping: 18, mass: 0.6 } as const;

export type MagneticLinkProps = {
  readonly href: string;
  readonly children: ReactNode;
  readonly className?: string;
  /** Fraction of half-width the button may travel. Keep well under 0.5. */
  readonly strength?: number;
};

export function MagneticLink({
  href,
  children,
  className,
  strength = 0.28,
}: MagneticLinkProps) {
  const ref = useRef<HTMLAnchorElement | null>(null);
  const reduced = useReducedMotion();

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, SPRING);
  const y = useSpring(rawY, SPRING);
  // Counter-parallax for the label: it trails the container by 35% of the
  // container's own travel. Derived from `x`/`y` rather than tracked
  // separately, so the two can never drift out of phase.
  const labelX = useTransform(x, (v) => v * -0.35);
  const labelY = useTransform(y, (v) => v * -0.35);

  function onPointerMove(e: ReactPointerEvent<HTMLAnchorElement>): void {
    // Coarse pointers have no hover state - a "magnet" there would only fire
    // on the tap itself, which reads as the button flinching away from the
    // finger. Skip it.
    if (reduced || e.pointerType !== 'mouse') {
      return;
    }
    const el = ref.current;
    if (!el) {
      return;
    }
    const r = el.getBoundingClientRect();
    rawX.set((e.clientX - (r.left + r.width / 2)) * strength);
    rawY.set((e.clientY - (r.top + r.height / 2)) * strength);
  }

  function reset(): void {
    rawX.set(0);
    rawY.set(0);
  }

  return (
    // display lives in CSS (.magnetic), not in the inline style object: an
    // inline style outranks any class rule, so putting it here would make the
    // mobile layer's `display: flex` override silently dead.
    <motion.span
      className="magnetic"
      style={{ x, y }}
      whileHover={reduced ? undefined : { scale: 1.03 }}
      whileTap={reduced ? undefined : { scale: 0.97 }}
      transition={SPRING}
    >
      <Link
        ref={ref}
        href={href}
        className={className}
        onPointerMove={onPointerMove}
        onPointerLeave={reset}
        onBlur={reset}
      >
        {/* Counter-parallax: the label trails the container by ~35% of its
            travel, which is what the eye reads as the glass having depth. */}
        <motion.span className="magnetic__label" style={{ x: labelX, y: labelY }}>
          {children}
        </motion.span>
      </Link>
    </motion.span>
  );
}
