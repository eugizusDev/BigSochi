import { describe, expect, it } from 'vitest';
import { createDemArchive, TILE_SIZE } from './demArchive';
import {
  cornersOf,
  createGridReader,
  knownGround,
  shadePicture,
  sunwardTiles,
  viewTiles,
} from './shadeGrid';

const RAD = Math.PI / 180;
const VIEW = { west: 40.15, south: 43.62, east: 40.3, north: 43.7 };
const count = (r: ReturnType<typeof viewTiles>) => (r.east - r.west + 1) * (r.south - r.north + 1);

describe('viewTiles', () => {
  it('covers the view with fine tiles within the budget', () => {
    const range = viewTiles(VIEW, 13);
    expect(range.z).toBe(12);
    expect(count(range)).toBeLessThanOrEqual(12);
    const [nw, , se] = cornersOf(range);
    expect(nw.lng).toBeLessThanOrEqual(VIEW.west);
    expect(nw.lat).toBeGreaterThanOrEqual(VIEW.north);
    expect(se.lng).toBeGreaterThanOrEqual(VIEW.east);
    expect(se.lat).toBeLessThanOrEqual(VIEW.south);
  });

  it('gives up detail rather than the budget on a wide view', () => {
    const range = viewTiles({ west: 38, south: 42.8, east: 41.6, north: 44.6 }, 9.4);
    expect(range.z).toBeLessThan(11);
    expect(count(range)).toBeLessThanOrEqual(12);
  });
});

describe('knownGround', () => {
  const everywhere = { west: -180, south: -85, east: 180, north: 85 };

  it('keeps a view inside the heights and cuts a tilted one at its reach', () => {
    expect(knownGround(VIEW, everywhere)).toEqual(VIEW);
    expect(knownGround({ ...VIEW, north: 60 }, { ...VIEW, north: 44 })?.north).toBe(44);
  });

  it('has nothing for a view beyond the heights', () => {
    expect(knownGround({ west: 44, south: 43, east: 45, north: 44 }, everywhere)).toBeNull();
  });
});

describe('sunwardTiles', () => {
  it('reaches towards a low sun and not away from it', () => {
    const view = viewTiles(VIEW, 13);
    const reach = sunwardTiles(view, { azimuth: 225 * RAD, elevation: 5 * RAD });
    expect(reach.z).toBe(10);
    expect(reach.west).toBeLessThan(Math.floor(view.west / 4));
    expect(reach.south).toBeGreaterThan(Math.floor(view.south / 4));
    expect(reach.north).toBe(Math.floor(view.north / 4));
  });
});

describe('shadePicture', () => {
  // One ridge of 2000 m running north-south, 10 km west of the view.
  const world = 2 ** 12 * TILE_SIZE;
  const view = viewTiles(VIEW, 13);
  const cellM = (40_075_016.7 * Math.cos(43.66 * RAD)) / world;
  const ridgeAt = view.west * TILE_SIZE - 10_000 / cellM;
  const dem = createDemArchive(async (z, x) => {
    const scale = 2 ** (12 - z);
    return Float32Array.from({ length: TILE_SIZE * TILE_SIZE }, (_, i) => {
      const px = (x * TILE_SIZE + (i % TILE_SIZE) + 0.5) * scale - 0.5;
      return Math.max(0, 2000 - Math.abs(px - ridgeAt) * cellM);
    });
  });
  const read = createGridReader(dem);
  const always = () => true;

  it('is darkened by a ridge that is outside the view', async () => {
    // At 10 deg the shadow is 11.3 km long, so it covers the first 1.3 km.
    const sun = { azimuth: 270 * RAD, elevation: 10 * RAD };
    const picture = await shadePicture(read, view, sun, always);
    const row = picture!.mask.subarray(300 * picture!.width, 301 * picture!.width);
    const length = row.findIndex((v) => v < 128) * cellM;
    const exact = 2000 / Math.tan(10 * RAD) - 10_000;
    // The 113 m cells of the coarse grid blunt this knife edge by up to 28 m,
    // which shortens the shadow: never the other way round.
    expect(length).toBeLessThan(exact + cellM);
    expect(length).toBeGreaterThan(exact - 28 / Math.tan(10 * RAD) - cellM);
  });

  it('is clear when the sun shines from the other side', async () => {
    const sun = { azimuth: 90 * RAD, elevation: 10 * RAD };
    const picture = await shadePicture(read, view, sun, always);
    expect(picture!.mask.every((v) => v === 0)).toBe(true);
  });

  it('stops when the answer is stale', async () => {
    const sun = { azimuth: 90 * RAD, elevation: 10 * RAD };
    expect(await shadePicture(read, view, sun, () => false)).toBeNull();
  });
});
