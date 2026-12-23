'use client';

import { motion, useTransform, type MotionValue } from 'motion/react';
import { camera, height, type sample, story, width } from './flight';
import { stops } from './stops';

type Frame = MotionValue<ReturnType<typeof camera>>;
type Head = MotionValue<ReturnType<typeof sample>>;

function Pin({ frame, i, head }: { frame: Frame; i: number; head: Head }) {
  const point = story.legs[i]!;
  const x = useTransform(frame, v => v.x + v.zoom * point.x);
  const y = useTransform(frame, v => v.y + v.zoom * point.y);
  const opacity = useTransform(() => {
    const { w, h, portrait } = frame.get();
    const space = Math.min(x.get() - w * (portrait ? .03 : .45), w - x.get(),
      y.get() - (portrait ? .48 : .14) * h, h * .84 - y.get());
    return Math.max(0, Math.min(1, space / 22));
  });
  const visible = useTransform(() => {
    const { w, zoom, portrait } = frame.get();
    if (i === 1 && zoom * (story.legs[2]!.x - point.x) < 91) return 0;
    return !portrait && x.get() < w * .475 ? 0 : 1;
  });
  const shift = useTransform(() => {
    const pad = i === 3 ? 77 : 50;
    return Math.max(pad, Math.min(frame.get().w - pad, x.get())) - x.get();
  });
  const fill = useTransform(head, v => v.distance >= point.distance ? '#ffda91' : '#09222c');
  return (
    <motion.div className={`exp-pin exp-pin--${i}`} style={{ x, y, opacity }}>
      <motion.b style={{ backgroundColor: fill }} />
      <motion.span style={{ x: shift, opacity: visible }}>{stops[i]!.short}</motion.span>
    </motion.div>
  );
}

type AtlasProps = {
  progress: MotionValue<number>;
  size: MotionValue<{ w: number; h: number; range: number }>;
  head: Head;
};

export function FlightAtlas({ progress, size, head }: AtlasProps) {
  const frame = useTransform(() => camera(progress.get(), size.get().w, size.get().h, head.get()));
  const pose = useTransform(frame, v => `translate3d(${v.x}px,${v.y}px,0) scale(${v.zoom})`);
  const weight = useTransform(frame, v => 2.8 / v.zoom);
  const x = useTransform(() => frame.get().x + frame.get().zoom * head.get().x);
  const y = useTransform(() => frame.get().y + frame.get().zoom * head.get().y);
  const total = story.arc.at(-1)!;
  const offset = useTransform(head, v => total - v.length);
  const opacity = useTransform(progress, [.08, .20], [0, 1]);
  return (
    <motion.div className="exp-chart" aria-hidden="true" style={{ opacity }}>
      <motion.div className="exp-atlas" style={{ width, height, transform: pose }}>
        <svg viewBox="1260 920 960 400" width="960" height="400" fill="none" stroke="currentColor">
          <path d={story.trace} strokeDasharray="3 7" opacity=".8" vectorEffect="non-scaling-stroke" strokeWidth="1.6" />
          <motion.path d={story.trace} strokeLinecap="round" strokeDasharray={total}
            style={{ strokeWidth: weight, strokeDashoffset: offset }} />
        </svg>
      </motion.div>
      <div className="exp-chart-shade" />
      {stops.map((s, i) => <Pin key={s.name} frame={frame} i={i} head={head} />)}
      <motion.div className="exp-head" style={{ x, y }} />
    </motion.div>
  );
}
