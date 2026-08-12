// Produce the Russian-language view of the scraped Sochi dataset.
//
// The scrape arrives in komoot's English UI language even though nearly every
// feature in it is a Russian toponym that komoot machine-translated on the way
// out. This script reverses that for the fields a Russian-speaking user
// actually reads: route titles, POI names, difficulty grades, surfaces and way
// types.
//
// English is preserved alongside (`name_en`, `title_en`) rather than replaced -
// it is the join key back to the source, and throwing it away would make every
// record unverifiable against komoot.
//
// Run: node scripts/russify-sochi-data.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  routeTitleRu,
  poiNameRu,
  placeNameRu,
  DIFFICULTY_RU,
  SURFACE_RU,
  WAYTYPE_RU,
} from './lib/sochi-ru.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PARSED = join(HERE, '..', 'data/scraped/sochi/parsed');
const read = (n) => JSON.parse(readFileSync(join(PARSED, n), 'utf8'));
const write = (n, d) => {
  writeFileSync(join(PARSED, n), JSON.stringify(d, null, 2), 'utf8');
  console.log(`  ${n}  (${(JSON.stringify(d).length / 1024).toFixed(1)} KB)`);
};

/** Hours as a Russian duration: 2.55 -> "2 ч 33 мин". */
function durationRu(hours) {
  if (typeof hours !== 'number') return null;
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} мин`;
  return m === 0 ? `${h} ч` : `${h} ч ${m} мин`;
}

const label = (map, key) => map.get(key) ?? key;

// --- Routes ----------------------------------------------------------------
const enriched = read('komoot-routes-enriched.json');

const routesRu = enriched.routes.map((r) => ({
  ...r,
  title_en: r.title,
  title: routeTitleRu(r.title),
  start: { ...r.start, name_en: r.start.name, name: placeNameRu(r.start.name) },
  difficulty_ru: label(DIFFICULTY_RU, r.difficulty ?? ''),
  duration_ru: durationRu(r.duration_h),
  pois_ru: (r.pois ?? []).map((p) => poiNameRu(p)),
  surfaces: (r.surfaces ?? []).map((s) => ({ ...s, label_ru: label(SURFACE_RU, s.type) })),
  way_types: (r.way_types ?? []).map((w) => ({ ...w, label_ru: label(WAYTYPE_RU, w.type) })),
  difficulty_detail: r.difficulty_detail
    ? {
        ...r.difficulty_detail,
        grade_ru: label(DIFFICULTY_RU, r.difficulty_detail.grade),
      }
    : null,
}));

// --- Highlights (GeoJSON) --------------------------------------------------
const hl = read('komoot-highlights.geojson');
const hlRu = {
  ...hl,
  features: hl.features.map((f) => ({
    ...f,
    properties: {
      ...f.properties,
      name_en: f.properties.name,
      // name_ru already exists on a handful from komoot's own bilingual labels;
      // the restored name is better sourced, so it wins.
      name_ru: poiNameRu(f.properties.name),
      name: poiNameRu(f.properties.name),
    },
  })),
};

// --- Tracks (GeoJSON) ------------------------------------------------------
const tracks = read('komoot-tracks.geojson');
const tracksRu = {
  ...tracks,
  features: tracks.features.map((f) => ({
    ...f,
    properties: {
      ...f.properties,
      name_en: f.properties.name,
      name: routeTitleRu(f.properties.name),
      difficulty_ru: label(DIFFICULTY_RU, f.properties.difficulty ?? ''),
    },
  })),
};

// --- Trailheads ------------------------------------------------------------
const th = read('komoot-trailheads.json');
const thRu = {
  ...th,
  trailheads: th.trailheads.map((t) => ({
    ...t,
    name_en: t.name,
    name: placeNameRu(t.name),
  })),
};

console.log('Writing Russian layers:');
write('ru/komoot-routes.ru.json', { meta: enriched.meta, count: routesRu.length, routes: routesRu });
write('ru/komoot-highlights.ru.geojson', hlRu);
write('ru/komoot-tracks.ru.geojson', tracksRu);
write('ru/komoot-trailheads.ru.json', thRu);

// --- Coverage report -------------------------------------------------------
const latin = /[A-Za-z]/;
const untranslatedTitles = routesRu.filter((r) => latin.test(r.title));
const untranslatedPois = hlRu.features.filter((f) => latin.test(f.properties.name_ru));

console.log('\nCoverage:');
console.log(`  route titles  : ${routesRu.length - untranslatedTitles.length}/${routesRu.length} fully Russian`);
console.log(`  POI names     : ${hlRu.features.length - untranslatedPois.length}/${hlRu.features.length} fully Russian`);
if (untranslatedTitles.length) {
  console.log('\n  titles still carrying latin text:');
  for (const r of untranslatedTitles) console.log(`    ${r.title}`);
}
if (untranslatedPois.length) {
  console.log('\n  POI names still carrying latin text:');
  for (const f of untranslatedPois) console.log(`    ${f.properties.name_ru}`);
}
