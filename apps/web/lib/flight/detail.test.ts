import { describe, it, expect } from 'vitest';
import { detailTexture } from './detail.js';

const SIZE = 256;
const texel = (t: Uint8Array, x: number, y: number, c: number) => t[(y * SIZE + x) * 4 + c] ?? 0;

describe('detailTexture', () => {
  it('is deterministic', () => {
    expect(detailTexture(64)).toEqual(detailTexture(64));
  });

  it('tiles seamlessly in every channel', () => {
    const t = detailTexture(SIZE);
    for (let c = 0; c < 4; c++) {
      let wrap = 0, neighbour = 0;
      for (let y = 0; y < SIZE; y++) {
        wrap += Math.abs(texel(t, SIZE - 1, y, c) - texel(t, 0, y, c));
        for (let x = 0; x < SIZE - 1; x++) neighbour += Math.abs(texel(t, x, y, c) - texel(t, x + 1, y, c));
      }
      expect(wrap / SIZE).toBeLessThanOrEqual((2 * neighbour) / (SIZE * (SIZE - 1)));
    }
  });

  it('uses the full range of each channel', () => {
    const t = detailTexture(SIZE);
    for (let c = 0; c < 4; c++) {
      let lo = 255, hi = 0;
      for (let i = c; i < t.length; i += 4) {
        lo = Math.min(lo, t[i] ?? 0);
        hi = Math.max(hi, t[i] ?? 0);
      }
      expect(lo, `channel ${c} min`).toBeLessThan(40);
      expect(hi, `channel ${c} max`).toBeGreaterThan(215);
    }
  });
});
