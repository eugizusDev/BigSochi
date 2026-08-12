/* BigSochi service worker.
 *
 * The interesting part is offline maps. PMTiles is a single archive that
 * MapLibre reads with HTTP Range requests, and Cache Storage cannot answer a
 * Range request on its own - it would return the whole 200 response and the
 * PMTiles reader would mis-parse it. So this worker caches the archive once and
 * then slices ranges out of it itself.
 *
 * Scope is deliberately narrow: only .pmtiles requests and navigations are
 * touched. Everything else (including the Next.js dev server's HMR traffic)
 * passes straight through.
 */

const SHELL_CACHE = 'bigsochi-shell-v2';
const TILE_CACHE = 'bigsochi-tiles-v1';

// Keeping the archive in memory avoids re-reading ~13 MB from Cache Storage on
// every range request. The worker may be evicted; it re-reads on next use.
let memo = { url: '', data: null };

const isPmtiles = (url) => url.pathname.endsWith('.pmtiles');

async function cachedResponse(url) {
  const cache = await caches.open(TILE_CACHE);
  return cache.match(url);
}

async function getBuffer(url) {
  if (memo.url === url && memo.data) {
    return memo.data;
  }
  const hit = await cachedResponse(url);
  if (!hit) {
    return null;
  }
  const data = await hit.arrayBuffer();
  memo = { url, data };
  return data;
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

async function handleNavigation(request) {
  try {
    const fresh = await fetch(request);
    const cache = await caches.open(SHELL_CACHE);
    cache.put('/', fresh.clone());
    return fresh;
  } catch (error) {
    const cache = await caches.open(SHELL_CACHE);
    const fallback = await cache.match('/');
    if (fallback) {
      return fallback;
    }
    throw error;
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
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
  }
});

async function broadcast(message) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true });
  for (const client of clients) {
    client.postMessage(message);
  }
}

async function downloadTiles(url) {
  try {
    const response = await fetch(url, { cache: 'reload' });
    if (!response.ok || !response.body) {
      await broadcast({ type: 'tiles:error', message: `HTTP ${response.status}` });
      return;
    }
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
        await broadcast({ type: 'tiles:progress', received, total });
      }
    }
    const blob = new Blob(chunks, { type: 'application/octet-stream' });
    const cache = await caches.open(TILE_CACHE);
    await cache.put(
      url,
      new Response(blob, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(received),
          'Accept-Ranges': 'bytes',
        },
      }),
    );
    memo = { url: '', data: null };
    await broadcast({ type: 'tiles:ready', bytes: received });
  } catch (error) {
    await broadcast({ type: 'tiles:error', message: String(error) });
  }
}

async function reportStatus(url) {
  const hit = await cachedResponse(url);
  if (!hit) {
    await broadcast({ type: 'tiles:status', cached: false, bytes: 0 });
    return;
  }
  const bytes = Number(hit.headers.get('Content-Length') || 0);
  await broadcast({ type: 'tiles:status', cached: true, bytes });
}

async function clearTiles() {
  await caches.delete(TILE_CACHE);
  memo = { url: '', data: null };
  await broadcast({ type: 'tiles:status', cached: false, bytes: 0 });
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'tiles:download' && data.url) {
    event.waitUntil(downloadTiles(data.url));
  } else if (data.type === 'tiles:status' && data.url) {
    event.waitUntil(reportStatus(data.url));
  } else if (data.type === 'tiles:clear') {
    event.waitUntil(clearTiles());
  }
});
