import { describe, expect, it } from 'vitest';
import { freeFloor, obstacleField, safeHeight } from './clearance.js';

describe('low flight', () => {
  it('sweeps thin rotated roofs across a cell seam even if both endpoints are clear', () => {
    const field = obstacleField(() => .03);
    field.add(-.128, 0, .002, .05, Math.PI / 4, .081);
    const a = { x: -.133, z: 0 }, b = { x: -.123, z: 0 };
    expect(field.top(a, a, 1, 0)).toBe(-Infinity);
    expect(field.top(b, b, 1, 0)).toBe(-Infinity);
    expect(field.top(a, b, 1, 0)).toBeCloseTo(.111);
    expect(field.top(a, b, 5, 0)).toBeCloseTo(.231);
  });

  it('anticipates a tower but clears a parallel street and a rooftop behind the bird', () => {
    const flat = () => .08;
    const field = obstacleField(flat);
    field.add(.04, 0, .02, .02, 0, .09);
    const fly = (x: number, z: number) => safeHeight({ x: x - .006, z }, { x, z }, flat, field, 3, freeFloor(1));
    expect(fly(0, 0)).toBeGreaterThan(freeFloor(1));
    expect(fly(.036, 0)).toBeCloseTo(.104);
    expect(fly(0, .02)).toBe(freeFloor(1));
    expect(fly(.08, 0)).toBe(freeFloor(1));
    expect(fly(-.25, 0)).toBe(freeFloor(1));
  });

  it('keeps the expanded corner of a rotated tower across a grid boundary', () => {
    const field = obstacleField(() => 0);
    field.add(.12, 0, .01, .01, Math.PI / 4, .08);
    const p = { x: .135, z: 0 };
    expect(field.top(p, p, 1, .006)).toBeCloseTo(.08);
    expect(field.top(p, p, 1, .005)).toBe(-Infinity);
  });

  it('re-reads the live foundation after DEM fade and rounds an approaching ridge', () => {
    let slope = 0;
    const terrain = (x: number) => Math.max(0, x * slope);
    const field = obstacleField(terrain);
    const a = { x: -.004, z: 0 }, b = { x: 0, z: 0 };
    field.add(.01, 0, .02, .04, 0, .075);
    expect(field.top(a, b, 1.7)).toBeCloseTo(.075);
    slope = .8;
    expect(field.top(a, b, 1.7)).toBeCloseTo(.0886);
    expect(safeHeight(a, b, terrain, field, 1, freeFloor(1))).toBeGreaterThan(.1);
    expect(safeHeight(a, b, terrain, field, 1, .12)).toBe(.12);
  });
});
