// Joins data/development-plans/*.json (footprints in metres traced from project
// documents) with their OpenStreetMap surroundings and the relief from
// dem.pmtiles, for the 3D tour.
//   node scripts/build-development-plans.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { halfOf, METRES_PER_DEGREE, reachOf, signedArea } from './lib/planGeometry.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { PMTiles } = createRequire(path.join(root, 'packages/ui/package.json'))('pmtiles');
const sharp = createRequire(
  createRequire(path.join(root, 'apps/web/package.json')).resolve('next/package.json'),
)('sharp');

const LEVELS = ['documented', 'siteplan', 'schematic'];
const ZOOM = 12;
const CELLS = 40; // terrain cells along a side

const archive = readFileSync(path.join(root, 'apps/web/public/map/relief-v1/dem.pmtiles'));
const dem = new PMTiles({
  getKey: () => 'dem',
  getBytes: async (offset, length) => ({
    data: archive.buffer.slice(archive.byteOffset + offset, archive.byteOffset + offset + length),
  }),
});

const tiles = new Map();
async function tile(x, y) {
  const key = `${x}/${y}`;
  if (!tiles.has(key)) {
    const found = await dem.getZxy(ZOOM, x, y);
    if (!found) throw new Error(`No relief tile ${ZOOM}/${key}`);
    tiles.set(key, await sharp(Buffer.from(found.data)).removeAlpha().raw().toBuffer({ resolveWithObject: true }));
  }
  return tiles.get(key);
}

async function pixelHeight(px, py, size) {
  const { data, info } = await tile(Math.floor(px / size), Math.floor(py / size));
  const i = ((py % size) * info.width + (px % size)) * 3;
  return data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
}

async function heightAt(lng, lat) {
  const size = (await tile(...tileOf(lng, lat))).info.width;
  const [fx, fy] = worldOf(lng, lat).map((v) => v * size - 0.5);
  const [x, y] = [Math.floor(fx), Math.floor(fy)];
  const [u, v] = [fx - x, fy - y];
  const [a, b, c, d] = await Promise.all(
    [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].map(([px, py]) => pixelHeight(px, py, size)),
  );
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function worldOf(lng, lat) {
  const n = 2 ** ZOOM;
  const s = Math.asinh(Math.tan((lat * Math.PI) / 180));
  return [((lng + 180) / 360) * n, ((1 - s / Math.PI) / 2) * n];
}
const tileOf = (lng, lat) => worldOf(lng, lat).map(Math.floor);

function cleanRing(ring, where) {
  if (!Array.isArray(ring) || ring.length < 3) throw new Error(`${where}: a ring needs 3 points`);
  const out = ring.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  if (Math.abs(signedArea(out)) < 8) throw new Error(`${where}: footprint is empty`);
  return signedArea(out) > 0 ? out : out.reverse();
}

function cleanBuilding(b, slug) {
  const where = `${slug}/${b.id}`;
  if (!(b.floors >= 1 && b.floors <= 40)) throw new Error(`${where}: storeys ${b.floors}`);
  const sections = b.parts?.length ? b.parts : [{ floors: b.floors, footprint: b.footprint }];
  return {
    id: String(b.id),
    kind: b.kind,
    sections: sections.map((s) => ({ floors: s.floors, footprint: cleanRing(s.footprint, where) })),
  };
}

async function terrain({ lat, lng }, half) {
  const step = (half * 2) / CELLS;
  const heights = [];
  for (let row = 0; row <= CELLS; row++) {
    for (let col = 0; col <= CELLS; col++) {
      const north = half - row * step;
      const east = col * step - half;
      heights.push(await heightAt(
        lng + east / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180)),
        lat + north / METRES_PER_DEGREE,
      ));
    }
  }
  const datum = await heightAt(lng, lat);
  return { half, cells: CELLS, seaLevel: Math.round(-datum * 10) / 10, heights: heights.map((h) => Math.round((h - datum) * 10) / 10) };
}

function surroundingsOf(file) {
  const source = path.join(root, 'data/development-surroundings', file);
  if (!existsSync(source)) throw new Error(`${file}: run fetch-development-surroundings.mjs first`);
  const { buildings, lines } = JSON.parse(readFileSync(source, 'utf8'));
  return {
    buildings: buildings
      .filter((b) => Math.abs(signedArea(b.footprint)) >= 20)
      .map((b) => ({ floors: b.floors, footprint: cleanRing(b.footprint, file) })),
    lines,
  };
}

const folder = path.join(root, 'data/development-plans');
const levels = {};
const plans = {};
const documents = {};
for (const file of readdirSync(folder).filter((f) => f.endsWith('.json')).sort()) {
  const src = JSON.parse(readFileSync(path.join(folder, file), 'utf8'));
  if (!LEVELS.includes(src.level)) throw new Error(`${file}: unknown level`);
  levels[src.slug] = src.level;
  if (src.documents?.length) documents[src.slug] = src.documents.map(({ title, url }) => ({ label: title, url }));
  if (src.level === 'schematic') continue;
  const buildings = src.buildings.map((b) => cleanBuilding(b, src.slug));
  const reach = reachOf(src.buildings);
  plans[src.slug] = {
    origin: { lat: src.origin.lat, lng: src.origin.lng },
    reach: Math.round(reach),
    buildings,
    features: (src.features ?? []).map((f) => ({ kind: f.kind, footprint: cleanRing(f.footprint, `${src.slug}/${f.kind}`) })),
    surroundings: surroundingsOf(file),
    facade: {
      base: src.facade.base, accent: src.facade.accent, glass: src.facade.glass,
      roof: src.facade.roof, roofColor: src.facade.roofColor, pattern: src.facade.pattern,
    },
    terrain: await terrain(src.origin, halfOf(reach)),
  };
}

const write = (name, value) => writeFileSync(path.join(root, 'apps/web/lib', name), `${JSON.stringify(value)}\n`);
// One file per development: a visitor downloads only the model they open.
const plansDir = path.join(root, 'apps/web/lib/development-plans');
rmSync(plansDir, { recursive: true, force: true });
mkdirSync(plansDir, { recursive: true });
for (const [slug, plan] of Object.entries(plans)) write(`development-plans/${slug}.json`, plan);
write('developmentDocuments.generated.json', documents);
write('developmentModelLevels.generated.json', levels);
console.log(`${Object.keys(plans).length} plans, ${Object.keys(levels).length} levels`);
