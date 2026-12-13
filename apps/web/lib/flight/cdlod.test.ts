import { describe, it, expect } from 'vitest';
import { morphFactor, selectPatches, TIERS, type Patch } from './cdlod.js';
import { sceneSize } from './grid.js';

const { widthKm, depthKm } = sceneSize();
const bounds = { minX: -widthKm / 2, minZ: -depthKm / 2, maxX: widthKm / 2, maxZ: depthKm / 2 };

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
const clippedArea = (p: Patch) =>
  overlap(p.x, p.x + p.sizeKm, bounds.minX, bounds.maxX) * overlap(p.z, p.z + p.sizeKm, bounds.minZ, bounds.maxZ);
const contains = (p: Patch, x: number, z: number) => x >= p.x && x <= p.x + p.sizeKm && z >= p.z && z <= p.z + p.sizeKm;

function adjacent(a: Patch, b: Patch): boolean {
  const eps = 1e-9;
  const touchX = Math.abs(a.x + a.sizeKm - b.x) < eps || Math.abs(b.x + b.sizeKm - a.x) < eps;
  const touchZ = Math.abs(a.z + a.sizeKm - b.z) < eps || Math.abs(b.z + b.sizeKm - a.z) < eps;
  return (touchX && overlap(a.z, a.z + a.sizeKm, b.z, b.z + b.sizeKm) > eps)
    || (touchZ && overlap(a.x, a.x + a.sizeKm, b.x, b.x + b.sizeKm) > eps);
}

describe('selectPatches', () => {
  it('covers bounds without overlap', () => {
    const patches = selectPatches(TIERS.high, { x: 0, z: 0, heightKm: 0.3 }, bounds);
    const area = patches.reduce((sum, p) => sum + clippedArea(p), 0);
    expect(area).toBeCloseTo(widthKm * depthKm, 6);
  });

  it('is finest near the camera', () => {
    const patches = selectPatches(TIERS.high, { x: 3.1, z: -7.4, heightKm: 0.3 }, bounds);
    const under = patches.find(p => contains(p, 3.1, -7.4));
    expect(under?.level).toBe(0);
  });

  it('is coarse when high', () => {
    const patches = selectPatches(TIERS.high, { x: 0, z: 0, heightKm: 40 }, bounds);
    expect(patches.some(p => p.level === 0)).toBe(false);
  });

  it('keeps neighbour levels within one of each other', () => {
    const cameras = [
      { x: 0, z: 0, heightKm: 0.05 }, { x: 0, z: 0, heightKm: 2 }, { x: 31.7, z: 12.2, heightKm: 0.3 },
      { x: -55, z: 40, heightKm: 0.5 }, { x: 10.3, z: -44.2, heightKm: 8 },
    ];
    for (const tier of [TIERS.high, TIERS.low]) {
      for (const camera of cameras) {
        const patches = selectPatches(tier, camera, bounds);
        for (const a of patches) {
          for (const b of patches) {
            if (adjacent(a, b)) expect(Math.abs(a.level - b.level)).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('culls outside the region', () => {
    const patches = selectPatches(TIERS.high, { x: bounds.minX, z: bounds.minZ, heightKm: 0.3 }, bounds);
    expect(patches.length).toBeGreaterThan(0);
    expect(patches.every(p => clippedArea(p) > 0)).toBe(true);
  });

  it('respects the cap and keeps the nearest', () => {
    const camera = { x: 0, z: 0, heightKm: 0.3 };
    const all = selectPatches(TIERS.high, camera, bounds);
    const capped = selectPatches({ ...TIERS.high, maxPatches: 50 }, camera, bounds);
    expect(all.length).toBeGreaterThan(50);
    expect(capped).toEqual(all.slice(0, 50));
  });

  it('honours the visibility test', () => {
    const patches = selectPatches(TIERS.high, { x: 0, z: 0, heightKm: 0.3 }, bounds, p => p.x + p.sizeKm > 0);
    expect(patches.every(p => p.x + p.sizeKm > 0)).toBe(true);
  });
});

describe('morphFactor', () => {
  it('starts at 85% of the range and completes at the range', () => {
    const s = TIERS.high.nearKm * 2 ** 3;
    expect(morphFactor(0.85 * s, 3, TIERS.high.nearKm)).toBe(0);
    expect(morphFactor(s, 3, TIERS.high.nearKm)).toBe(1);
    expect(morphFactor(0.925 * s, 3, TIERS.high.nearKm)).toBeCloseTo(0.5, 9);
  });
});

describe('TIERS', () => {
  it('satisfies the CDLOD range condition near >= 2*sqrt(2)*leaf', () => {
    for (const tier of [TIERS.high, TIERS.low]) {
      expect(tier.nearKm).toBeGreaterThanOrEqual(2 * Math.SQRT2 * tier.leafKm);
    }
  });
});
