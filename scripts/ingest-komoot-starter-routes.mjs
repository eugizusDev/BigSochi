// Integrate the 104 scraped Komoot hikes into the product as starter routes.
//
// Dry run by default; --apply writes. Idempotent: upserts by slug, so re-running
// after a graph rebuild or a data refresh updates rather than duplicates.
//
// What "integration" means here, concretely:
//   1. Each route becomes a `starter_route` row: Russian title, generated
//      Russian summary, waypoints resampled from the real GPS track.
//   2. Publish/draft is decided by the LATEST GraphHopper coverage verdict
//      (graphhopper-coverage.json): `match`/`near` publish - the planner can
//      honestly reproduce them; `detour`/`unroutable` stay draft, because
//      publishing a route the engine reroutes 1.5 km sideways would show the
//      user a lie with our name on it. Re-run the verifier, re-run this, and
//      routes get promoted automatically as graph coverage improves.
//   3. Komoot-sourced POIs get `related_route_ids` backfilled from each
//      route's highlight refs, so POI pages cross-link the routes through them.
//
// Run: node scripts/ingest-komoot-starter-routes.mjs
//      node scripts/ingest-komoot-starter-routes.mjs --apply

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import postgres from '../packages/db/node_modules/postgres/src/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PARSED = join(HERE, '..', 'data/scraped/sochi/parsed');
const APPLY = process.argv.includes('--apply');

const CONNECTION =
  process.env.DATABASE_URL ?? 'postgres://bigsochi:bigsochi@localhost:5432/bigsochi';

// The /api/routing body schema caps a request at 10 points, so a starter
// route's waypoints must fit the same budget or the planner rejects its own
// curated content the moment a user opens it.
const MAX_WAYPOINTS = 10;

// The 15 hand-curated starter routes occupy positions 0-14 and stay above the
// imported block: curation outranks volume on the public list. Komoot routes
// start here and keep their own popularity order after the offset.
const POSITION_OFFSET = 100;

const read = (n) => JSON.parse(readFileSync(join(PARSED, n), 'utf8'));

/** Evenly spaced picks by index, always keeping first and last. */
function resample(arr, n) {
  if (arr.length <= n) return arr;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    out.push(arr[Math.round((i * (arr.length - 1)) / (n - 1))]);
  }
  return out;
}

/** "10.21 km" style figures -> Russian summary line, assembled from data. */
function summaryRu(r) {
  const km = (r.distance_m ? r.distance_m / 1000 : r.distance_km).toFixed(1).replace('.', ',');
  const ascent = Math.round(r.elevation_up_m ?? r.ascent_m ?? 0);
  const bits = [`${km} км`, r.duration_ru ?? null, `набор ${ascent} м`];
  if (r.difficulty_ru) bits.push(`сложность: ${r.difficulty_ru}`);
  let s = bits.filter(Boolean).join(' · ');

  // Up to three named stops give the reader the itinerary's flavour without
  // repeating the title. pois_ru already carries restored Russian names.
  const stops = (r.pois_ru ?? [])
    .filter((p) => !/^(Автозаправочная|Parking|Парковка|Школа|Мегафон)/i.test(p))
    .slice(0, 3);
  if (stops.length > 0) s += `. Через: ${stops.join(', ')}`;
  return `${s}. По треку Komoot.`;
}

const sql = postgres(CONNECTION, { max: 4 });

