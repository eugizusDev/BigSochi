import { describe, expect, it } from 'vitest';
import type { LightStretch } from '@bigsochi/ui';
import { clock, sunSummary } from './sunSummary';

const hike = { startHour: 10, durationS: 3.75 * 3600, distanceM: 11_500 };
const light = (...parts: [LightStretch['light'], number][]): LightStretch[] =>
  parts.map(([kind, to], i) => ({ light: kind, from: parts[i - 1]?.[1] ?? 0, to }));
const say = (...parts: Parameters<typeof light>) =>
  // Units stay on the line of their number.
  sunSummary({ ...hike, stretches: light(...parts) }).replaceAll('\u00a0', ' ');

describe('sunSummary', () => {
  it('names start and finish', () => {
    expect(say(['sun', 1])).toBe('Старт в 10:00, финиш в 13:45. Весь путь на солнце.');
  });

  it('points at the shaded end or beginning', () => {
    expect(say(['sun', 0.79], ['shade', 1])).toContain('Последние 2,4 км в тени.');
    expect(say(['shade', 0.05], ['sun', 1])).toContain('Первые 600 м в тени.');
  });

  it('adds up scattered shade and still names the end', () => {
    expect(say(['shade', 0.2], ['sun', 0.8], ['shade', 1])).toContain(
      'В тени 4,6 км из 11,5 км, в том числе последние 2,3 км.',
    );
    expect(say(['sun', 0.4], ['shade', 0.6], ['sun', 1])).toContain('В тени 2,3 км из 11,5 км.');
  });

  it('does not call the shade last when night follows', () => {
    const text = say(['sun', 0.5], ['shade', 0.7], ['dark', 1]);
    expect(text).toContain('В тени 2,3 км из 11,5 км. После заката останется пройти 3,5 км.');
  });

  it('counts only the night of a route that meets the next morning', () => {
    const text = say(['sun', 0.2], ['dark', 0.8], ['sun', 1]);
    expect(text).toContain('Ночью в темноте 6,9 км.');
    expect(text).not.toContain('После заката');
  });

  it('knows the hours before dawn and whole days of one kind', () => {
    expect(say(['dark', 0.11], ['sun', 1])).toContain('До рассвета 1,3 км.');
    expect(say(['shade', 1])).toContain('Весь путь в тени.');
    expect(say(['dark', 1])).toContain('Весь путь в темноте.');
  });

  it('keeps silent about a few metres', () => {
    expect(say(['sun', 0.998], ['shade', 1])).toContain('Весь путь на солнце.');
  });
});

describe('clock', () => {
  it('rounds to a minute and marks the next day', () => {
    expect(clock(7.8833)).toBe('7:53');
    expect(clock(9.9999)).toBe('10:00');
    expect(clock(25.5)).toBe('1:30 следующего дня');
  });
});
