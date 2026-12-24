import { describe, expect, it, vi } from 'vitest';
import { createDemArchive, TILE_SIZE, type TileReader } from './demArchive';

// Heights are a plane in Mercator pixels, so bilinear sampling must reproduce it
// exactly, across tile seams too.
const plane = (px: number, py: number) => 500 + px * 0.25 - py * 0.125;
const N12 = 2 ** 12 * TILE_SIZE;
const originX = Math.floor(((40.2 + 180) / 360) * 2 ** 12);
const originY = 1493;

function reader(has: (z: number, x: number, y: number) => boolean): TileReader {
  return vi.fn(async (z: number, x: number, y: number) => {
    if (!has(z, x, y)) return null;
    const scale = 2 ** (12 - z);
    const tile = new Float32Array(TILE_SIZE * TILE_SIZE);
    for (let j = 0; j < TILE_SIZE; j++) {
      for (let i = 0; i < TILE_SIZE; i++) {
        const px = (x * TILE_SIZE + i + 0.5) * scale - originX * TILE_SIZE;
        const py = (y * TILE_SIZE + j + 0.5) * scale - originY * TILE_SIZE;
        tile[j * TILE_SIZE + i] = plane(px, py);
      }
    }
    return tile;
  });
}

const at = (px: number, py: number) => {
  const x = (originX * TILE_SIZE + px) / N12;
  const y = (originY * TILE_SIZE + py) / N12;
  return {
    lng: x * 360 - 180,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI,
  };
};

describe('createDemArchive', () => {
  it('samples bilinearly inside a tile and across its seams', async () => {
    const dem = createDemArchive(reader(() => true));
    const points = [
      [40.3, 77.9],
      [255.9, 100],
      [256.1, 100],
      [120, 255.8],
      [256, 256],
    ] as const;
    const heights = await dem.sample(
      points.map(([x, y]) => at(x, y)),
      12,
    );
    points.forEach(([x, y], i) => expect(heights[i]).toBeCloseTo(plane(x, y), 2));
  });

  it('upsamples a missing tile from its nearest ancestor', async () => {
    const dem = createDemArchive(reader((z) => z === 9));
    const [height] = await dem.sample([at(130, 130)], 12);
    expect(height).toBeCloseTo(plane(130, 130), 1);
  });

  it('treats a place with no data at any zoom as sea level', async () => {
    const dem = createDemArchive(reader(() => false));
    expect(await dem.sample([at(10, 10)], 12)).toEqual([0]);
  });

  it('reads each tile once, even for concurrent requests', async () => {
    const read = reader(() => true);
    const dem = createDemArchive(read);
    await Promise.all([dem.sample([at(20, 20)], 12), dem.sample([at(30, 30)], 12)]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('forgets a failed read so a later attempt can succeed', async () => {
    let calls = 0;
    const ok = reader(() => true);
    const dem = createDemArchive(async (z, x, y) => {
      if (++calls === 1) throw new Error('offline');
      return ok(z, x, y);
    });
    await expect(dem.sample([at(20, 20)], 12)).rejects.toThrow('offline');
    expect((await dem.sample([at(20, 20)], 12))[0]).toBeCloseTo(plane(20, 20), 2);
  });
});
