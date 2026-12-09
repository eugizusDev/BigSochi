'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'motion/react';
import type { HeroRoute } from '../../lib/heroRoutes';
import { canRender3d } from '../hero3d/capability';

// Same lazy/SSR-off contract as the hero: the three.js chunk stays out of the
// main bundle and never evaluates on the server.
const TerrainScrollyScene = dynamic(() => import('./TerrainScrollyScene'), {
  ssr: false,
  loading: () => null,
});

type Step = {
  readonly eyebrow: string;
  readonly title: string;
  readonly body: string;
  readonly ctaHref: string;
  readonly ctaLabel: string;
};

// The two landing messages, now overlaid as scroll steps on the shared terrain
// background rather than living in their own cards.
const STEPS: readonly Step[] = [
  {
    eyebrow: 'Планировщик маршрутов',
    title: 'Маршруты, которые знают рельеф',
    body: 'Кликни две точки на карте — планировщик покажет профиль высот, набор и сброс, и выберет тип покрытия: пешеходный, велосипедный или автомобильный. Никаких плоских километров.',
    ctaHref: '/plan',
    ctaLabel: 'Открыть планировщик',
  },
  {
    eyebrow: 'Каталог мест',
    title: 'Скрытые жемчужины региона',
    body: 'Сотни точек каталога помечены как малоизвестные: водопады без асфальтированной дороги, смотровые без вышек телефонии, пещеры без тура. Координаты — из OpenStreetMap.',
    ctaHref: '/places',
    ctaLabel: 'Смотреть каталог',
  },
];

function ScrollyPanel({
  step,
  index,
  count,
  progress,
  reduced,
}: {
  step: Step;
  index: number;
  count: number;
  progress: MotionValue<number>;
  reduced: boolean;
}) {
  // Each step owns a window of the scroll and fades in/out at its edges, with a
  // clean handoff: step 1 clears BEFORE step 2 arrives (a brief terrain-only
  // beat between messages), so the two never overlap into unreadable mush.
  const seg = 1 / count;
  const start = index * seg;
  const end = start + seg;
  const opacity = useTransform(
    progress,
    [start, start + seg * 0.2, end - seg * 0.2, end],
    [0, 1, 1, 0],
  );
  const y = useTransform(progress, [start, start + seg * 0.2], [26, 0]);

  return (
    <motion.div className="lp-scrolly__panel" style={reduced ? undefined : { opacity, y }}>
      <p className="lp-feature__eyebrow">{step.eyebrow}</p>
      <h2 className="lp-feature__title">{step.title}</h2>
      <p className="lp-feature__body">{step.body}</p>
      <a href={step.ctaHref} className="lp-btn lp-btn--outline">
        {step.ctaLabel}
      </a>
    </motion.div>
  );
}

type Props = {
  readonly routes: readonly HeroRoute[];
};

export function TerrainScrolly({ routes }: Props) {
  const hostRef = useRef<HTMLElement | null>(null);
  const scrollRef = useRef(0);
  const reduced = useReducedMotion();

  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<HeroRoute | null>(null);

  // Pick ONE random route after mount - client-only, so no SSR/hydration
  // mismatch (the scene it feeds is ssr:false and the fallback/text below do
  // not depend on it). Prefer the richest tracks (the loader sorts by point
  // count) so the fly-through has real relief to follow.
  useEffect(() => {
    if (routes.length === 0) {
      return;
    }
    const pool = routes.slice(0, Math.min(6, routes.length));
    setRoute(pool[Math.floor(Math.random() * pool.length)] ?? routes[0]!);
  }, [routes]);

  useEffect(() => {
    setEnabled(canRender3d());
  }, []);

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
      { rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [enabled]);

  // 0 as the section pins to the top, 1 as it releases: the classic sticky
  // scrolly progress. Drives the camera fly-in, the route draw and the marker.
  const { scrollYProgress } = useScroll({
    target: hostRef,
    offset: ['start start', 'end end'],
  });
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    scrollRef.current = v;
  });

  const onReady = useCallback(() => setReady(true), []);

  return (
    <section
      ref={hostRef}
      className={`lp-scrolly${reduced ? ' lp-scrolly--static' : ''}`}
      aria-label="Интерактивная карта рельефа Большого Сочи"
    >
      <div className="lp-scrolly__stage">
        {/* Always-present gradient backdrop: the fallback for no-WebGL, saveData,
            JS-off, or while the heightmap is still decoding. */}
        <div className="lp-scrolly__fallback" aria-hidden="true" />
        {enabled && visible && route && (
          <motion.div
            className="lp-scrolly__canvas"
            initial={{ opacity: 0 }}
            animate={{ opacity: ready ? 1 : 0 }}
            transition={{ duration: reduced ? 0.2 : 1.1, ease: [0.16, 1, 0.3, 1] }}
          >
            <TerrainScrollyScene
              route={route}
              scrollRef={scrollRef}
              reducedMotion={Boolean(reduced)}
              onReady={onReady}
            />
          </motion.div>
        )}
        <div className="lp-scrolly__overlay">
          {reduced ? (
            <ScrollyPanel step={STEPS[0]!} index={0} count={1} progress={scrollYProgress} reduced />
          ) : (
            STEPS.map((step, i) => (
              <ScrollyPanel
                key={step.ctaHref}
                step={step}
                index={i}
                count={STEPS.length}
                progress={scrollYProgress}
                reduced={false}
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
}
