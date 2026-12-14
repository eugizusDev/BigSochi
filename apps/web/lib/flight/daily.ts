import { SOCHI } from './sun.js';

const dayMs = 86400_000;

/** The calendar turns at midnight in Sochi, independently of the visitor's time zone or the sky slider. */
export function sochiDay(now = Date.now()): number {
  return Math.floor((now + SOCHI.utcOffsetH * 3600_000) / dayMs);
}

export type DailyRecord = { day: number; feathers: number; streak: number };

export function awardDay(previous: DailyRecord | undefined, day: number, feathers: number): DailyRecord | undefined {
  if (!Number.isInteger(feathers) || feathers < 1 || feathers > 3) return previous;
  if (previous?.day === day) return { ...previous, feathers: Math.max(previous.feathers, feathers) };
  return { day, feathers, streak: previous?.day === day - 1 ? previous.streak + 1 : 1 };
}

/** An invitation is a target, never a score to import into the visitor's journal. */
export function invitation(url: URL, hour: number, feathers?: number): URL {
  const link = new URL(url);
  for (const key of ['tier', 'backend', 'wire', 'meter', 'beat']) link.searchParams.delete(key);
  link.searchParams.set('hour', String(hour));
  if (link.searchParams.has('trial') && feathers && [1, 2, 3].includes(feathers)) {
    link.searchParams.set('beat', String(feathers));
  }
  return link;
}
