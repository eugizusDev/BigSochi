import { describe, expect, it } from 'vitest';
import { routeSignature } from './routePlate';

const signature = (coordinates: [number, number][]) =>
  routeSignature({ geometry: { type: 'LineString', coordinates } } as Parameters<typeof routeSignature>[0]);

describe('routeSignature', () => {
  it('leaves out invisible steps but keeps both ends and the turn', () => {
    const out = Array.from({ length: 1000 }, (_, i): [number, number] => [39.7 + i * 1e-5, 43.5]);
    const back = Array.from({ length: 1000 }, (_, i): [number, number] => [39.71, 43.5 + i * 1e-6]);
    const { d, start, end } = signature([...out, ...back]);
    const dots = d.slice(1).split('L');
    expect(dots.length).toBeLessThan(300);
    expect(dots[0]).toBe(start!.map((v) => v.toFixed(1)).join(','));
    expect(dots.at(-1)).toBe(end!.map((v) => v.toFixed(1)).join(','));
    expect(Math.max(...dots.map((dot) => Number(dot.split(',')[0])))).toBeCloseTo(113, 0);
  });

  it('draws a two-point line whole', () => {
    expect(signature([[39.7, 43.5], [39.8, 43.6]]).d.match(/L/g)).toHaveLength(1);
  });
});
