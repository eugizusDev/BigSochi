// Neighbouring buildings, roads and rivers around each traced development, from
// OpenStreetMap (ODbL). Existing files are kept: delete one to refresh it.
//   node scripts/fetch-development-surroundings.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { centre, halfOf, insideRing, METRES_PER_DEGREE, reachOf, toLocal } from './lib/planGeometry.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plansDir = path.join(root, 'data/development-plans');
const outDir = path.join(root, 'data/development-surroundings');
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const ROADS = {
  trunk: 14, primary: 12, secondary: 10, tertiary: 8, trunk_link: 7, primary_link: 7,
  unclassified: 6, residential: 6, living_street: 6, pedestrian: 5, service: 3.5,
};
const RIVERS = { river: 14, stream: 3 };

async function overpass({ lat, lng }, half) {
  const [dLat, dLng] = [half / METRES_PER_DEGREE, half / METRES_PER_DEGREE / Math.cos((lat * Math.PI) / 180)];
  const box = [lat - dLat, lng - dLng, lat + dLat, lng + dLng].map((v) => v.toFixed(5)).join(',');
  const query = `[out:json][timeout:20];(way(${box})[building];way(${box})[highway~"^(${Object.keys(ROADS).join('|')})$"];way(${box})[waterway~"^(river|stream)$"];);out tags geom;`;
  const response = await fetch(OVERPASS, {
    method: 'POST',
    headers: { 'User-Agent': 'BuildingFootprintCheck/1.0' },
    body: new URLSearchParams({ data: query }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`Overpass ${response.status}`);
  return (await response.json()).elements;
}

const storeysOf = ({ building, 'building:levels': levels }) =>
  Math.min(40, Math.round(Number(levels)) || (/house|detached|garage|shed|kiosk/.test(building) ? 1 : 2));

function surroundings(elements, plan, half) {
  const local = toLocal(plan.origin);
  const own = plan.buildings.map((b) => b.footprint);
  const isOwn = (ring) =>
    own.some((o) => insideRing(o, ...centre(ring)) || insideRing(ring, ...centre(o)) || ring.some((p) => insideRing(o, ...p)));
  const near = ([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < half - 2;

  const buildings = [];
  const lines = [];
  for (const { tags, geometry } of elements) {
    const points = geometry.map(local);
    if (tags.building) {
      const ring = points.slice(0, -1);
      // An unfinished neighbour may be ours under an outdated outline: leave it out.
      if (ring.length < 3 || tags.building === 'construction' || !ring.every(near) || isOwn(ring)) continue;
      buildings.push({ floors: storeysOf(tags), footprint: ring });
    } else if (tags.tunnel !== 'yes') {
      const water = tags.waterway in RIVERS;
      lines.push({ kind: water ? 'river' : 'road', width: water ? RIVERS[tags.waterway] : ROADS[tags.highway], points });
    }
  }
  return { source: 'OpenStreetMap contributors, ODbL', buildings, lines };
}

mkdirSync(outDir, { recursive: true });
let missing = 0;
for (const file of readdirSync(plansDir).filter((f) => f.endsWith('.json')).sort()) {
  const target = path.join(outDir, file);
  const plan = JSON.parse(readFileSync(path.join(plansDir, file), 'utf8'));
  if (plan.level === 'schematic' || existsSync(target)) continue;
  const half = halfOf(reachOf(plan.buildings));
  try {
    const found = surroundings(await overpass(plan.origin, half), plan, half);
    writeFileSync(target, `${JSON.stringify(found)}\n`);
    console.log(`${plan.slug}: ${found.buildings.length} buildings, ${found.lines.length} lines`);
  } catch (error) {
    missing += 1;
    console.error(`${plan.slug}: ${error.message}; run again to retry`);
  }
}
process.exitCode = missing ? 1 : 0;
