import { describe, it, expect } from 'vitest';
import { decodeTerrarium } from './terrarium.js';

describe('decodeTerrarium', () => {
  it('decodes known pixels', () => {
    const rgba = new Uint8ClampedArray([128, 0, 0, 255, 132, 210, 192, 255]);
    const metres = decodeTerrarium(rgba, 2);
    expect(metres).toBeInstanceOf(Float32Array);
    expect(metres[0]).toBe(0);
    expect(metres[1]).toBeCloseTo(1234.75, 5);
  });
});
