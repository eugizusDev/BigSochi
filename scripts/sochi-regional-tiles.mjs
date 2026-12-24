// node scripts/sochi-regional-tiles.mjs out/region
// Use the very same vector-tile encoder/decoder and PMTiles reader as the web map.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ui = createRequire(new URL('../packages/ui/package.json', import.meta.url));
const map = createRequire(ui.resolve('maplibre-gl'));
const { PMTiles, zxyToTileId } = ui('pmtiles');
const { fromGeojsonVt } = map('@maplibre/vt-pbf');
const { default: Pbf } = map('pbf');
const { GeoJSONVT } = await import(pathToFileURL(map.resolve('@maplibre/geojson-vt').replace(/\.js$/, '.mjs')));
const work = process.argv[2];
const dest = new URL('../apps/web/public/map/region-v1/', import.meta.url);
const bounds = [35.85, 40.7, 43.6, 46.32];
const minZoom = 4;
const maxZoom = 10;
const extent = 8192;

function readFeatures() {
  const seen = new Set();
  const features = [];
  for (const file of readdirSync(work).filter(n => n.endsWith('.ndjson')).sort()) {
    for (const line of readFileSync(join(work, file), 'utf8').trim().split('\n')) {
      const [id, kind, value, name, x, y] = JSON.parse(line);
      if (kind === 'coastline') continue;
      const point = kind === 'place';
      const key = `${point ? 'n' : 'w'}${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (point && !/[a-zа-яё]/i.test(name)) continue;
      const geometry = point ? { type: 'Point', coordinates: [x, y] }
        : kind === 'lake' ? { type: 'Polygon', coordinates: [value] }
        : { type: 'LineString', coordinates: value };
      features.push({ type: 'Feature', properties: point ? { kind: value, name } : { kind }, geometry });
    }
  }
  console.log('OSM objects', features.length);
  return { type: 'FeatureCollection', features };
}

function collect(data) {
  const tiles = [];
  const index = new GeoJSONVT(data, { maxZoom, extent, buffer: 96, tolerance: 4, indexMaxZoom: 4 });
  const at = (z, lon, lat) => [Math.floor((lon + 180) * 2 ** z / 360),
    Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) * 2 ** (z - 1))];
  const firstZoom = new Map([['town', 6], ['village', 9], ['suburb', 10],
    ['secondary', 7], ['tertiary', 9], ['river', 7], ['lake', 6]]);
  for (let z = minZoom; z <= maxZoom; z++) {
    const [west, north] = at(z, bounds[0], bounds[3]);
    const [east, south] = at(z, bounds[2], bounds[1]);
    for (let x = west; x <= east; x++) {
      for (let y = north; y <= south; y++) {
        const tile = index.getTile(z, x, y);
        if (!tile) continue;
        const features = tile.features.filter(f => z >= (firstZoom.get(f.tags.kind) ?? minZoom));
        if (!features.length) continue;
        const raw = fromGeojsonVt({ region: { features } }, { version: 2, extent });
        tiles.push({ id: zxyToTileId(z, x, y), z, x, y, bytes: gzipSync(raw, { level: 9 }) });
      }
    }
  }
  return tiles.sort((a, b) => a.id - b.id);
}

// A single root directory suffices for this regional pack (~500 entries).
// PMTiles v3: delta-coded Hilbert ids, run lengths, byte lengths, contiguous offsets.
function pack(tiles) {
  const pbf = new Pbf();
  pbf.writeVarint(tiles.length);
  tiles.forEach((t, i) => pbf.writeVarint(t.id - (tiles[i - 1]?.id ?? 0)));
  tiles.forEach(() => pbf.writeVarint(1));
  tiles.forEach(t => pbf.writeVarint(t.bytes.length));
  tiles.forEach((_, i) => pbf.writeVarint(i === 0 ? 1 : 0));
  const directory = gzipSync(pbf.finish());
  if (directory.length + 127 > 16384) throw new Error('Regional root directory too large');
  const metadata = gzipSync(JSON.stringify({
    name: 'BigSochi / Western Caucasus', attribution: '© OpenStreetMap contributors (ODbL)',
    vector_layers: [{ id: 'region', minzoom: minZoom, maxzoom: maxZoom, fields: { name: 'String', kind: 'String' } }],
  }));
  const data = Buffer.concat(tiles.map(t => t.bytes));
  const start = 127 + directory.length + metadata.length;
  const header = Buffer.alloc(127);
  header.write('PMTiles\x03');
  [127, directory.length, 127 + directory.length, metadata.length, start, 0,
    start, data.length, tiles.length, tiles.length, tiles.length]
    .forEach((value, i) => header.writeBigUInt64LE(BigInt(value), 8 + 8 * i));
  header.set([1, 2, 2, 1, minZoom, maxZoom], 96);
  bounds.forEach((x, i) => header.writeInt32LE(Math.round(x * 1e7), 102 + 4 * i));
  header.writeUInt8(8, 118);
  header.writeInt32LE(397231090, 119);
  header.writeInt32LE(435854823, 123);
  return Buffer.concat([header, directory, metadata, data]);
}

const tiles = collect(readFeatures());
const data = pack(tiles);
const source = { getKey: () => 'region', getBytes: async (start, length) =>
  ({ data: Uint8Array.from(data.subarray(start, start + length)).buffer }) };
const reader = new PMTiles(source);
const { VectorTile } = map('@mapbox/vector-tile');
for (const { z, x, y } of tiles) {
  const tile = await reader.getZxy(z, x, y);
  const decoded = new VectorTile(new Pbf(new Uint8Array(tile.data)));
  if (!decoded.layers.region?.length) throw new Error(`Missing tile ${z}/${x}/${y}`);
}
mkdirSync(dest, { recursive: true });
writeFileSync(new URL('context.pmtiles', dest), data);
console.log('Verified', tiles.length, 'tiles, bytes', data.length);
