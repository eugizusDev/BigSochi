'use client';

import { useEffect, useRef, useState } from 'react';
import {
  motion, useMotionValue, useMotionValueEvent, useScroll, useSpring, useTransform,
  type MotionValue,
} from 'motion/react';
import { FlightAtlas } from './FlightAtlas';
import { Arrow, Eagle, Film, Scenery } from './Scenery';
import { chapters, demo, guide, km, sample, story } from './flight';
import { stops } from './stops';

function useJourney() {
  const host = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();
  const size = useMotionValue({ w: 1280, h: 800, range: 0 });
  const [guided, setGuided] = useState(false);
  const [chapter, setChapter] = useState(-1);
  const target = useTransform(() => {
    const position = scrollY.get();
    const range = size.get().range;
    return range ? Math.min(1, Math.max(0, position / range)) : 0;
  });
  const glide = useSpring(target, { stiffness: 440, damping: 42, restDelta: .0001, restSpeed: .001 });
  const progress = useTransform(() => glide.get() * Number(size.get().range > 0));
  const head = useTransform(progress, sample);
  // Motion recalculates object transforms during render. Subscribe to the
  // scalar boundary only, so rendering a chapter cannot schedule itself.
  const active = useTransform(head, v => v.chapter);
  useMotionValueEvent(active, 'change', setChapter);

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 580px) and (min-width: 340px)');
    const update = () => setGuided(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const track = host.current!, frame = stage.current!;
    const measure = () => size.set({ w: frame.clientWidth, h: frame.clientHeight,
      range: guided ? track.offsetHeight - frame.clientHeight : 0 });
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    observer.observe(frame);
    measure();
    return () => observer.disconnect();
  }, [guided, size]);

  function go(i: number) {
    window.scrollTo({ top: (chapters[i] ?? 0) * size.get().range, behavior: guided ? 'smooth' : 'instant' });
  }
  return { host, stage, guided, chapter, size, head, progress, go };
}

type Journey = ReturnType<typeof useJourney>;

function Profile({ head, go, guided }: Pick<Journey, 'head' | 'go' | 'guided'>) {
  const value = useRef<HTMLElement>(null);
  const x = useTransform(head, v => 300 * v.distance / story.distanceM);
  const y = useTransform(head, v => 45 - v.ground * .04);
  const clip = useTransform(x, px => `inset(0 ${100 - px / 3}% 0 0)`);
  useMotionValueEvent(head, 'change', v => {
    const next = km(v.chapter < 0 ? story.distanceM : v.distance);
    if (value.current && value.current.textContent !== next) value.current.textContent = next;
  });
  return (
    <a className="exp-profile" href="#flight-editor" aria-label="Показать весь воздушный маршрут"
      onClick={e => { if (guided) { e.preventDefault(); go(3); } }}>
      <span className="exp-odometer">
        <strong ref={value}>{km(story.distanceM)}</strong>
        <span>по воздуху</span>
      </span>
      <span className="exp-ribbon">
        <svg viewBox="0 0 300 48" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="exp-tint" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".32" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${story.graph}V48H0Z`} fill="url(#exp-tint)" />
          <path d={story.graph} stroke="currentColor" strokeWidth="1.25" />
          <motion.path d={story.graph} stroke="var(--sun)" strokeWidth="2" style={{ clipPath: clip }} />
          <motion.circle r="4" fill="var(--sun)" style={{ x, y }} />
        </svg>
        <span className="exp-endpoints"><span>Ривьера</span><span>Красная Поляна</span></span>
      </span>
    </a>
  );
}

function Opening({ progress, hidden }: { progress: MotionValue<number>; hidden: boolean }) {
  const y = useTransform(progress, [0, .135], ['0%', '-22%']);
  const opacity = useTransform(progress, [.025, .128], [1, 0]);
  return (
    <div className="exp-intro">
      <Scenery progress={progress} />
      <motion.div className="exp-title" style={{ y, opacity }} inert={hidden}>
        <div className="exp-tag">Большой Сочи</div>
        <h1><span>От моря </span><em>до вершин</em></h1>
        <p>Выберите места на карте и посмотрите на&nbsp;свой маршрут с высоты полёта беркута.</p>
        <div className="exp-actions">
          <a className="exp-primary" href={demo.game}>Начать полёт <Arrow /></a>
          <Film />
        </div>
      </motion.div>
      <Eagle progress={progress} />
    </div>
  );
}

function Chapters({ guided, chapter, go }: Pick<Journey, 'guided' | 'chapter' | 'go'>) {
  return (
    <div className="exp-stops" id="flight-stops">
      {guided && (
        <nav className="exp-strip" aria-label="Остановки полёта" inert={chapter < 0}>
          {stops.map((stop, i) => (
            <button type="button" key={stop.name} onClick={() => go(i)}
              aria-current={chapter === i ? 'step' : undefined} aria-label={stop.name}>
              0{i + 1}<span>{stop.short}</span>
            </button>
          ))}
          <a href="#flight-editor">К редактору <Arrow /></a>
        </nav>
      )}
      {stops.map((stop, i) => (
        <article className="exp-chapter" key={stop.name} hidden={guided && chapter !== i}>
          <div className="exp-tag">0{i + 1} / 04 · {km(story.legs[i]!.distance)}</div>
          <h2>{stop.name}</h2>
          <p>{stop.text}</p>
        </article>
      ))}
      <div className="exp-actions">
        <a className="exp-primary" href={demo.plan}>На карте <Arrow /></a>
        <a className="exp-link" href={guide}>Читать путеводитель</a>
      </div>
    </div>
  );
}

export function FlightStory() {
  const { host, stage, guided, chapter, size, head, progress, go } = useJourney();
  const flying = guided && chapter >= 0;
  const hidden = useTransform(progress, p => p > .09);
  const [away, setAway] = useState(false);
  useMotionValueEvent(hidden, 'change', setAway);
  return (
    <section ref={host} className={`exp-story${guided ? ' exp-guided' : ''}`} aria-label="Сочи с высоты беркута">
      <a className="exp-skip" href="#flight-editor">Перейти к редактору полёта</a>
      <div ref={stage} className="exp-stage" data-flying={flying}>
        {guided && <FlightAtlas size={size} head={head} progress={progress} />}
        <Opening progress={progress} hidden={away} />
        <div className="exp-hud">
          <a className="exp-down" href={chapter === 3 ? '#flight-editor' : '#flight-stops'}
            onClick={e => { if (guided && chapter < 3) { e.preventDefault(); go(chapter + 1); } }}
            aria-label={chapter === 3 ? 'Изменить полёт' : `К точке: ${stops[chapter + 1]?.name}`}>
            <span className="exp-circle">
              <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none"
                strokeWidth="1.5" aria-hidden="true"><path d="M12 2v19M5 14l7 7 7-7" /></svg>
            </span>
            <span>{chapter === 3 ? 'Изменить полёт' : flying ? 'Дальше' : 'Листайте вниз'}</span>
          </a>
          <Profile head={head} go={go} guided={guided} />
        </div>
        <Chapters guided={guided} chapter={chapter} go={go} />
      </div>
    </section>
  );
}
