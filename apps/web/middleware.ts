import { NextResponse, type NextRequest } from 'next/server';
import { BASEMAP_ORIGINS } from '@bigsochi/domain';
import { SESSION_COOKIE, verifySessionToken } from './lib/auth';
import { INDEXNOW_KEY } from './lib/ecosystem';
import {
  buildHtmlDiscoveryLinks,
  matchMarkdownTwinRequest,
  matchPublicHtmlRoute,
  prefersMarkdown,
  resolveCategoryAliasRedirect,
} from './lib/machine/negotiation';

// CSP lives here, not in next.config headers(), for two reasons:
//
// 1. Nonces. Next.js App Router emits ~20 INLINE <script> tags per page for the
//    RSC flight payload. A static "script-src 'self'" blocks every one of them:
//    the page still returns 200 and the server-rendered HTML looks correct, but
//    React never hydrates and client components (the map) never mount. Only a
//    per-request nonce can allow them, and a nonce cannot exist in a static
//    config header.
// 2. Runtime origins. headers() in next.config is evaluated at BUILD time, so a
//    tiles origin baked from a build-arg would be wrong for any other
//    environment. Middleware runs per request and reads env at runtime.

function buildCsp(nonce: string, tilesOrigin: string, isDev: boolean): string {
  // 'strict-dynamic' lets the nonced bootstrap script load the rest of the
  // chunks; CSP3 browsers then ignore 'self' for scripts, which is intended.
  // Dev additionally needs 'unsafe-eval' for React Refresh.
  const scriptSrc = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", isDev ? "'unsafe-eval'" : '']
    .filter(Boolean)
    .join(' ');

  // MapLibre needs blob: workers and blob:/data: images (WebGL decodes tiles
  // in memory). PMTiles issues Range requests straight to the tiles origin, so
  // it must be in connect-src or tiles fail with no JS error at all.
  //
  // Raster basemaps (satellite, topo) and the DEM used for hillshade live on
  // third-party hosts. MapLibre loads raster tiles as images but also fetches
  // some of them, so those origins belong in BOTH img-src and connect-src.
  const raster = BASEMAP_ORIGINS.join(' ');
  const connectSrc = ["'self'", tilesOrigin, raster, isDev ? 'ws:' : ''].filter(Boolean).join(' ');

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "worker-src 'self' blob:",
    'child-src blob:',
    // MapLibre injects inline styles onto the canvas container; a nonce cannot
    // cover third-party injected styles.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${raster}`,
    `connect-src ${connectSrc}`,
    "font-src 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

function resolveTilesOrigin(): string {
  const raw = process.env.TILES_ORIGIN ?? process.env.NEXT_PUBLIC_TILES_URL ?? '';
  if (!raw) {
    return '';
  }
  try {
    return new URL(raw).origin;
  } catch {
    // A malformed value must not emit a broken directive or crash the request.
    return '';
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 0. IndexNow verification key file (`/<INDEXNOW_KEY>.txt`) for Yandex & Bing/ChatGPT Search.
  if (pathname === `/${INDEXNOW_KEY}.txt`) {
    return new NextResponse(INDEXNOW_KEY, {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'public, max-age=86400',
        'x-robots-tag': 'noindex',
      },
    });
  }

  // 1. Standard well-known alias for llms.txt crawlers.
  if (pathname === '/.well-known/llms.txt') {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = '/llms.txt';
    return NextResponse.rewrite(rewriteUrl);
  }

  // 2. Canonicalize Russian category slug aliases (/places/vodopady -> /places/waterfall).
  const aliasTarget = resolveCategoryAliasRedirect(pathname);
  if (aliasTarget) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = aliasTarget;
    return NextResponse.redirect(redirectUrl, 308);
  }

  // 3. Direct Markdown twin requests (/index.md, /routes.md, /blog/<slug>.md, ...).
  const directMd = matchMarkdownTwinRequest(pathname);
  if (directMd) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = `/machine/md/${directMd.internalSegments.join('/')}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  // 4. Admin guard. Everything under /admin except the login page requires a valid
  // signed session. This is checked BEFORE the CSP work so an unauthenticated
  // request is redirected without ever rendering a protected page. The server
  // actions behind these pages re-check independently (requireAdmin) - a gate in
  // middleware is a convenience, never the sole line of defence.
  if (pathname.startsWith('/admin') && pathname !== '/admin/login') {
    const valid = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
    if (!valid) {
      const url = request.nextUrl.clone();
      url.pathname = '/admin/login';
      url.search = pathname === '/admin' ? '' : `?from=${encodeURIComponent(pathname)}`;
      return NextResponse.redirect(url);
    }
  }

  // 5. Agentic HTTP Content Negotiation (`Accept: text/markdown`).
  // Never intercept React Server Component flight requests (`RSC: 1` or `?_rsc=`).
  const isRscRequest =
    request.headers.get('rsc') === '1' || request.nextUrl.searchParams.has('_rsc');
  const publicTwin = matchPublicHtmlRoute(pathname);
  if (publicTwin && !isRscRequest && prefersMarkdown(request.headers.get('accept'))) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = `/machine/md/${publicTwin.internalSegments.join('/')}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  const nonce = crypto.randomUUID();
  const csp = buildCsp(nonce, resolveTilesOrigin(), process.env.NODE_ENV === 'development');

  // Next.js reads the nonce from the REQUEST header and stamps it onto the
  // inline scripts it generates, so this must be set on both request and response.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  // Expose the path to server components (Next does not surface it otherwise) so
  // the root layout can drop the public header/footer on /admin without a route
  // group refactor.
  requestHeaders.set('x-pathname', pathname);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);

  // Advertise machine-readable twins, llms.txt, and syndication feeds on public
  // HTML surfaces, and mark `Accept` in `Vary` so caches separate HTML vs Markdown.
  if (publicTwin) {
    response.headers.append('Vary', 'Accept');
    if (!isRscRequest) {
      response.headers.set('Link', buildHtmlDiscoveryLinks(publicTwin.markdownPath));
    }
  }

  return response;
}

export const config = {
  // Skip static assets and the service worker: they need no CSP and hashing a
  // nonce per asset request would defeat caching.
  matcher: [
    {
      source: '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
