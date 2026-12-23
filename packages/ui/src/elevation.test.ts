import { describe, it, expect } from 'vitest';
import {
  elevationColor,
  gradientStops,
  revealGradient,
  routeGradient,
  telemetryAtProgress,
} from './elevation';

const profile = (pairs: [number, number][]) =>
  pairs.map(([progress, elevationM], i) => ({ distanceM: i * 100, elevationM, progress }));

describe('elevationColor', () => {
  it('clamps below and above the scale', () => {
    expect(elevationColor(-50)).toBe('#0284c7');
    expect(elevationColor(99999)).toBe('#f5f7fa');
  });

  it('hits anchor colors exactly and interpolates between', () => {
    expect(elevationColor(200)).toBe('#0d9488');
    const mid = elevationColor(500); // between 200 and 800
    expect(mid).not.toBe('#0d9488');
    expect(mid).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('gradientStops', () => {
  it('falls back to a flat line for an empty profile', () => {
    expect(gradientStops([])).toEqual([
      [0, '#0284c7'],
      [1, '#0284c7'],
    ]);
  });

  it('spans 0..1 and stays strictly increasing', () => {
    const stops = gradientStops(
      profile([
        [0, 5],
        [0.4, 300],
        [0.4, 300],
        [1, 650],
      ]),
    );
    expect(stops[0]?.[0]).toBe(0);
    expect(stops[stops.length - 1]?.[0]).toBe(1);
    for (let i = 1; i < stops.length; i++) {
      expect((stops[i] as [number, string])[0]).toBeGreaterThan(
        (stops[i - 1] as [number, string])[0],
      );
    }
  });

  it('downsamples long profiles to a bounded stop count', () => {
    const long = profile(Array.from({ length: 500 }, (_, i) => [i / 499, i] as [number, number]));
    expect(gradientStops(long).length).toBeLessThanOrEqual(30);
  });
});

describe('revealGradient', () => {
  const stops: [number, string][] = [
    [0, '#0284c7'],
    [0.5, '#0d9488'],
    [1, '#f5f7fa'],
  ];

  const inputsOf = (expr: unknown[]): number[] =>
    expr.slice(3).filter((_, i) => i % 2 === 0) as number[];

  it('is fully transparent at p=0 and full at p=1', () => {
    const zero = revealGradient(stops, 0);
    expect(zero).toContain('rgba(0,0,0,0)');
    const full = revealGradient(stops, 1);
    expect(full).not.toContain('rgba(0,0,0,0)');
  });

  it('keeps interpolate inputs strictly ascending for any p', () => {
    for (const p of [0.01, 0.25, 0.5, 0.5004, 0.75, 0.999]) {
      const inputs = inputsOf(revealGradient(stops, p));
      for (let i = 1; i < inputs.length; i++) {
        expect(inputs[i]).toBeGreaterThan(inputs[i - 1] as number);
      }
    }
  });
});

describe('routeGradient', () => {
  it('produces a MapLibre interpolate expression', () => {
    const expr = routeGradient(
      profile([
        [0, 5],
        [1, 650],
      ]),
    );
    expect(expr[0]).toBe('interpolate');
    expect(expr[2]).toEqual(['line-progress']);
  });
});

describe('telemetryAtProgress', () => {
  it('returns null for an empty profile', () => {
    expect(telemetryAtProgress([], 0.5)).toBeNull();
  });

  it('interpolates elevation, distance, and slope across a climb', () => {
    const sample = telemetryAtProgress(
      profile([
        [0, 100],
        [0.5, 110],
        [1, 120],
      ]),
      0.5,
    );
    expect(sample).not.toBeNull();
    expect(sample?.elevationM).toBeCloseTo(110, 5);
    expect(sample?.distanceM).toBeCloseTo(100, 5);
    expect(sample?.slopePct).toBeCloseTo(10, 5);
  });
});
