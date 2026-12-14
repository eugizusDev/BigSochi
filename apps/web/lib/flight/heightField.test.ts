import { describe, it, expect } from 'vitest';
import { COARSE, FINE, sceneSize } from './grid.js';
import { createHeightField } from './heightField.js';

const { widthKm, depthKm } = sceneSize();
const coarse = (metres: number) => new Int16Array(COARSE.cols * COARSE.rows).fill(metres);
const tile = (metres: number) => new Float32Array(FINE.tile * FINE.tile).fill(metres);
// Scene position of a fine-grid sample (columns west->east, rows north->south).
const at = (fx: number, fy: number) => ({
  x: (fx / (FINE.cols - 1) - 0.5) * widthKm,
  z: (fy / (FINE.rows - 1) - 0.5) * depthKm,
});

describe('createHeightField', () => {
  it('falls back to coarse without tiles', () => {
    const field = createHeightField(coarse(500));
    const points: Array<[number, number]> = [
      [0, 0], [-widthKm / 2, -depthKm / 2], [widthKm / 2, depthKm / 2], [widthKm / 2, -depthKm / 2],
    ];
    for (const [x, z] of points) {
      expect(field.heightKm(x, z)).toBeCloseTo(0.5, 9);
    }
  });

  it('uses resident fine tile', () => {
    const field = createHeightField(coarse(500));
    field.setTile(5, 5, tile(800));
    field.setWeight(5, 5, 1);
    const p = at(5 * 256 + 128.25, 5 * 256 + 128.75);
    expect(field.heightKm(p.x, p.z)).toBeCloseTo(0.8, 9);
  });

  it('blends by weight', () => {
    const field = createHeightField(coarse(500));
    field.setTile(5, 5, tile(800));
    field.setWeight(5, 5, 0.5);
    const p = at(5 * 256 + 100, 5 * 256 + 100);
    expect(field.heightKm(p.x, p.z)).toBeCloseTo(0.65, 9);
  });

  it('has no spike at a missing neighbour', () => {
    const field = createHeightField(coarse(500));
    field.setTile(5, 5, tile(800));
    field.setWeight(5, 5, 1);
    // Halfway between the last column of tile 5 and the first of absent tile 6.
    const p = at(6 * 256 - 0.5, 5 * 256 + 64);
    const h = field.heightKm(p.x, p.z);
    expect(Number.isFinite(h)).toBe(true);
    expect(h).toBeGreaterThanOrEqual(0.5);
    expect(h).toBeLessThanOrEqual(0.8);
    expect(h).toBeCloseTo(0.65, 9);
  });

  it('returns to coarse when a tile is dropped', () => {
    const field = createHeightField(coarse(500));
    field.setTile(5, 5, tile(800));
    field.setWeight(5, 5, 1);
    field.dropTile(5, 5);
    const p = at(5 * 256 + 100, 5 * 256 + 100);
    expect(field.heightKm(p.x, p.z)).toBeCloseTo(0.5, 9);
  });

  it('is exaggeration-free', () => {
    const field = createHeightField(coarse(1234));
    expect(field.heightKm.length).toBe(2);
    expect(field.heightKm(1, -2)).toBeCloseTo(1.234, 9);
  });

  it('keeps the fine fast path equivalent to the fade and boundary path', () => {
    const survey = { cols: 12, rows: 12, tile: 4, stepX: 2, stepY: 2,
      x: 0, z: 0, dx: 1, dz: 1, blendSamples: 1 };
    const field = createHeightField(Float32Array.from({ length: 36 }, (_, i) => 100 + i * 7), survey);
    for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx < 3; tx++) {
      field.setTile(tx, ty, Float32Array.from({ length: 16 }, (_, i) => 200 + tx * 40 + ty * 30 + i * 13));
      field.setWeight(tx, ty, 1);
    }
    // Sample interior, seams, corners, outside the survey, and the ring fade.
    field.setFocus(5.5, 5.5, 7);
    for (const [x, y] of [[5.25, 5.75], [3.99, 5.2], [4, 4], [7.6, 8.3], [0, 0], [11, 11], [-1, 5]]) {
      const exact = field.heightKm(x!, y!);
      // An almost fully resident tile forces the original, slower per-tap path.
      for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx < 3; tx++) field.setWeight(tx, ty, .999999);
      expect(field.heightKm(x!, y!)).toBeCloseTo(exact, 5);
      for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx < 3; tx++) field.setWeight(tx, ty, 1);
    }
    field.dropTile(2, 1);
    expect(field.heightKm(7.5, 5.5)).toBeGreaterThan(0);
  });
});
