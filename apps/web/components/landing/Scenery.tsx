'use client';

import { useRef } from 'react';
import { motion, useTransform, type MotionValue } from 'motion/react';
import { ART } from './flight';

export function Arrow() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
      stroke="currentColor" strokeWidth="1.7" fill="none">
      <path d="M5 19 19 5M6 5H19V18" />
    </svg>
  );
}

export function Film() {
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  function show() {
    dialog.current?.showModal();
    const film = player.current;
    if (!film) return;
    if (!film.src) film.src = '/hero/hero.mp4';
    film.play().catch(() => { /* Keep the native play control available. */ });
  }
  return (
    <>
      <button type="button" className="exp-film" onClick={show} aria-haspopup="dialog"
        aria-label="Смотреть ролик о Сочи, 18 секунд">
        <span className="exp-circle">
          <svg width="15" height="16" viewBox="0 0 15 16" aria-hidden="true">
            <path d="M3 1.5 14 8 3 14.5Z" fill="currentColor" />
          </svg>
        </span>
        <span>Смотреть ролик</span><small>0:18</small>
      </button>
      <dialog className="exp-cinema" ref={dialog} aria-label="Большой Сочи с высоты"
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        onClose={() => player.current?.pause()}>
        <div>
          <span>Большой Сочи · AI-визуализация</span>
          <button type="button" onClick={() => dialog.current?.close()}>Закрыть</button>
        </div>
        <video ref={player} controls playsInline preload="none"
          aria-label="Пролёт от моря через лес к горам, без звука" />
      </dialog>
    </>
  );
}

export function Scenery({ progress }: { progress: MotionValue<number> }) {
  const fade = useTransform(progress, [.11, .23], [1, 0]);
  const flare = useTransform(progress, [0, .125, .22], [0, .56, 0]);
  const sky = useTransform(progress, [0, .24], [1, 1.19]);
  const ridge = useTransform(progress, [0, .095, .24], [1, 1.14, 1.6]);
  const drift = useTransform(progress, [0, .095, .24], ['0%', '4%', '27%']);
  return (
    <motion.div className="exp-scene" style={{ opacity: fade }} aria-hidden="true">
      <motion.div className="exp-sky" style={{ scale: sky }} />
      <motion.div className="exp-rock" style={{ scale: ridge, y: drift }} />
      <div className="exp-shade" />
      <motion.div className="exp-sun" style={{ opacity: flare }} />
    </motion.div>
  );
}

export function Eagle({ progress }: { progress: MotionValue<number> }) {
  // The hero and portrait crops share a landing point with the coastal pin.
  const bank = useTransform(progress, [0, .06, .105, .225], [0, -13, -17, 7]);
  const scale = useTransform(progress, [0, .055, .115, .181, .225], [1, 1.1, .66, .22, .04]);
  const opacity = useTransform(progress, [.19, .225], [1, 0]);
  const x = useTransform(progress, p => -Math.sin(Math.PI * Math.min(p / .225, 1)) * 20 + 'vw');
  const flight = useTransform(progress, [0, .225], [0, 1]);
  const path = useTransform(flight, t =>
    `translate(calc(var(--wing-x) * ${t}), calc(var(--wing-y) * ${t * t}))`);
  return (
    <motion.div aria-hidden="true" className="exp-eagle" style={{ transform: path, opacity }}>
      <motion.div style={{ x, rotate: bank, scale }}>
        <picture>
          <source media="(max-width: 760px)" srcSet={`${ART}/berkut-sm.webp`} />
          <img src={`${ART}/berkut.webp`} width="1450" height="1151" alt="" fetchPriority="high" />
        </picture>
      </motion.div>
    </motion.div>
  );
}
