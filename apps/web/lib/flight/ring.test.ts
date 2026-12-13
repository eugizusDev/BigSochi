import { describe, it, expect } from 'vitest';
import { FINE } from './grid.js';
import { ringSlot, wantedTiles } from './ring.js';

const allTiles = new Set<string>();
for (let ty = 0; ty < FINE.tilesY; ty++) {
  for (let tx = 0; tx < FINE.tilesX; tx++) allTiles.add(`${tx},${ty}`);
}

describe('ringSlot', () => {
  it('wraps negatives', () => {
    expect(ringSlot(-1, 0, 8)).toBe(7);
    expect(ringSlot(0, -1, 8)).toBe(56);
    expect(ringSlot(9, 10, 8)).toBe(2 * 8 + 1);
  });
});

describe('wantedTiles', () => {
  it('window is centred and filtered', () => {
    const tiles = wantedTiles({ tx: 7, ty: 6 }, 8, allTiles);
    expect(tiles).toHaveLength(64);
    expect(tiles[0]).toEqual({ tx: 7, ty: 6 });
    expect(Math.min(...tiles.map(t => t.tx))).toBe(3);
    expect(Math.max(...tiles.map(t => t.tx))).toBe(10);
    // Slots are a bijection inside one window: no two wanted tiles collide.
    expect(new Set(tiles.map(t => ringSlot(t.tx, t.ty, 8))).size).toBe(64);
  });

  it('stays inside the grid at its edge', () => {
    const tiles = wantedTiles({ tx: 0, ty: 0 }, 8, allTiles);
    expect(tiles).toHaveLength(16);
    expect(tiles.every(t => t.tx >= 0 && t.ty >= 0)).toBe(true);
    expect(new Set(tiles.map(t => `${t.tx},${t.ty}`)).size).toBe(16);
  });

  it('skips tiles that do not exist (open sea)', () => {
    const land = new Set(['7,6', '8,6']);
    expect(wantedTiles({ tx: 7, ty: 6 }, 8, land)).toEqual([{ tx: 7, ty: 6 }, { tx: 8, ty: 6 }]);
  });
});
