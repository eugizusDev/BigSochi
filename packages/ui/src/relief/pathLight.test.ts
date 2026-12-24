import { describe, expect, it } from 'vitest';
import { createDemArchive, TILE_SIZE } from './demArchive';
import { lightStretches, pathLight } from './pathLight';

const RAD = Math.PI / 180;
const LAT = 43.66;
const M_PER_DEG = 111_195 * Math.cos(LAT * RAD);
const RIDGE_LNG = 40.2;

// A north-south ridge: 1000 m high, 1:1 slopes.
const dem = createDemArchive(async (z, x) =>
  Float32Array.from({ length: TILE_SIZE * TILE_SIZE }, (_, i) => {
    const lng = ((x + ((i % TILE_SIZE) + 0.5) / TILE_SIZE) / 2 ** z) * 360 - 180;
    return Math.max(0, 1000 - Math.abs(lng - RIDGE_LNG) * M_PER_DEG);
  }),
);
const east = (metres: number) => ({ lng: RIDGE_LNG + metres / M_PER_DEG, lat: LAT });
const sun = (azimuth: number, elevation: number) => ({
  azimuth: azimuth * RAD,
  elevation: elevation * RAD,
});

describe('pathLight', () => {
  it('finds the shadow behind a near and a far ridge', async () => {
    // 15 deg: 3732 m of shadow from the crest.
    const points = [-2000, 500, 2000, 3500, 4000, 9000].map(east);
    const low = await pathLight(
      dem,
      points,
      points.map(() => sun(270, 15)),
    );
    expect(low).toEqual(['sun', 'shade', 'shade', 'shade', 'sun', 'sun']);
    // 4 deg: 14.3 km. Far ground is read at 113 m, which blunts a knife edge by
    // up to 57 m, so the last 800 m of its shadow are not promised.
    const lower = await pathLight(dem, [east(13_400), east(14_800)], [sun(270, 4), sun(270, 4)]);
    expect(lower).toEqual(['shade', 'sun']);
  });

  it('uses the sun of the moment each point is reached', async () => {
    const here = east(2000);
    const lights = await pathLight(
      dem,
      [here, here, here],
      [sun(90, 15), sun(270, 15), sun(280, -3)],
    );
    expect(lights).toEqual(['sun', 'shade', 'dark']);
  });
});

describe('lightStretches', () => {
  it('merges neighbours and spans the whole line', () => {
    const stretches = lightStretches(['sun', 'sun', 'shade', 'shade', 'dark']);
    expect(stretches).toEqual([
      { light: 'sun', from: 0, to: 0.375 },
      { light: 'shade', from: 0.375, to: 0.875 },
      { light: 'dark', from: 0.875, to: 1 },
    ]);
  });

  it('has nothing to say about nothing', () => {
    expect(lightStretches([])).toEqual([]);
  });
});
