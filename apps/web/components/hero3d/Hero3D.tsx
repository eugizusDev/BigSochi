'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react';
import type { HeroPoi } from '../../lib/heroPois';
import { canRender3d } from './capability';

// The scene is ~600 KB of three.js. It must never be in the main bundle, and it
// must never execute on the server: `three/webgpu` touches navigator.gpu and
// HTMLCanvasElement at module-evaluation time, which is a ReferenceError in Node.
const Hero3DScene = dynamic(() => import('./Hero3DScene'), {
  ssr: false,
  loading: () => null,
});

export type Hero3DProps = {
  readonly pois: readonly HeroPoi[];
};

/**
 * Progressive-enhancement wrapper for the 3D hero.
 *
 * The CSS atmosphere in HeroAtmosphere stays mounted underneath and is never
 * removed - this layer simply fades in ON TOP once the terrain has actually
 * loaded. So the failure mode for every branch (no WebGPU, no WebGL2, saveData,
 * dead DEM tiles, chunk fails to load, JS disabled entirely) is identical and
 * already designed: the reader sees the gradient atmosphere that shipped before
 * any of this existed.
 */
export function Hero3D({ pois }: Hero3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef(0);
  const reduced = useReducedMotion();

  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);

  // Capability check on mount only. Deliberately not reactive: a device does not
  // gain a GPU mid-session, and re-evaluating would risk tearing down a live
  // canvas.
  useEffect(() => {
    setEnabled(canRender3d());
  }, []);

  // Do not mount the canvas (or fetch the chunk) until the hero is actually on
  // screen. On a deep link to /blog the landing hero may never be seen at all.
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !enabled) {
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [enabled]);

  // Same scroll range as HeroAtmosphere, so the 3D camera and the CSS parallax
  // layers are driven by one progress value and stay in phase.
  const { scrollYProgress } = useScroll({
    target: hostRef,
    offset: ['start start', 'end start'],
  });

  // Written to a ref, not to state: the camera reads this inside useFrame, and a
  // setState per scroll event would re-render the whole hero 60 times a second
  // to deliver a number React never renders.
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    scrollRef.current = v;
  });

  const onReady = useCallback(() => setReady(true), []);

  return (
    <div ref={hostRef} className="lp-hero3d" aria-hidden="true">
      {enabled && visible && (
        <motion.div
          className="lp-hero3d__canvas"
          initial={{ opacity: 0 }}
          // Cross-fade only once the terrain is on screen, so the reader never
          // sees an empty canvas replace the atmosphere.
          animate={{ opacity: ready ? 1 : 0 }}
          transition={{ duration: reduced ? 0.2 : 1.1, ease: [0.16, 1, 0.3, 1] }}
        >
          <Hero3DScene
            pois={pois}
            scrollRef={scrollRef}
            reducedMotion={Boolean(reduced)}
            onReady={onReady}
          />
        </motion.div>
      )}
    </div>
  );
}
