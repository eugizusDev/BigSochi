// node --experimental-strip-types scripts/sochi-story.mjs <path to polet>
// Bake the four ground profiles so the home page needs no DEM download.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { airPath, elevation } from '../apps/web/lib/airway.ts';
import { itinerary } from '../apps/web/components/landing/stops.ts';

const source = process.argv[2];
const [meta, raw] = await Promise.all(['terrain.json', 'terrain.i16'].map(name =>
  readFile(join(source, name))));
const grid = JSON.parse(meta);
if (raw.byteLength !== grid.cols * grid.rows * 2) throw new Error('Unexpected SRTM dimensions');
const heights = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
const profiles = [0, 1, 2, 3].map(mask => {
  const { coordinates } = airPath(itinerary(Boolean(mask & 1), Boolean(mask & 2)));
  return coordinates.map(p => Math.round(elevation(grid, heights, p)));
});
const target = new URL('../apps/web/components/landing/profiles.json', import.meta.url);
await writeFile(target, `[\n  ${profiles.map(p => JSON.stringify(p)).join(',\n  ')}\n]\n`);
