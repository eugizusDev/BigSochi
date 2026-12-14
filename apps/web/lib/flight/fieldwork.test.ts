import { describe, expect, it } from 'vitest';
import { spatialIndex, surveyed, surveySide } from './fieldwork.js';
import { project } from './range.js';

describe('Caucasus survey', () => {
  it('unions repeated flight strips, preserves distant islands and restores the map mask', () => {
    const area = surveyed();
    const coast = project(39.72, 43.59), summit = project(42.439, 43.355);
    area.reveal(coast, 3);
    const first = area.count;
    expect(first).toBeGreaterThan(22);
    area.reveal(coast, 3);
    expect(area.count).toBe(first);
    area.reveal(summit, 12);
    const copy = surveyed(area.encode());
    expect(copy.count).toBe(area.count);
    expect(copy.count).toBeGreaterThan(first + 400);
    const pixels = new Uint8ClampedArray(4 * surveySide ** 2);
    copy.paint(pixels);
    const fog = ({ x, z }: typeof coast) => pixels[3 + 4 *
      ((Math.floor(z) + surveySide / 2) * surveySide + Math.floor(x) + surveySide / 2)];
    expect(fog(coast)).toBe(0);
    expect(fog(summit)).toBe(0);
    expect(fog(project(41, 43.45))).toBeGreaterThan(0);
    copy.reveal(project(47, 43), 3);
    expect(copy.count).toBe(area.count);
  });

  it('finds distinct identically named places across negative and positive bucket edges', () => {
    const a = { name: 'Мост', x: -5.1, z: .1 }, b = { name: 'Мост', x: -4.7, z: -.2 };
    const nearby = spatialIndex([a, b, { name: 'Мост', x: -4.2, z: .8 }]);
    expect(new Set(nearby({ x: -5, z: 0 }, .82))).toEqual(new Set([a, b]));
  });
});
