import { describe, expect, it } from 'vitest';
import { daylight, sunAt } from './sun';

const SOCHI = { lng: 39.73, lat: 43.6 };
const deg = (rad: number) => (rad * 180) / Math.PI;

function noon(day: string) {
  const steps = Array.from({ length: 361 }, (_, i) => 9 + i / 60);
  return steps
    .map((hour) => ({ hour, ...sunAt(day, hour, SOCHI) }))
    .reduce((best, now) => (now.elevation > best.elevation ? now : best));
}

describe('sunAt', () => {
  it('stands as high at the solstices as 90 - latitude +- 23.44 deg', () => {
    expect(deg(noon('2026-06-21').elevation)).toBeCloseTo(69.84, 1);
    // Refraction lifts the low winter sun by about 0.04 deg.
    expect(deg(noon('2026-12-21').elevation)).toBeCloseTo(23.0, 1);
  });

  it('crosses the south around 12:20 Moscow time, moving from east to west', () => {
    const top = noon('2026-03-20');
    expect(top.hour).toBeGreaterThan(12.4);
    expect(top.hour).toBeLessThan(12.55);
    expect(deg(top.azimuth)).toBeCloseTo(180, 0);
    expect(deg(sunAt('2026-06-21', 7, SOCHI).azimuth)).toBeLessThan(90);
    expect(deg(sunAt('2026-06-21', 18, SOCHI).azimuth)).toBeGreaterThan(270);
  });

  it('carries on past midnight', () => {
    const tomorrow = sunAt('2026-12-24', 9, SOCHI);
    const same = sunAt('2026-12-23', 33, SOCHI);
    expect(same.elevation).toBeCloseTo(tomorrow.elevation, 6);
    expect(same.azimuth).toBeCloseTo(tomorrow.azimuth, 6);
  });
});

describe('daylight', () => {
  // Reference: NOAA solar calculator equations for 43.6 N, 39.73 E, UTC+3.
  it('knows the short December day', () => {
    const { rise, set } = daylight('2026-12-23', SOCHI);
    expect(rise).toBeGreaterThan(7.8);
    expect(rise).toBeLessThan(8.0);
    expect(set).toBeGreaterThan(16.75);
    expect(set).toBeLessThan(16.95);
  });

  it('knows the long June day', () => {
    const { rise, set } = daylight('2026-06-21', SOCHI);
    expect(set - rise).toBeGreaterThan(15.3);
    expect(set - rise).toBeLessThan(15.6);
  });

  it('comes later further west', () => {
    const west = daylight('2026-12-23', { lng: 38.73, lat: 43.6 });
    expect((west.set - daylight('2026-12-23', SOCHI).set) * 60).toBeCloseTo(4, 1);
  });
});
