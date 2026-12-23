/* BigSochi service worker.
 *
 * The interesting part is offline maps. PMTiles is a single archive that
 * MapLibre reads with HTTP Range requests, and Cache Storage cannot answer a
 * Range request on its own - it would return the whole 200 response and the
 * PMTiles reader would mis-parse it. So this worker caches the archive once and
 * then slices ranges out of it itself.
 *
 * The offline pack also includes labels, the public place index and the
 * assets needed to reopen the planner in a new tab.
 */

const SHELL_CACHE = 'bigsochi-shell-v4';
const TILE_CACHE = 'bigsochi-tiles-v1';
const REGION = '/map/region-v1/';
const regionalFiles = ['context.pmtiles', 'hills.webp', 'black-sea.geojson'].map(file => REGION + file);
const glyphs = ['Regular', 'Bold'].flatMap(face => ['0-255', '1024-1279', '1280-1535', '4096-4351', '8192-8447', '8448-8703'].map(
  range => `/fonts/Klokantech%20Noto%20Sans%20${face}/${range}.pbf`,
));
const plannerAsset = path => path.startsWith('/_next/static/') ||
  path === '/manifest.webmanifest' || /^\/brand\/v1\/icon-(192|512)\.png$/.test(path) ||
  /^\/(?:brand\/v1|hero\/flight-v1)\/[\w-]+\.(?:woff2|svg)$/.test(path);

// Keeping the archive in memory avoids re-reading ~13 MB from Cache Storage on
// every range request. The worker may be evicted; it re-reads on next use.
const memo = new Map();

const isPmtiles = (url) => url.pathname.endsWith('.pmtiles');

async function cachedResponse(url) {
  const cache = await caches.open(TILE_CACHE);
  return cache.match(url);
}

async function getBuffer(url) {
  // Remember the read itself: a view asks for a dozen ranges at once, and each
  // must not load its own copy of the archive.
  if (!memo.has(url)) {
    const pending = cachedResponse(url).then(hit => (hit ? hit.arrayBuffer() : null));
    memo.set(url, pending);
    const forget = () => { if (memo.get(url) === pending) memo.delete(url); };
    pending.then(data => { if (!data) forget(); }, forget);
  }
  return memo.get(url);
}

