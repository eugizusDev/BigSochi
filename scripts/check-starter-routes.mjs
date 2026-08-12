// Verifies that every entry in apps/web/lib/starterRoutes.ts actually routes.
//
// WHY THIS EXISTS: the starter routes are hand-authored coordinates. A stop that
// sits 200 m off the nearest routable way, or a foot profile crossing a stretch
// with no path, produces a card that renders "Маршрут временно недоступен"
// forever - and nothing in tsc, eslint or the unit tests would catch it. This is
// the only check that talks to the actual routing graph.
//
// Usage: node scripts/check-starter-routes.mjs [graphhopperUrl]

import { readFile } from 'node:fs/promises';

const GH = process.argv[2] ?? process.env.GRAPHHOPPER_URL ?? 'http://localhost:8989';
const SOURCE = new URL('../apps/web/lib/starterRoutes.ts', import.meta.url);

// The source is TypeScript, so it cannot be imported directly from plain node.
// Parsing the literal is deliberate: it keeps this script dependency-free and
// there is exactly one shape to match.
function parseRoutes(src) {
  const routes = [];
  const entry =
    /slug: '([^']+)',\s*\n\s*title: '([^']*)',[\s\S]*?mode: '(\w+)',[\s\S]*?points: \[([\s\S]*?)\n {4}\],/g;
  let m;
  while ((m = entry.exec(src)) !== null) {
    const points = [...m[4].matchAll(/lng: ([\d.]+), lat: ([\d.]+)/g)].map((p) => ({
      lng: Number(p[1]),
      lat: Number(p[2]),
    }));
    routes.push({ slug: m[1], title: m[2], mode: m[3], points });
  }
  return routes;
}

async function probe(route) {
  const params = new URLSearchParams();
  for (const p of route.points) {
    params.append('point', `${p.lat},${p.lng}`);
  }
  params.set('profile', route.mode);
  params.set('elevation', 'true');
  params.set('points_encoded', 'false');
  params.set('instructions', 'false');

  const res = await fetch(`${GH}/route?${params}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return { ok: false, reason: body.message ?? `HTTP ${res.status}` };
  }
  const body = await res.json();
  const path = body.paths?.[0];
  if (!path) {
    return { ok: false, reason: 'no path in response' };
  }
  return {
    ok: true,
    km: (path.distance / 1000).toFixed(1),
    min: Math.round(path.time / 60000),
    ascent: Math.round(path.ascend ?? 0),
  };
}

const src = await readFile(SOURCE, 'utf8');
const routes = parseRoutes(src);
if (routes.length === 0) {
  console.error('FAIL: parsed 0 routes - the literal shape changed, fix the regex');
  process.exit(1);
}

console.log(`Probing ${routes.length} starter routes against ${GH}\n`);
let failed = 0;
for (const route of routes) {
  const r = await probe(route);
  if (r.ok) {
    console.log(
      `  ok    ${route.slug.padEnd(34)} ${route.mode.padEnd(5)} ${String(r.km).padStart(6)} km  ${String(r.min).padStart(4)} min  +${r.ascent} m`,
    );
  } else {
    failed += 1;
    console.log(`  FAIL  ${route.slug.padEnd(34)} ${route.mode.padEnd(5)} ${r.reason}`);
  }
}

console.log(`\n${routes.length - failed}/${routes.length} routable`);
process.exit(failed > 0 ? 1 : 0);
