import { describe, it, expect } from 'vitest';
import { skyState, solarPosition } from './sun.js';

const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

function highestOf(date: Date): { hour: number; elevationDeg: number } {
  let best = { hour: 0, elevationDeg: -90 };
  for (let minute = 9 * 60; minute <= 15 * 60; minute++) {
    const elevationDeg = solarPosition(date, minute / 60).elevationDeg;
    if (elevationDeg > best.elevationDeg) best = { hour: minute / 60, elevationDeg };
  }
  return best;
}

describe('solarPosition', () => {
  it('peaks near 69.8 deg at the summer solstice', () => {
    const noon = highestOf(day(2026, 6, 21));
    expect(noon.elevationDeg).toBeGreaterThan(69.5);
    expect(noon.elevationDeg).toBeLessThan(70.2);
    expect(solarPosition(day(2026, 6, 21), noon.hour).direction.y).toBeGreaterThan(0.93);
  });

  it('peaks near 23 deg at the winter solstice', () => {
    const noon = highestOf(day(2026, 12, 21));
    expect(noon.elevationDeg).toBeGreaterThan(22.5);
    expect(noon.elevationDeg).toBeLessThan(23.4);
  });

  it('puts solar noon after 12:00 on Moscow time in Sochi', () => {
    const noon = highestOf(day(2026, 3, 20));
    expect(noon.hour).toBeGreaterThan(12 + 5 / 60);
    expect(noon.hour).toBeLessThan(12 + 35 / 60);
  });

  it('rises in the east (+X) and sets in the west', () => {
    expect(solarPosition(day(2026, 6, 21), 7).direction.x).toBeGreaterThan(0);
    expect(solarPosition(day(2026, 6, 21), 18).direction.x).toBeLessThan(0);
  });

  it('stands in the south (+Z) at noon and reports azimuth in scene axes', () => {
    const p = solarPosition(day(2026, 12, 21), 12.5);
    expect(p.direction.z).toBeGreaterThan(0);
    expect(p.azimuthRad).toBeCloseTo(Math.atan2(p.direction.z, p.direction.x), 12);
    expect(Math.hypot(p.direction.x, p.direction.y, p.direction.z)).toBeCloseTo(1, 12);
  });
});

describe('skyState', () => {
  it('lights the night softly', () => {
    const s = skyState(day(2026, 12, 13), 23);
    expect(s.stars).toBe(1);
    expect(s.lamps).toBe(1);
    expect(s.exposure).toBe(2.3);
    expect(s.keyLight.y).toBeGreaterThan(0);
    for (const colour of [s.sun, s.sky, s.zenith, s.horizon, s.glow]) {
      expect(colour.every(Number.isFinite)).toBe(true);
    }
  });

  it('interpolates the twilight keyframes', () => {
    let minute = 15 * 60;
    while (solarPosition(day(2026, 12, 13), minute / 60).elevationDeg > -2) minute++;
    const s = skyState(day(2026, 12, 13), minute / 60);
    expect(s.glow[0]).toBeGreaterThan(0.6);
    expect(s.glow[0]).toBeLessThan(0.95);
    expect(s.stars).toBe(0);
    expect(s.lamps).toBeGreaterThan(0);
    expect(s.lamps).toBeLessThan(1);
  });

  it('uses the sun as key light by day with the warm Yaraltay tint', () => {
    const s = skyState(day(2026, 6, 21), 12.5);
    expect(s.keyLight.y).toBeGreaterThan(0.9);
    expect(s.sun[0]).toBeGreaterThan(s.sun[2]);
    expect(s.exposure).toBeCloseTo(1.02, 6);
    expect(s.sunDirection.y).toBeGreaterThan(0.9);
  });
});
