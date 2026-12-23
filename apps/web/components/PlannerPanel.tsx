'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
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
  type PanInfo,
} from 'motion/react';
import { MOTION } from '@bigsochi/ui';

// Two-mode floating panel over a full-viewport map.
//
//  - Desktop: a stable floating panel at the top left of the map.
//
//  - Mobile: a bottom-sheet with three snap points (PEEK / HALF / FULL). Drag
//    it; on release, spring to the nearest snap biased by velocity - the physics
//    an iOS native sheet uses. Everything else on the sheet is DERIVED from the
//    same `y` motion value, so the whole surface reacts as one object:
//      * backdrop dim fades in as the sheet rises (map recedes, panel takes over)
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

type Props = { children: ReactNode; overview?: boolean };

const SNAP_PEEK_VH = 88;
export const plannerPeekTop = (height: number) => height * SNAP_PEEK_VH / 100;
const SNAP_FULL_PX = 16;

const MOBILE_MQ = '(max-width: 780px)';

// On a landscape phone, leave room above the sheet for both controls and
// the route. The camera must fit to this same edge when the device rotates.
export function plannerSheetTop(height: number): number {
  return Math.min(height * 0.7, Math.max(292, height * 0.45));
}

// Viewport-height math, SSR-safe. Only called from effects; 800 is a plausible
// desktop fallback for the SSR branch, immediately corrected on hydration.
const vh = (v: number): number =>
  typeof window === 'undefined' ? (800 * v) / 100 : (window.innerHeight * v) / 100;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

// The first client render must match SSR, even on a phone. After hydration
// the media query swaps the card for a draggable bottom sheet.
export function PlannerPanel({ children, overview }: Props) {
  const reducedMotion = useReducedMotion();
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MQ);
    const on = () => setIsMobile(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  if (isMobile) {
    return (
      <MobileSheet overview={overview} reducedMotion={Boolean(reducedMotion)}>{children}</MobileSheet>
    );
  }
  return (
    <DesktopCard reducedMotion={Boolean(reducedMotion)}>{children}</DesktopCard>
  );
}

// --- Desktop: floating glass card ------------------------------------------

function DesktopCard({ children, reducedMotion }: { children: ReactNode; reducedMotion: boolean }) {
  return (
    <motion.aside
      className="glass-panel glass-panel--desktop"
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.duration.normal, ease: MOTION.ease.out }}
      aria-label="Конструктор маршрута"
    >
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
    peek: plannerPeekTop(vh(100)),
    half: plannerSheetTop(vh(100)),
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

function MobileSheet({ children, reducedMotion, overview }: Props & { reducedMotion: boolean }) {
  const controls = useDragControls();
  const y = useMotionValue(0);
  const [snap, setSnap] = useState<SnapKey>(overview ? 'peek' : 'half');
  const previousSnap = useRef<SnapKey>('half');
  const previousOverview = useRef(overview);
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
  // The grip grows into a wider bar as the sheet expands - a physical cue that
  // it is open and that there is still travel left.
  const gripWidth = useTransform(progress, (p) => `${44 + p * 12}px`);
  const gripOpacity = useTransform(progress, (p) => 0.28 + p * 0.16);

  // Live snap tracking for the indicator dots. A render per frame would be
  // wasteful, so state only changes when the NEAREST snap changes - a few times
  // per gesture rather than 60x/second.
  const [liveSnap, setLiveSnap] = useState<SnapKey>(snap);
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
  // The resize handler must not run on changes of snap: it would jump straight
  // to the destination just as the sheet starts its spring.
  useEffect(() => {
    const target = snapsRef.current[snap];
    if (reducedMotion) {
      y.set(target);
      return;
    }
    y.set(window.innerHeight);
    const entrance = animate(y, target, MOTION.spring.sheet);
    return () => entrance.stop();
  }, []);

  useEffect(() => {
    if (previousOverview.current === overview) return;
    previousOverview.current = overview;
    if (overview) previousSnap.current = snap;
    snapTo(overview ? 'peek' : previousSnap.current);
  }, [overview]);

  return (
    <>
      {/* Backdrop dim. pointer-events stay off so the map is still pannable at
          PEEK - the dim is atmosphere, not a modal scrim. aria-hidden because
          the sheet itself carries the dialog semantics. */}
      <motion.div className="glass-scrim" style={{ opacity: dimOpacity }} aria-hidden="true" />

      <motion.aside
        className="glass-panel glass-panel--sheet"
        style={{ y }}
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
