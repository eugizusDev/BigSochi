import type { Light, LightStretch } from '@bigsochi/ui';
import { formatDistanceKm } from './routeDifficulty';

export type LitRoute = {
  readonly startHour: number;
  readonly durationS: number;
  readonly distanceM: number;
  readonly stretches: readonly LightStretch[];
};

/** Shorter than this nobody notices, and the survey cannot promise it. */
const LEAST_M = 50;

export function clock(hour: number): string {
  const minutes = Math.round(hour * 60);
  const time = `${Math.floor(minutes / 60) % 24}:${String(minutes % 60).padStart(2, '0')}`;
  if (minutes < 1440) return time;
  return minutes < 2880
    ? `${time} следующего дня`
    : `${time} через ${Math.floor(minutes / 1440)} дн.`;
}

const length = (metres: number) =>
  metres < 950 ? `${Math.round(metres / 50) * 50}\u00a0м` : `${formatDistanceKm(metres)}\u00a0км`;

function shadePhrase(shade: readonly LightStretch[], distanceM: number): string {
  const metres = (s: LightStretch) => (s.to - s.from) * distanceM;
  const total = length(shade.reduce((sum, s) => sum + metres(s), 0));
  const only = shade.length === 1 ? shade[0] : undefined;
  if (only?.to === 1) return `Последние ${total} в тени.`;
  if (only?.from === 0) return `Первые ${total} в тени.`;
  const end = shade.at(-1);
  const tail = end?.to === 1 ? `, в том числе последние ${length(metres(end))}` : '';
  return `В тени ${total} из ${length(distanceM)}${tail}.`;
}

/** One line a hiker can act on: when it ends, where the sun is lost. */
export function sunSummary({ startHour, durationS, distanceM, stretches }: LitRoute): string {
  const times = `Старт в ${clock(startHour)}, финиш в ${clock(startHour + durationS / 3600)}.`;
  const of = (light: Light) =>
    stretches.filter((s) => s.light === light && (s.to - s.from) * distanceM >= LEAST_M);
  const shade = of('shade');
  const dark = of('dark');
  if (!shade.length && !dark.length) return `${times} Весь путь на солнце.`;
  if (!of('sun').length && !dark.length) return `${times} Весь путь в тени.`;
  if (!of('sun').length && !shade.length) return `${times} Весь путь в темноте.`;
  const phrases = [times];
  const dawn = dark.find((s) => s.from === 0);
  const nights = dark.filter((s) => s.from > 0);
  const dusk = nights[0];
  if (dawn) phrases.push(`До рассвета ${length(dawn.to * distanceM)}.`);
  if (shade.length) phrases.push(shadePhrase(shade, distanceM));
  if (dusk && dusk.to < 1) {
    const metres = nights.reduce((sum, s) => sum + (s.to - s.from) * distanceM, 0);
    phrases.push(`Ночью в темноте ${length(metres)}.`);
  } else if (dusk)
    phrases.push(`После заката останется пройти ${length((1 - dusk.from) * distanceM)}.`);
  return phrases.join(' ');
}
