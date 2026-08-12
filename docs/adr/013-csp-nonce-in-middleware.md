# ADR-013: Content-Security-Policy is issued from middleware, with a per-request nonce

- Status: Accepted
- Date: 2026-08-01
- Reversibility: easy

## Context

The first CSP was a static header in `next.config.mjs` (`script-src 'self'`). Local
end-to-end testing showed the page returning HTTP 200 with correct server-rendered
HTML while the application was dead in the browser: the App Router emits ~27 INLINE
`<script>` tags per page carrying the RSC flight payload, and `script-src 'self'`
blocks every one of them. React never hydrated, so the map - a client component -
never mounted. Nothing failed loudly; only a CSP violation in the network tab.

A second defect had the same root cause class: `headers()` in `next.config.mjs` is
evaluated at BUILD time, so the tiles origin used in `connect-src` was frozen to
whatever value existed during `docker build`. A production image built with the
local placeholder would silently block PMTiles Range requests at runtime.

## Decision

Move the CSP to `apps/web/middleware.ts`:

- Generate a per-request nonce and place it in `script-src` alongside
  `'strict-dynamic'`. Next.js reads the nonce from the request header and stamps it
  onto the inline scripts it generates.
- Read the tiles origin from runtime env (`TILES_ORIGIN`, falling back to
  `NEXT_PUBLIC_TILES_URL`), so one image runs in any environment.
- `next.config.mjs` keeps only the static, nonce-free headers (HSTS, nosniff,
  X-Frame-Options, Referrer-Policy, Permissions-Policy).

Two CSP headers must never be emitted at once - browsers intersect them and the most
restrictive wins, which reintroduces the original breakage.

## Consequences

- Hydration works under a strict CSP with no `'unsafe-inline'` for scripts.
- The same image is portable across environments for CSP purposes.
- MapLibre still needs `worker-src blob:` and `style-src 'unsafe-inline'` (it injects
  canvas styles); those are documented in the middleware.
- Verified empirically: 27 inline scripts, all nonced, zero without a nonce.
