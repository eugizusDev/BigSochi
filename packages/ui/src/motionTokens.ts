// Motion tokens - the single source for timing across the product.
// Mirrors docs/design/03-motion-design.md section 2. Springs for anything a
// user gesture triggers; tweens for predictable or looping motion.

export const MOTION = {
  duration: {
    micro: 0.15, // hover, press
    normal: 0.3, // panels, filters appearing
    slow: 0.6, // isochrones, large overlays
    reveal: 1.2, // route draw-on
    cinematic: 2.4, // camera fly-through
  },
  spring: {
    // Bottom sheets and draggable panels - responsive, no wobble.
    sheet: { type: 'spring', stiffness: 300, damping: 30, mass: 0.8 },
    // Micro-interactions (pins, buttons).
    micro: { type: 'spring', stiffness: 400, damping: 25 },
    // Large layout transitions (card -> hero).
    layout: { type: 'spring', stiffness: 250, damping: 30 },
  },
  ease: {
    out: [0.16, 1, 0.3, 1], // easeOutExpo - entrances
    inOut: [0.65, 0, 0.35, 1],
  },
  stagger: { cards: 0.06, delayChildren: 0.1 },
} as const;

// Exit is deliberately faster than enter (~0.7x): leaving should feel decisive.
export const EXIT_FACTOR = 0.7;

// Map camera is part of the motion system, so its parameters are tokens too
// (docs/design/03 section 3). Durations are milliseconds - MapLibre's unit.
export const CAMERA = {
  // Arc fly for jumps further than one screen.
  flyToPoi: { speed: 1.2, curve: 1.42, essential: false },
  // Short, calm shift used when fitting a route or following the narrative.
  easeFocus: { duration: 800, essential: false },
  // Reduced motion: arrive instantly rather than animate.
  reduced: { duration: 0 },
} as const;

// Shared variants for staggered reveals.
export const listContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: MOTION.stagger.cards,
      delayChildren: MOTION.stagger.delayChildren,
    },
  },
};

export const listItem = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION.duration.normal, ease: MOTION.ease.out },
  },
};
