// Cross-check the 104 scraped Komoot tracks against our own GraphHopper graph.
//
// The question this answers is not "is the scrape correct" - it is "can our
// route planner actually route the trails people really walk here?" Each track
// is a GPS-recorded path that exists on the ground. If GraphHopper cannot
// reproduce it, our graph is missing that trail, and the planner will quietly
// send a user around it.
//
// Method: resample each track down to a handful of via-points, ask GraphHopper
// for a foot route through them, then compare length and shape.
//
// Loops need via-points, not just endpoints: a loop starts and ends at the same
// node, so a two-point request returns a zero-length path and every route would
// score as a perfect match.
//
// Run: node scripts/verify-tracks-graphhopper.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const TRACKS = join(ROOT, 'data/scraped/sochi/parsed/komoot-tracks.geojson');
const OUT = join(ROOT, 'data/scraped/sochi/parsed/graphhopper-coverage.json');

const GH = process.env.GRAPHHOPPER_URL ?? 'http://localhost:8989';
const PROFILE = 'foot';
const VIA_POINTS = 5;
const COMPARE_SAMPLES = 120;

// Classification thresholds, chosen against what each band means physically:
//   <= 15 % length error and <= 60 m mean offset - GraphHopper found the same
//        trail; the residual is node placement and resampling.
//   <= 40 % - it found A path near the track but not the same one; usually one
//        missing link forcing a local detour.
//   above  - the trail is effectively absent from the graph.
const MATCH_LENGTH_TOLERANCE = 0.15;
const MATCH_OFFSET_M = 60;
const NEAR_LENGTH_TOLERANCE = 0.4;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function haversineM(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Evenly spaced picks by index, always including first and last. */
function resample(coords, n) {
  if (coords.length <= n) return coords;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    out.push(coords[Math.round((i * (coords.length - 1)) / (n - 1))]);
  }
  return out;
}

/**
 * Mean and max distance from each point of `path` to the nearest point of
 * `reference` - a directed, sampled Hausdorff.
 *
 * Mean is the headline number rather than max because a single spike (one
 * point snapped to a parallel road at a junction) should not condemn an
 * otherwise identical route; max is kept alongside to expose those spikes.
 */
function offsetStats(path, reference) {
  const a = resample(path, COMPARE_SAMPLES);
  const b = resample(reference, COMPARE_SAMPLES);
  let sum = 0;
  let max = 0;
  for (const p of a) {
    let best = Infinity;
    for (const q of b) {
      const d = haversineM(p, q);
      if (d < best) best = d;
    }
    sum += best;
    if (best > max) max = best;
  }
  return { mean: Math.round(sum / a.length), max: Math.round(max) };
}

async function routeThrough(points) {
  const params = new URLSearchParams({
    profile: PROFILE,
    points_encoded: 'false',
    instructions: 'false',
    calc_points: 'true',
  });
  for (const [lng, lat] of points) params.append('point', `${lat},${lng}`);

  const res = await fetch(`${GH}/route?${params}`);
  const body = await res.json();
  if (!res.ok || !body.paths?.length) {
    return { error: body.message ?? `HTTP ${res.status}` };
  }
  return { path: body.paths[0] };
}

const geo = JSON.parse(readFileSync(TRACKS, 'utf8'));
console.log(`Checking ${geo.features.length} tracks against GraphHopper at ${GH}`);
console.log(`Profile: ${PROFILE}, via-points per track: ${VIA_POINTS}\n`);

const results = [];
for (const [i, f] of geo.features.entries()) {
  const coords = f.geometry.coordinates;
  const props = f.properties;
  const via = resample(coords, VIA_POINTS).map(([lng, lat]) => [lng, lat]);

  const { path, error } = await routeThrough(via);
  process.stdout.write(`\r  [${i + 1}/${geo.features.length}] ${props.id}          `);

  if (error) {
    results.push({
      id: props.id,
      name: props.name,
      komoot_distance_m: props.distance_m,
      verdict: 'unroutable',
      error,
    });
    continue;
  }

  const ghCoords = path.points.coordinates.map((c) => [c[0], c[1]]);
  const ghDistance = path.distance;
  const komootDistance = props.distance_m ?? 0;
  const lengthError = komootDistance > 0 ? (ghDistance - komootDistance) / komootDistance : null;
  const offset = offsetStats(ghCoords, coords);

  let verdict;
  const absErr = lengthError === null ? Infinity : Math.abs(lengthError);
  if (absErr <= MATCH_LENGTH_TOLERANCE && offset.mean <= MATCH_OFFSET_M) verdict = 'match';
  else if (absErr <= NEAR_LENGTH_TOLERANCE) verdict = 'near';
  else verdict = 'detour';

  results.push({
    id: props.id,
    name: props.name,
    difficulty: props.difficulty,
    komoot_distance_m: Math.round(komootDistance),
    graphhopper_distance_m: Math.round(ghDistance),
    length_error_pct: lengthError === null ? null : Number((lengthError * 100).toFixed(1)),
    offset_mean_m: offset.mean,
    offset_max_m: offset.max,
    verdict,
  });

  // The engine is a local container with no rate limit, but a small gap keeps
  // it responsive to the dev server sharing this machine.
  await sleep(30);
}

console.log('\n');

const by = (v) => results.filter((r) => r.verdict === v);
const summary = {
  checked: results.length,
  match: by('match').length,
  near: by('near').length,
  detour: by('detour').length,
  unroutable: by('unroutable').length,
};

const routed = results.filter((r) => r.verdict !== 'unroutable');
const medianOf = (arr) => {
  if (!arr.length) return null;
  const s = [...arr].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

console.log('=== Coverage verdict ===');
console.log(`  match      ${summary.match}  (GraphHopper reproduces the trail)`);
console.log(`  near       ${summary.near}  (finds a path, deviates locally)`);
console.log(`  detour     ${summary.detour}  (trail effectively missing from the graph)`);
console.log(`  unroutable ${summary.unroutable}  (no route at all)`);
console.log(`\n  median length error : ${medianOf(routed.map((r) => Math.abs(r.length_error_pct ?? 0)))}%`);
console.log(`  median mean offset  : ${medianOf(routed.map((r) => r.offset_mean_m))} m`);

const worst = [...routed].sort((a, b) => b.offset_mean_m - a.offset_mean_m).slice(0, 10);
console.log('\n=== Worst coverage (candidate graph gaps) ===');
for (const r of worst) {
  console.log(
    `  ${String(r.offset_mean_m).padStart(5)}m off  ${String(r.length_error_pct).padStart(7)}%  ${r.name}`,
  );
}

const unroutable = by('unroutable');
if (unroutable.length) {
  console.log('\n=== Unroutable ===');
  for (const r of unroutable) console.log(`  ${r.name}: ${r.error}`);
}

writeFileSync(
  OUT,
  JSON.stringify(
    {
      meta: {
        checked_at: new Date().toISOString().slice(0, 10),
        graphhopper: GH,
        profile: PROFILE,
        via_points: VIA_POINTS,
        thresholds: {
          match_length_tolerance: MATCH_LENGTH_TOLERANCE,
          match_offset_m: MATCH_OFFSET_M,
          near_length_tolerance: NEAR_LENGTH_TOLERANCE,
        },
        interpretation:
          'Each track is a real recorded path. A detour or unroutable verdict means our OSM graph lacks that trail, so the planner cannot offer it.',
      },
      summary,
      results,
    },
    null,
    2,
  ),
  'utf8',
);
console.log(`\nWrote ${OUT}`);
