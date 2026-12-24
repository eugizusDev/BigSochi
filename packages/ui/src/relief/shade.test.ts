import { describe, expect, it } from 'vitest';
import { shadowTops, shadeMask, type HeightGrid } from './shade';

const RAD = Math.PI / 180;
const CELL = 30;

const grid = (width: number, height: number, at: (x: number, y: number) => number): HeightGrid => ({
  width,
  height,
  cellM: CELL,
  heights: Float32Array.from({ length: width * height }, (_, i) =>
    at(i % width, Math.floor(i / width)),
  ),
});
const sun = (azimuthDeg: number, elevationDeg: number) => ({
  azimuth: azimuthDeg * RAD,
  elevation: elevationDeg * RAD,
});
const maskOf = (g: HeightGrid, s: ReturnType<typeof sun>) => shadeMask(g, shadowTops(g, s), s);

describe('terrain shade', () => {
  it('casts a shadow of height / tan(elevation) behind a wall', () => {
    // A 300 m wall along x = 40, sun due west at 30 deg: 519.6 m of shadow.
    const wall = grid(100, 60, (x) => (x === 40 ? 300 : 0));
    const mask = maskOf(wall, sun(270, 30));
    const row = Array.from(mask.subarray(30 * 100, 31 * 100));
    const shaded = row.flatMap((v, x) => (v > 127 ? [x] : []));
    expect(shaded[0]).toBe(41);
    expect(Math.abs((shaded.at(-1)! - 40) * CELL - 300 / Math.tan(30 * RAD))).toBeLessThanOrEqual(
      CELL,
    );
    expect(shaded).toHaveLength(shaded.at(-1)! - 40);
  });

  it.each([0, 45, 90, 135, 180, 225, 270, 315, 200, 68])(
    'throws the shadow of a hill away from the sun at %i deg',
    (azimuth) => {
      const hill = grid(121, 121, (x, y) => Math.max(0, 300 - 60 * Math.hypot(x - 60, y - 60)));
      const mask = maskOf(hill, sun(azimuth, 25));
      const at = (metres: number, bearing: number) => {
        const x = Math.round(60 + (Math.sin(bearing * RAD) * metres) / CELL);
        const y = Math.round(60 - (Math.cos(bearing * RAD) * metres) / CELL);
        return mask[y * 121 + x]!;
      };
      // The tip of the shadow lies 643 m from the summit.
      expect(at(520, azimuth + 180)).toBeGreaterThan(127);
      expect(at(760, azimuth + 180)).toBe(0);
      expect(at(300, azimuth)).toBe(0);
      expect(at(520, azimuth + 90)).toBe(0);
    },
  );

  it('shades a slope only when it is steeper than the sun and faces away', () => {
    const slope = (deg: number) => grid(60, 60, (x) => x * CELL * Math.tan(deg * RAD));
    const middle = 30 * 60 + 30;
    // Rising to the east, so it faces west; the sun is in the east.
    expect(maskOf(slope(35), sun(90, 30))[middle]).toBe(255);
    expect(maskOf(slope(25), sun(90, 30))[middle]).toBe(0);
    expect(maskOf(slope(35), sun(270, 30))[middle]).toBe(0);
  });

  it('keeps a narrow peak sharp over a long distance', () => {
    const peak = grid(400, 81, (x, y) => (x === 10 && y === 40 ? 1000 : 0));
    // 11.46 km of shadow at 5 deg, 382 cells: still one ray wide at its end.
    const mask = maskOf(peak, sun(270, 5));
    expect(mask[40 * 400 + 380]).toBe(255);
    expect(mask[44 * 400 + 380]).toBe(0);
  });

  it('lets shadows in from the surroundings without a seam', () => {
    const land = (x: number, y: number) =>
      600 * Math.exp(-((x - 40) ** 2 + (y - 50) ** 2) / 120) + 40 * Math.sin(x / 9);
    const whole = grid(200, 100, land);
    const part = grid(120, 100, (x, y) => land(x + 80, y));
    const light = sun(262, 12);
    const tops = shadowTops(whole, light);
    const entry = (x: number, y: number) => {
      const at = Math.round(Math.max(0, x + 80)) + Math.round(Math.min(99, Math.max(0, y))) * 200;
      return tops[at]!;
    };
    const expected = shadeMask(whole, tops, light);
    const actual = shadeMask(part, shadowTops(part, light, entry), light);
    let differing = 0;
    for (let y = 5; y < 95; y++)
      for (let x = 0; x < 120; x++)
        if (Math.abs(actual[y * 120 + x]! - expected[y * 200 + x + 80]!) > 127) differing++;
    // A handful of cells on the very edge of a shadow may round differently.
    expect(differing).toBeLessThan(40);
    expect(actual.some((v) => v === 255)).toBe(true);
  });

  it('is entirely dark once the sun has set', () => {
    const flat = grid(8, 8, () => 0);
    expect(maskOf(flat, sun(250, -2)).every((v) => v === 255)).toBe(true);
  });
});
