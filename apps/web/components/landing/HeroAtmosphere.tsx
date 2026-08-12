'use client';

import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';

// Scroll-linked atmosphere behind the hero: two layers that move at different
// rates as the page scrolls, plus a slow ambient drift.
//
// The depth cue is the RATE DIFFERENCE, not the movement itself. The contour
// field (far) travels ~90px over the scroll range while the aurora wash (near)
// travels ~-160px and fades. Because they separate as you scroll, the eye reads
// a physical gap between them. A single layer moving on its own just looks like
// the page is sliding.
//
// Everything animates transform and opacity only, so this stays on the
// compositor. `offset: ['start start', 'end start']` maps the range from
// "hero top at viewport top" to "hero bottom at viewport top" - the window
// during which the hero is actually leaving.

export function HeroAtmosphere() {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start start', 'end start'],
  });

  const contourY = useTransform(scrollYProgress, [0, 1], [0, 90]);
  const auroraY = useTransform(scrollYProgress, [0, 1], [0, -160]);
  const auroraOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0.15]);
  const contourScale = useTransform(scrollYProgress, [0, 1], [1, 1.12]);

  if (reduced) {
    // Static composition. Still atmospheric, just not scroll-linked.
    return (
      <div ref={ref} className="lp-atmo" aria-hidden="true">
        <div className="lp-atmo__aurora" />
        <div className="lp-atmo__contour" />
      </div>
    );
  }

  return (
    <div ref={ref} className="lp-atmo" aria-hidden="true">
      <motion.div
        className="lp-atmo__aurora"
        style={{ y: auroraY, opacity: auroraOpacity }}
      />
      <motion.div
        className="lp-atmo__contour"
        style={{ y: contourY, scale: contourScale }}
      />
    </div>
  );
}
