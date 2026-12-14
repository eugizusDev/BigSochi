import { describe, expect, it } from 'vitest';
import { crosses, legRibbon, segment, skylinePitch } from './guidance.js';

describe('beacon guidance', () => {
  it('keeps the summit visible on an uphill approach and trims level when flying away', () => {
    const slope = (x: number) => Math.max(0, 1 - Math.abs(x - 1));
    const fov = .64;
    const sight = (heading: number, scale: number) =>
      skylinePitch(slope, 0, 0, .2, heading, scale, fov, -.08);
    for (const scale of [1, 1.7]) {
      const pitch = sight(Math.PI / 2, scale);
      expect(pitch).toBeLessThan(Math.atan(scale - .2));
      expect(pitch + fov / 2).toBeGreaterThan(Math.atan(scale - .2));
      expect(sight(-Math.PI / 2, scale)).toBe(-.08);
    }
  });

  it('retains the ridge below an elevated ring when the eagle gets close', () => {
    const height = (x: number) => .18 * x;
    for (const fov of [.64, .98]) {
      const pitch = skylinePitch(height, 0, 0, 0, Math.PI / 2, 1, fov, -.08, { angle: .85, weight: 1 });
      expect(pitch).toBeGreaterThan(Math.atan(.18));
      expect(pitch - fov * .25).toBeLessThan(Math.atan(.18));
      const clear = skylinePitch(height, 0, 0, 0, Math.PI / 2, 1, fov, -.08);
      expect(skylinePitch(height, 0, 0, 0, Math.PI / 2, 1, fov, -.08,
        { angle: .85, weight: 0 })).toBe(clear);
    }
  });

  it('clears the ridge and passes through the ring even on an exaggerated descent', () => {
    const path = Array.from({ length: 41 }, (_, i) => ({ x: i / 10, z: 2, at: i / 10 }));
    const ground = (x: number) => .4 + Math.max(0, 1 - Math.abs(x - 3.3));
    for (const scale of [1, 1.7, 5]) {
      const ribbon = legRibbon(path, ground, scale, .96);
      for (const [i, p] of path.entries()) {
        expect(ribbon[i * 3 + 1]).toBeGreaterThan(ground(p.x) * scale + .12);
      }
      expect(ribbon.at(-2)).toBeCloseTo(ground(4) * scale + .96, 5);
    }
  });

  it('excludes a crossing without hiding labels beside a diagonal', () => {
    const line = [segment(-100, -100, 200, 200)];
    expect(crosses(line, 60, 67, 8, 3)).toBe(true);
    expect(crosses(line, 60, 75, 8, 3)).toBe(false);
    expect(crosses(line, 220, 220, 8, 3)).toBe(false);
  });
});
