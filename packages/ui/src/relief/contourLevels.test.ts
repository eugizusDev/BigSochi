import { describe, expect, it } from 'vitest';
import { contourLevels } from './contourLevels';

describe('contourLevels', () => {
  it('gets denser towards the ground', () => {
    expect(contourLevels(10)).toEqual([200, 1000]);
    expect(contourLevels(11)).toEqual([100, 500]);
    expect(contourLevels(13)).toEqual([50, 250]);
    expect(contourLevels(15)).toEqual([20, 100]);
  });

  it('labels only multiples of the minor step', () => {
    for (let z = 8; z < 17; z++) {
      const [minor, major] = contourLevels(z);
      expect(major % minor).toBe(0);
    }
  });
});
