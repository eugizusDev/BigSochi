'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  animate,
  motion,
  useDragControls,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type MotionStyle,
  type PanInfo,
} from 'motion/react';
import { MOTION } from '@bigsochi/ui';

// Two-mode floating panel over a full-viewport map.
//
//  - Desktop (>=780 px): a floating glass card top-left of the map. Springs in
//    on mount, lifts on hover, and carries a specular highlight that tracks the
//    cursor - the cue that sells "this is a physical pane of glass" rather than
//    "this is a blurred div".
//
//  - Mobile: a bottom-sheet with three snap points (PEEK / HALF / FULL). Drag
//    it; on release, spring to the nearest snap biased by velocity - the physics
//    an iOS native sheet uses. Everything else on the sheet is DERIVED from the
//    same `y` motion value, so the whole surface reacts as one object:
//      * backdrop dim fades in as the sheet rises (map recedes, panel takes over)
//      * the specular band slides across the glass as it moves
//      * the grip widens and the snap dots track the live position
//    Deriving rather than separately animating is the difference between a
//    surface that feels physical and three tweens that drift out of sync.
//
// Reduced-motion: no springs, no derived animation - snaps land instantly and
// the entrance is a plain fade. Every gesture stays functional.
//
// Historical note: an earlier revision wrapped every top-level child in a
// motion.div with a listItem variant to get a staggered entrance. That was
// dropped after review: the wrapper broke nested <AnimatePresence> exits inside
// callers and shifted index-based keys on conditional children.

type Props = { children: ReactNode };

const SNAP_PEEK_VH = 88;
const SNAP_HALF_VH = 45;
const SNAP_FULL_PX = 16;

const MOBILE_MQ = '(max-width: 780px)';

// Viewport-height math, SSR-safe. Only called from effects; 800 is a plausible
// desktop fallback for the SSR branch, immediately corrected on hydration.
const vh = (v: number): number =>
  typeof window === 'undefined' ? (800 * v) / 100 : (window.innerHeight * v) / 100;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

// Lazy initial: run the media query on mount so first paint on a phone renders
// the sheet, not the desktop card that gets thrown away one frame later.
// typeof-check guards SSR where `window` and `matchMedia` are undefined.
function initialIsMobile(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_MQ).matches;
}

export function PlannerPanel({ children }: Props) {
  const reducedMotion = useReducedMotion();
  const [isMobile, setIsMobile] = useState<boolean>(initialIsMobile);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MQ);
    const on = () => setIsMobile(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  if (isMobile) {
    return (
      <MobileSheet reducedMotion={Boolean(reducedMotion)}>{children}</MobileSheet>
    );
  }
  return (
    <DesktopCard reducedMotion={Boolean(reducedMotion)}>{children}</DesktopCard>
  );
}

// --- Desktop: floating glass card ------------------------------------------

function DesktopCard({ children, reducedMotion }: { children: ReactNode; reducedMotion: boolean }) {
  // Cursor-tracked specular. Stored as motion values so moving the mouse never
  // triggers a React render - the highlight is written straight to the
  // compositor through CSS custom properties.
  const mx = useMotionValue(50);
  const my = useMotionValue(0);
  const cardRef = useRef<HTMLElement | null>(null);

  const specularX = useTransform(mx, (v) => `${v}%`);
  const specularY = useTransform(my, (v) => `${v}%`);

  function onPointerMove(e: ReactPointerEvent<HTMLElement>): void {
    if (reducedMotion) {
      return;
    }
    const el = cardRef.current;
    if (!el) {
      return;
    }
    const r = el.getBoundingClientRect();
    mx.set(((e.clientX - r.left) / r.width) * 100);
    my.set(((e.clientY - r.top) / r.height) * 100);
  }

  return (
    <motion.aside
      ref={cardRef}
      className="glass-panel glass-panel--desktop"
      style={{ '--spec-x': specularX, '--spec-y': specularY } as CSSProperties}
      onPointerMove={onPointerMove}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.98 }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      whileHover={reducedMotion ? undefined : { y: -2 }}
      transition={reducedMotion ? { duration: 0.15 } : MOTION.spring.layout}
      aria-label="Конструктор маршрута"
    >
      <span className="glass-panel__specular" aria-hidden="true" />
      {children}
    </motion.aside>
  );
}

