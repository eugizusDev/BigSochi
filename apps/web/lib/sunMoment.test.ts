import { describe, expect, it } from 'vitest';
import { decodeSun, encodeSun, isDay, sunMomentNow } from './sunMoment';

const winter = () => ({ rise: 7.9, set: 16.85 });

describe('sunMomentNow', () => {
  it('takes the time in Sochi, on a quarter of an hour', () => {
    expect(sunMomentNow(new Date('2026-12-23T10:08:00Z'), winter)).toEqual({
      day: '2026-12-23',
      hour: 13.25,
    });
  });

  it('offers midday at night, on the date it is in Sochi', () => {
    expect(sunMomentNow(new Date('2026-12-23T22:30:00Z'), winter)).toEqual({
      day: '2026-12-24',
      hour: 12,
    });
  });
});

describe('sun in the address', () => {
  it('survives a round trip', () => {
    const moment = { day: '2026-06-21', hour: 18.75 };
    expect(encodeSun(moment)).toBe('2026-06-21_18-45');
    expect(decodeSun(encodeSun(moment))).toEqual(moment);
  });

  it('puts an odd time on the slider', () => {
    expect(decodeSun('2026-06-21_10-07')?.hour).toBe(10);
    expect(decodeSun('2026-06-21_01-00')?.hour).toBe(4);
  });

  it('refuses dates and times that do not exist', () => {
    for (const raw of [
      null,
      '',
      '2026-02-30_10-00',
      '2026-13-01_10-00',
      '2026-06-21_25-00',
      '2026-06-21_10-75',
      '2026-06-21',
      '0001-01-01_10-00',
    ])
      expect(decodeSun(raw)).toBeNull();
    expect(isDay('2028-02-29')).toBe(true);
  });
});
