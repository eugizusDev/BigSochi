'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import type { HeroPoi } from '../../lib/heroPois';
import { canRender3d } from './capability';

// The scene is ~600 KB of three.js - same rule as the old hero: never in the
// main bundle, never executed on the server (three/webgpu touches
// navigator.gpu at module-evaluation time).
const TerrainScrollScene = dynamic(() => import('./TerrainScrollScene'), {
  ssr: false,
  loading: () => null,
});

// Where the crossfade between the two panels happens along the pinned scroll
// range. A short overlap (not an instant swap) reads as one continuous scene
// changing subject, not as two slides.
//
// Plain (mutable) arrays, not `as const` tuples: Motion's `useTransform`
// types its inputRange parameter as a mutable array, and a readonly tuple
// does not satisfy that even though nothing here ever mutates it.
const PANEL_ONE_FADE: number[] = [0, 0.38, 0.5];
const PANEL_TWO_FADE: number[] = [0.5, 0.62, 1];

export type TerrainScrollStageProps = {
  readonly pois: readonly HeroPoi[];
  /** Server-rendered copy for the "routes know the terrain" claim. */
  readonly panelOne: ReactNode;
  /** Server-rendered copy for the "hidden gems" claim. */
  readonly panelTwo: ReactNode;
};

/**
 * Scrollytelling host for the terrain + marker scene, pinned behind two
 * feature rows' worth of scroll instead of one hero's worth.
 *
 * Structure: a tall (non-sticky) wrapper is the scroll target; a `position:
 * sticky` stage inside it holds the 3D canvas AND both text panels, so all
 * three stay pinned together while the wrapper itself scrolls past underneath.
 * The panels crossfade on scroll progress; the camera flight (in
 * TerrainScrollScene) reads the same progress value independently.
 *
 * Same three-part degrade path as the old hero: a CSS gradient stage
 * background is always present, capability-gated 3D fades in on top of it
 * once ready, and if 3D never mounts (no WebGPU/WebGL2, Save-Data, low RAM)
 * the panels still render and crossfade over the gradient alone - the text IS
 * the content here, not decoration, so it can never be gated on the canvas.
 */
export function TerrainScrollStage({ pois, panelOne, panelTwo }: TerrainScrollStageProps) {
  const wrapperRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef(0);
  const reduced = useReducedMotion();

  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [activePanel, setActivePanel] = useState<0 | 1>(0);

  useEffect(() => {
    setEnabled(canRender3d());
  }, []);

  // Defer the chunk + DEM fetch until this section is actually near the
  // viewport - unlike the hero, this one starts below the fold.
  useEffect(() => {
    const el = wrapperRef.current;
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

  // Progress across the FULL wrapper: 0 when its top edge reaches the top of
  // the viewport (the moment the sticky stage begins holding), 1 when its
  // bottom edge does (the moment it releases). This is the standard mapping
  // for a sticky-pinned target - the single-viewport hero used a different
  // one (['start start', 'end start']) because it was never sticky itself.
  const { scrollYProgress } = useScroll({
    target: wrapperRef,
    offset: ['start start', 'end end'],
  });

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    scrollRef.current = v;
    setActivePanel((prev) => {
      const next = v < 0.5 ? 0 : 1;
      return next === prev ? prev : next;
    });
  });

  const panelOneOpacity = useTransform(scrollYProgress, PANEL_ONE_FADE, [1, 1, 0]);
  const panelTwoOpacity = useTransform(scrollYProgress, PANEL_TWO_FADE, [0, 1, 1]);

  const onReady = useCallback(() => setReady(true), []);

  return (
    <section className="lp-terrain-scroll" ref={wrapperRef}>
      <div className="lp-terrain-scroll__stage">
        {enabled && visible && (
          <motion.div
            className="lp-terrain-scroll__canvas"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: ready ? 1 : 0 }}
            transition={{ duration: reduced ? 0.2 : 1.1, ease: [0.16, 1, 0.3, 1] }}
          >
            <TerrainScrollScene
              pois={pois}
              scrollRef={scrollRef}
              reducedMotion={Boolean(reduced)}
              onReady={onReady}
            />
          </motion.div>
        )}

        {/* Under reduced motion the CSS drops the sticky pin entirely (see
            pages.css) and stacks both panels in normal flow - a 200vh pinned
            scroll is itself a motion-heavy pattern independent of any single
            animation inside it, so the fix lives at the layout level, not
            just in the opacity transform. Branching the element itself
            (rather than feeding a plain number into a MotionValue-typed style
            prop) keeps both cases simple: a reduced-motion reader gets an
            ordinary div with no scroll-linked style at all. */}
        {reduced ? (
          <>
            <div className="lp-terrain-scroll__panel">{panelOne}</div>
            <div className="lp-terrain-scroll__panel">{panelTwo}</div>
          </>
        ) : (
          <>
            <motion.div
              className="lp-terrain-scroll__panel"
              style={{ opacity: panelOneOpacity }}
              aria-hidden={activePanel !== 0}
            >
              {panelOne}
            </motion.div>
            <motion.div
              className="lp-terrain-scroll__panel"
              style={{ opacity: panelTwoOpacity }}
              aria-hidden={activePanel !== 1}
            >
              {panelTwo}
            </motion.div>
          </>
        )}
      </div>
    </section>
  );
}