// --- Mobile: draggable bottom sheet -----------------------------------------

type SnapKey = 'peek' | 'half' | 'full';
type Snaps = Readonly<Record<SnapKey, number>>;

const SNAP_ORDER: readonly SnapKey[] = ['full', 'half', 'peek'];

function computeSnaps(): Snaps {
  return {
    peek: vh(SNAP_PEEK_VH),
    half: vh(SNAP_HALF_VH),
    full: SNAP_FULL_PX,
  };
}

// A flick should feel heavier than a slow drag: raise stiffness with velocity so
// a fast throw lands crisply instead of floating, but cap the input so a violent
// swipe does not turn the landing into a visible jerk.
const MAX_FLICK_VELOCITY = 3000;

function springFor(velocity: number) {
  const t = Math.min(Math.abs(velocity), MAX_FLICK_VELOCITY) / MAX_FLICK_VELOCITY;
  return {
    type: 'spring' as const,
    stiffness: 300 + t * 260,
    damping: 30 + t * 8,
    mass: 0.8,
  };
}

// Nearest snap to an arbitrary y. Shared by drag-release projection and the
// live indicator so both agree on what "current" means.
function nearestSnap(snaps: Snaps, value: number, fallback: SnapKey): SnapKey {
  let best = fallback;
  let bestDist = Infinity;
  for (const key of SNAP_ORDER) {
    const d = Math.abs(snaps[key] - value);
    if (d < bestDist) {
      bestDist = d;
      best = key;
    }
  }
  return best;
}