function sliceResponse(buffer, rangeHeader) {
  const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader || '');
  const total = buffer.byteLength;
  if (!match) {
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(total),
        'Accept-Ranges': 'bytes',
      },
    });
  }
  const start = match[1] ? parseInt(match[1], 10) : 0;
  const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
  if (start >= total || start > end) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}` },
    });
  }
  const slice = buffer.slice(start, end + 1);
  return new Response(slice, {
    status: 206,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(slice.byteLength),
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
    },
  });
}

async function handlePmtiles(request) {
  const url = new URL(request.url);
  const key = url.href;
  const buffer = await getBuffer(key);
  if (!buffer) {
    // Not downloaded for offline use - go to network as usual.
    return fetch(request);
  }
  return sliceResponse(buffer, request.headers.get('range'));
}

// A cold open must restore the planner and its matching code, even when the
// last page visited was a journal article. Keep the nonce and CSP together.
async function savePlanner(runtimeAssets) {
  const page = await fetch('/plan', { cache: 'reload' });
  if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html')) {
    throw new Error('Planner unavailable');
  }
  const html = await page.clone().text();
  const paths = new Set(['/api/pois', '/brand/v1/icon-512.png', ...runtimeAssets.filter(plannerAsset)]);
  for (const [, path] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
    const url = new URL(path, self.location.origin);
    if (url.origin === self.location.origin && plannerAsset(url.pathname)) paths.add(url.pathname);
  }
  const cache = await caches.open(SHELL_CACHE);
  await cache.addAll([...paths]);
  await cache.put('/plan', page);
}

async function networkFirst(request, fallback) {
  try {
    return await fetch(request);
  } catch (error) {
    const cache = await caches.open(SHELL_CACHE);
    const hit = await cache.match(fallback, { ignoreVary: true });
    if (!hit) throw error;
    return hit;
  }
}

// Search only the public places in the downloaded map. Never cache typed
// queries or pass a stale search result back when the network is available.
async function searchPlaces(request, url) {
  try {
    return await fetch(request);
  } catch (error) {
    const cache = await caches.open(SHELL_CACHE);
    const index = await cache.match('/api/pois', { ignoreVary: true });
    if (!index || request.signal.aborted) throw error;
    const normalise = text => text.trim().toLowerCase().replaceAll('ё', 'е');
    const query = normalise(url.searchParams.get('q') ?? '');
    const { pois } = await index.json();
    const results = query.length < 2 ? [] : pois.filter(p => normalise(p.name).includes(query))
      .slice(0, 10).map(({ id, name, category, location }) => ({
        id, name, kind: category, lng: location.coordinates[0], lat: location.coordinates[1], source: 'poi',
      }));
    return Response.json({ results });
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith('bigsochi-') && k !== SHELL_CACHE && k !== TILE_CACHE)
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }
  const url = new URL(request.url);
  if (isPmtiles(url)) {
    event.respondWith(handlePmtiles(request));
    return;
  }
  if (url.origin === self.location.origin && (regionalFiles.includes(url.pathname) || glyphs.includes(url.pathname))) {
    event.respondWith(cachedResponse(request).then(hit => hit || fetch(request)));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && url.pathname === '/plan') {
    event.respondWith(networkFirst(request, '/plan'));
  } else if (url.pathname === '/api/search') {
    event.respondWith(searchPlaces(request, url));
  } else if (plannerAsset(url.pathname) || (url.pathname === '/api/pois' && !url.search)) {
    event.respondWith(networkFirst(request, url.pathname));
  }
});

async function broadcast(message) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true });
  for (const client of clients) {
    client.postMessage(message);
  }
}

// Read an archive to the end, reporting progress, and only then store it: a
// download cut short must never look like a complete map.
async function saveArchive(cache, url, response, onProgress) {
  const total = Number(response.headers.get('Content-Length') || 0);
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  let lastPost = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    chunks.push(value);
    received += value.length;
    // Throttle progress messages; one per chunk would flood the main thread.
    const now = Date.now();
    if (now - lastPost > 120) {
      lastPost = now;
      await onProgress(received, total);
    }
  }
  await cache.put(
    url,
    new Response(new Blob(chunks, { type: 'application/octet-stream' }), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(received),
        'Accept-Ranges': 'bytes',
      },
    }),
  );
  memo.clear();
  return received;
}

async function downloadTiles(url, assets) {
  try {
    const response = await fetch(url, { cache: 'reload' });
    if (!response.ok || !response.body) {
      await broadcast({ type: 'tiles:error', message: `HTTP ${response.status}` });
      return;
    }
    const cache = await caches.open(TILE_CACHE);
    // Store the regional overview alongside the OSM city extract. A missing
    // optional glyph block must not invalidate an otherwise complete map.
    await Promise.all([cache.addAll(regionalFiles), savePlanner(assets)]);
    await Promise.allSettled(glyphs.map(file => cache.add(file)));
    const extra = await regionalBytes();
    const received = await saveArchive(cache, url, response, (done, total) =>
      broadcast({ type: 'tiles:progress', received: done + extra, total: total ? total + extra : 0 }));
    await broadcast({ type: 'tiles:ready', bytes: received + extra });
  } catch (error) {
    await broadcast({ type: 'tiles:error', message: String(error) });
  }
}

// Heights are a separate choice: twice the size of the base map. The scripts
// that draw contours come with them, or the button would fail in the mountains.
async function downloadRelief(path, assets) {
  try {
    const url = new URL(path, self.location.origin).href;
    const response = await fetch(url, { cache: 'reload' });
    if (!response.ok || !response.body) {
      await broadcast({ type: 'relief:error', message: `HTTP ${response.status}` });
      return;
    }
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(assets.filter(plannerAsset));
    const cache = await caches.open(TILE_CACHE);
    const received = await saveArchive(cache, url, response, (done, total) =>
      broadcast({ type: 'relief:progress', received: done, total }));
    await broadcast({ type: 'relief:ready', bytes: received });
  } catch (error) {
    await broadcast({ type: 'relief:error', message: String(error) });
  }
}

async function reportRelief(path) {
  const hit = await cachedResponse(new URL(path, self.location.origin).href);
  const bytes = Number(hit?.headers.get('Content-Length') || 0);
  await broadcast({ type: 'relief:status', cached: Boolean(hit), bytes });
}

async function clearRelief(path) {
  const cache = await caches.open(TILE_CACHE);
  await cache.delete(new URL(path, self.location.origin).href);
  memo.clear();
  await reportRelief(path);
}

async function regionalBytes() {
  const files = await Promise.all(regionalFiles.map(cachedResponse));
  if (files.some(file => !file)) return 0;
  const sizes = await Promise.all(files.map(async file =>
    Number(file.headers.get('Content-Length')) || (await file.blob()).size));
  return sizes.reduce((sum, size) => sum + size, 0);
}

async function reportStatus(url) {
  const hit = await cachedResponse(url);
  const extra = await regionalBytes();
  const shell = await caches.open(SHELL_CACHE);
  if (!hit || !extra || !(await shell.match('/plan', { ignoreVary: true }))) {
    await broadcast({ type: 'tiles:status', cached: false, bytes: 0 });
    return;
  }
  const bytes = Number(hit.headers.get('Content-Length') || 0) + extra;
  await broadcast({ type: 'tiles:status', cached: true, bytes });
}

async function clearTiles() {
  await Promise.all([caches.delete(TILE_CACHE), caches.delete(SHELL_CACHE)]);
  memo.clear();
  await broadcast({ type: 'tiles:status', cached: false, bytes: 0 });
  await broadcast({ type: 'relief:status', cached: false, bytes: 0 });
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'tiles:download' && data.url) {
    event.waitUntil(downloadTiles(data.url, data.assets ?? []));
  } else if (data.type === 'tiles:status' && data.url) {
    event.waitUntil(reportStatus(data.url));
  } else if (data.type === 'tiles:clear') {
    event.waitUntil(clearTiles());
  } else if (data.type === 'relief:download' && data.url) {
    event.waitUntil(downloadRelief(data.url, data.assets ?? []));
  } else if (data.type === 'relief:status' && data.url) {
    event.waitUntil(reportRelief(data.url));
  } else if (data.type === 'relief:clear' && data.url) {
    event.waitUntil(clearRelief(data.url));
  }
});