try {
  const routesDoc = read('ru/komoot-routes.ru.json');
  const tracks = read('komoot-tracks.geojson');
  const coverage = read('graphhopper-coverage.json');

  const verdictById = new Map(coverage.results.map((r) => [String(r.id), r.verdict]));
  const trackById = new Map(
    tracks.features.map((f) => [String(f.properties.id), f.geometry.coordinates]),
  );

  console.log(`Routes: ${routesDoc.routes.length}, coverage checked: ${verdictById.size}`);
  console.log(`Mode: ${APPLY ? 'APPLY' : 'DRY RUN'}\n`);

  // Popularity order for the /routes page: visitors is komoot's own signal of
  // what people actually walk; well-covered popular routes float to the top.
  const ranked = [...routesDoc.routes].sort(
    (a, b) => (b.visitors ?? b.visit_count ?? 0) - (a.visitors ?? a.visit_count ?? 0),
  );

  const plan = [];
  for (const [i, r] of ranked.entries()) {
    const coords = trackById.get(r.id) ?? [];
    const waypoints = resample(coords, MAX_WAYPOINTS).map(([lng, lat]) => ({ lng, lat }));
    const verdict = verdictById.get(r.id) ?? 'unchecked';
    const publish = verdict === 'match' || verdict === 'near';
    plan.push({
      slug: `komoot-${r.id}`,
      title: r.title,
      summary: summaryRu(r),
      mode: 'foot',
      status: publish ? 'published' : 'draft',
      position: POSITION_OFFSET + i,
      waypoints,
      verdict,
      highlightIds: (r.highlight_refs ?? []).map((h) => h.id),
    });
  }

  const pub = plan.filter((p) => p.status === 'published');
  console.log(`Plan: ${plan.length} routes -> ${pub.length} published, ${plan.length - pub.length} draft`);
  console.log('\nTop 10 by position:');
  for (const p of plan.slice(0, 10)) {
    console.log(`  [${p.status[0]}] ${p.title}  (${p.verdict}, ${p.waypoints.length} wp)`);
  }
  const noTrack = plan.filter((p) => p.waypoints.length < 2);
  if (noTrack.length) console.log(`\nWARNING - routes without track geometry: ${noTrack.length}`);

  if (!APPLY) {
    console.log('\nDry run complete. Re-run with --apply to write.');
  } else {
    // --- starter_route upserts ---------------------------------------------
    let inserted = 0;
    let updated = 0;
    for (const p of plan) {
      const rows = await sql`
        insert into starter_route (slug, title, summary, mode, status, position, waypoints)
        values (${p.slug}, ${p.title}, ${p.summary}, ${p.mode}, ${p.status}, ${p.position},
                ${sql.json(p.waypoints)})
        on conflict (slug) do update set
          title = excluded.title,
          summary = excluded.summary,
          status = excluded.status,
          position = excluded.position,
          waypoints = excluded.waypoints
        returning (xmax = 0) as is_insert
      `;
      if (rows[0]?.is_insert) inserted += 1;
      else updated += 1;
    }
    console.log(`\nstarter_route: ${inserted} inserted, ${updated} updated`);

    // --- POI cross-links ----------------------------------------------------
    // Route slug -> id, then for every komoot POI collect the routes whose
    // highlight refs point at its komoot_highlight_id. Only PUBLISHED routes
    // are linked: a draft link renders as nothing on the public POI page and
    // would be re-derived on promotion anyway (this script IS the promoter).
    const routeRows = await sql`
      select id, slug from starter_route where slug like 'komoot-%'
    `;
    const idBySlug = new Map(routeRows.map((r) => [r.slug, r.id]));

    const linksByHighlight = new Map();
    for (const p of plan) {
      if (p.status !== 'published') continue;
      const rid = idBySlug.get(p.slug);
      if (!rid) continue;
      for (const hid of p.highlightIds) {
        if (!linksByHighlight.has(hid)) linksByHighlight.set(hid, []);
        linksByHighlight.get(hid).push(rid);
      }
    }

    let linked = 0;
    for (const [hid, routeIds] of linksByHighlight) {
      const res = await sql`
        update poi
        set related_route_ids = ${sql.json([...new Set(routeIds)])}
        where source = 'komoot'
          and factual_attrs->>'komoot_highlight_id' = ${hid}
      `;
      linked += res.count;
    }
    console.log(`poi.related_route_ids backfilled on ${linked} komoot POIs`);

    const [{ n }] = await sql`
      select count(*)::int as n from starter_route where status = 'published'
    `;
    console.log(`\n/routes now serves ${n} published starter routes.`);
  }
} finally {
  await sql.end();
}
