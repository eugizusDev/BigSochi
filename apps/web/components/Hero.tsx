'use client';

import { motion } from 'motion/react';
import { elevationColor, MOTION } from '@bigsochi/ui';

const container = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};

const line = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION.duration.normal, ease: MOTION.ease.out },
  },
};

// Legend doubles as decoration: it teaches the colour language used by the
// route line and the elevation ribbon instead of adding a meaningless accent.
const SCALE = [2300, 1600, 800, 200, 0];

export type HeroProps = {
  readonly poiCount: number;
  readonly maxElevationM: number;
};

export function Hero({ poiCount, maxElevationM }: HeroProps) {
  return (
    <motion.header className="hero" variants={container} initial="hidden" animate="visible">
      <div className="hero__text">
        <motion.p className="hero__eyebrow" variants={line}>
          Большой Сочи
        </motion.p>
        <motion.h1 className="hero__title" variants={line}>
          От моря
          <br />
          до вершин
        </motion.h1>
        <motion.p className="hero__lead" variants={line}>
          Маршруты, которые считают рельеф, а не только километры. Кликните две точки на карте.
        </motion.p>
        <motion.dl className="hero__stats" variants={line}>
          <div>
            <dt>Мест в каталоге</dt>
            <dd>{poiCount}</dd>
          </div>
          <div>
            <dt>Перепад высот</dt>
            <dd>0-{maxElevationM} м</dd>
          </div>
          <div>
            <dt>Профили</dt>
            <dd>3</dd>
          </div>
        </motion.dl>
      </div>

      <motion.div className="hero__scale" variants={line} aria-hidden="true">
        {SCALE.map((m) => (
          <div className="hero__scale-row" key={m}>
            <span className="hero__scale-swatch" style={{ background: elevationColor(m) }} />
            <span className="hero__scale-label">{m} м</span>
          </div>
        ))}
      </motion.div>
    </motion.header>
  );
}
