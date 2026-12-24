import { describe, expect, it } from 'vitest';
import { sectionLine, terrainSection } from './section';

const A = { lng: 40.2, lat: 43.68 };
// 0.09 deg of latitude is close to 10 km.
const B = { lng: 40.2, lat: 43.59 };

describe('sectionLine', () => {
  it('spaces points no more than 30 m apart and keeps both ends exact', () => {
    const { points, lengthM } = sectionLine(A, B);
    expect(points[0]).toEqual(A);
    expect(points.at(-1)).toEqual(B);
    expect(lengthM / (points.length - 1)).toBeLessThanOrEqual(30);
    expect(lengthM).toBeGreaterThan(9_900);
    expect(lengthM).toBeLessThan(10_100);
  });

  it('caps the sample count on a line across the whole region', () => {
    const { points } = sectionLine({ lng: 37, lat: 45 }, { lng: 42, lat: 42 });
    expect(points.length).toBeLessThanOrEqual(2001);
  });
});

describe('terrainSection', () => {
  const line = sectionLine(A, B);
  const heights = (at: (metres: number) => number) =>
    line.points.map((_, i) => at((i / (line.points.length - 1)) * line.lengthM));

  it('reports the exact grade of a constant slope', () => {
    const section = terrainSection(
      line,
      heights((m) => m * 0.2),
    );
    expect(section.steepest.pct).toBeCloseTo(20, 6);
    expect(section.minM).toBe(0);
    expect(section.maxM).toBeCloseTo(line.lengthM * 0.2, 6);
    expect(section.netM).toBeCloseTo(line.lengthM * 0.2, 6);
  });

  it('locates the steepest stretch', () => {
    // Flat, then a 500 m high face between 4 and 5 km, then flat.
    const section = terrainSection(
      line,
      heights((m) => 500 * Math.min(1, Math.max(0, (m - 4000) / 1000))),
    );
    expect(section.steepest.pct).toBeCloseTo(50, 0);
    expect(section.steepest.atM).toBeGreaterThan(4000);
    expect(section.steepest.atM).toBeLessThan(5000);
  });

  it('does not turn one noisy sample into a cliff', () => {
    const noisy = heights(() => 100);
    noisy[50] = 112;
    // 12 m over one 30 m step would read 40 %; over a 100 m window it is ~12 %.
    expect(terrainSection(line, noisy).steepest.pct).toBeLessThan(13);
  });

  it('survives a zero-length line', () => {
    const point = sectionLine(A, A);
    const section = terrainSection(
      point,
      point.points.map(() => 640),
    );
    expect(section.lengthM).toBe(0);
    expect(section.steepest.pct).toBe(0);
    expect(section.samples.every((s) => Number.isFinite(s.progress))).toBe(true);
  });
});
