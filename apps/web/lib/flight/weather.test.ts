import { describe, expect, it } from 'vitest';
import { solarHour, weatherAt } from './weather.js';

describe('flight sky', () => {
  it('crosses midnight and returns to the start in 24 active minutes', () => {
    expect(solarHour(23.75, 30)).toBe(.25);
    expect(solarHour(13, 1440)).toBe(13);
  });

  it('moves smoothly into and out of rain while fixed weather stays fixed', () => {
    const wet = weatherAt('auto', 150);
    expect(wet.preset).toBe('rain');
    expect(weatherAt('auto', 130).rain).toBeCloseTo(wet.rain / 2);
    expect(weatherAt('auto', 149.99).windX).toBeCloseTo(wet.windX);
    expect(weatherAt('auto', 205).rain).toBeLessThan(wet.rain);
    expect(weatherAt('clear', 150)).toEqual(weatherAt('clear', 0));
    expect(weatherAt('fog', 150).rain).toBe(0);
    expect(weatherAt('auto', 525)).toEqual(weatherAt('auto', 0));
  });
});