function MobileSheet({ children, reducedMotion }: { children: ReactNode; reducedMotion: boolean }) {
  const controls = useDragControls();
  const y = useMotionValue(0);
  const [snap, setSnap] = useState<SnapKey>('half');
  // Snaps in STATE, not ref: dragConstraints and dragElastic need to re-render
  // when snap positions change (e.g. iOS URL bar show/hide). A ref would freeze
  // constraints at first render and let a post-resize drag overshoot the
  // safe-area ceiling; validated in review.
  const [snaps, setSnaps] = useState<Snaps>(computeSnaps);
  // Mirrored into a ref so the useTransform callbacks below always read fresh
  // snap positions without being torn down and rebuilt on every resize.
  // Synced in a LAYOUT effect, not during render: React 19 may render a
  // component several times before committing, and a render-phase ref write
  // can leave the ref holding values from a render that was thrown away.
  // useLayoutEffect (not useEffect) so the ref is current before the browser
  // paints the frame the transforms read from.
  const snapsRef = useRef<Snaps>(snaps);
  useLayoutEffect(() => {
    snapsRef.current = snaps;
  }, [snaps]);

  // `progress`: 0 at PEEK, 1 at FULL. Every derived visual reads from this.
  const progress = useTransform(y, (v) => {
    const s = snapsRef.current;
    const span = s.peek - s.full;
    return span <= 0 ? 0 : clamp01((s.peek - v) / span);
  });

  // Map recedes behind the glass as the sheet claims the screen.
  const dimOpacity = useTransform(progress, (p) => p * 0.42);
  // Light sliding across the pane as it travels.
  const specularPos = useTransform(progress, (p) => `${28 + p * 44}%`);
  // The grip grows into a wider bar as the sheet expands - a physical cue that
  // it is open and that there is still travel left.
  const gripWidth = useTransform(progress, (p) => `${44 + p * 12}px`);
  const gripOpacity = useTransform(progress, (p) => 0.28 + p * 0.16);

  // Live snap tracking for the indicator dots. A render per frame would be
  // wasteful, so state only changes when the NEAREST snap changes - a few times
  // per gesture rather than 60x/second.
  const [liveSnap, setLiveSnap] = useState<SnapKey>('half');
  useMotionValueEvent(y, 'change', (v) => {
    const next = nearestSnap(snapsRef.current, v, 'half');
    setLiveSnap((prev) => (prev === next ? prev : next));
  });

  useEffect(() => {
    const recompute = () => {
      const next = computeSnaps();
      setSnaps(next);
      y.set(next[snap]);
    };
    recompute();
    window.addEventListener('resize', recompute);
    return () => window.removeEventListener('resize', recompute);
  }, [snap, y]);

  function snapTo(key: SnapKey, velocity = 0): void {
    const target = snaps[key];
    setSnap(key);
    if (reducedMotion) {
      y.set(target);
      return;
    }
    animate(y, target, springFor(velocity));
  }

  function onDragEnd(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo): void {
    // Velocity-biased projection: a flick past the middle should land on the
    // far snap even if the finger only crossed a small distance. This is the
    // physics an iOS native sheet uses.
    const projected = y.get() + info.velocity.y * 0.15;
    snapTo(nearestSnap(snaps, projected, snap), info.velocity.y);
  }

  // Mount-only entrance. Deps intentionally omitted: this must fire exactly
  // once regardless of later snap/reducedMotion changes.
  //
  // Reads snapsRef, not the `snaps` state: this effect runs after the resize
  // effect above has already recomputed for the real viewport, so the state
  // captured in this closure can be one measurement behind (iOS collapsing its
  // URL bar between the parent's first render and this commit is enough).
  // The ref is always the latest measurement.
  useEffect(() => {
    const half = snapsRef.current.half;
    if (reducedMotion) {
      y.set(half);
      return;
    }
    y.set(window.innerHeight);
    animate(y, half, MOTION.spring.sheet);
  }, []);

  return (
    <>
      {/* Backdrop dim. pointer-events stay off so the map is still pannable at
          PEEK - the dim is atmosphere, not a modal scrim. aria-hidden because
          the sheet itself carries the dialog semantics. */}
      <motion.div className="glass-scrim" style={{ opacity: dimOpacity }} aria-hidden="true" />

      <motion.aside
        className="glass-panel glass-panel--sheet"
        // MotionStyle, not CSSProperties: `y` is a MotionValue here, which
        // CSSProperties does not model. The cast is only for the custom
        // property, which no style type covers.
        style={{ y, '--spec-y': specularPos } as MotionStyle}
        drag="y"
        dragControls={controls}
        dragListener={false}
        dragConstraints={{ top: snaps.full, bottom: snaps.peek }}
        dragElastic={0.08}
        onDragEnd={onDragEnd}
        role="dialog"
        // NOT aria-modal: the map underneath stays interactive at PEEK, and
        // claiming modality would lie to a screen reader about what is reachable.
        aria-label="Конструктор маршрута"
      >
        <span className="glass-panel__specular" aria-hidden="true" />

        {/* Handle is the ONLY drag initiator. touchAction: 'none' is scoped here
            so the sheet's own scroll and the map underneath (at PEEK) still get
            their touch events. Dragging by content would trap the user:
            scrolling a form would move the sheet instead. */}
        <button
          type="button"
          className="glass-panel__handle"
          style={{ touchAction: 'none' }}
          onPointerDown={(e) => controls.start(e)}
          onClick={() => snapTo(snap === 'full' ? 'half' : 'full')}
          aria-label={snap === 'full' ? 'Свернуть панель' : 'Развернуть панель'}
        >
          <motion.span
            className="glass-panel__handle-grip"
            style={{ width: gripWidth, opacity: gripOpacity }}
          />
        </button>

        {/* Snap indicator: three pips on the sheet's right edge, the live one
            elongated. Reads as a position readout, not a control - aria-hidden,
            with the handle button above carrying the accessible action. */}
        <div className="glass-panel__snaps" aria-hidden="true">
          {SNAP_ORDER.map((key) => (
            <span
              key={key}
              className={`glass-panel__snap-dot${liveSnap === key ? ' glass-panel__snap-dot--on' : ''}`}
            />
          ))}
        </div>

        <div className="glass-panel__scroll">{children}</div>
      </motion.aside>
    </>
  );
}
