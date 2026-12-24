import type { Daylight, SunMoment } from '@bigsochi/ui';

/** The slider: from before the earliest dawn to after the latest dusk. */
export const SUN_HOURS = { from: 4, to: 22, step: 0.25 } as const;
const MIDDAY = 12;
const MOSCOW_OFFSET_MS = 3 * 3_600_000;

const onStep = (hour: number) => Math.round(hour / SUN_HOURS.step) * SUN_HOURS.step;
const within = (hour: number) => Math.min(SUN_HOURS.to, Math.max(SUN_HOURS.from, hour));

export function isDay(value: string): boolean {
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Today in Sochi, now if the sun is up and midday otherwise. */
export function sunMomentNow(now: Date, light: (day: string) => Daylight): SunMoment {
  const local = new Date(now.getTime() + MOSCOW_OFFSET_MS);
  const day = local.toISOString().slice(0, 10);
  const hour = onStep(local.getUTCHours() + local.getUTCMinutes() / 60);
  const { rise, set } = light(day);
  return { day, hour: hour > rise && hour < set ? within(hour) : MIDDAY };
}

export function encodeSun({ day, hour }: SunMoment): string {
  const minutes = Math.round(hour * 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${day}_${pad(Math.floor(minutes / 60))}-${pad(minutes % 60)}`;
}

export function decodeSun(raw: string | null): SunMoment | null {
  const match = /^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})$/.exec(raw ?? '');
  const [, day = '', hours, minutes] = match ?? [];
  if (!isDay(day) || Number(hours) > 23 || Number(minutes) > 59) return null;
  return { day, hour: within(onStep(Number(hours) + Number(minutes) / 60)) };
}
