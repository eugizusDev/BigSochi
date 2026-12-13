// @ts-check
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// NOTE: Content-Security-Policy is deliberately NOT set here. It lives in
// middleware.ts because it needs a per-request nonce: the App Router emits ~20
// inline <script> tags for the RSC payload, and a static "script-src 'self'"
// blocks every one of them - the page still returns 200 with correct HTML while
// React never hydrates and the map never mounts. headers() is also evaluated at
// BUILD time, so a runtime tiles origin could not be expressed here anyway.
// Only the static, nonce-free headers belong in this file.

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  experimental: {
    // Directly targets the failure this project hit on a 7.6 GB host: the dev
    // server died with V8's "Array buffer allocation failed" while webpack's
    // PackFileCacheStrategy serialised large buffers. This flag makes webpack
    // hold far less in memory during compilation (it trades a little rebuild
    // speed for a much lower peak). See docs/operations/local-memory.md.
    // For an even lower-memory dev loop, `pnpm --filter @bigsochi/web dev:turbo`
    // runs the Rust-based Turbopack, which has no webpack cache to serialise.
    webpackMemoryOptimizations: true,
  },

  // Type-safety and lint are enforced by the CI/quality gate (`pnpm typecheck`
  // and `pnpm lint` - run in `just check` and pre-merge), NOT by `next build`.
  // Re-running tsc/eslint inside `next build` is redundant AND fragile in the
  // Docker image: `turbo prune` produces a minimal workspace where pnpm links
  // the raw-TS packages (@bigsochi/*) into an isolated store, and tsc there
  // resolves their exported types to `any` even though a clean `tsc --noEmit`
  // passes on the full workspace. That made the image build fail on code the
  // gate had already accepted. The build's job is to BUNDLE; the gate is the
  // authority on types and lint.
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },

  // Workspace packages ship raw TS - Next transpiles them.
  transpilePackages: [
    '@bigsochi/ui',
    '@bigsochi/domain',
    '@bigsochi/db',
    '@bigsochi/config',
    '@bigsochi/routing-client',
  ],

  // Emit a standalone server that includes only the traced node_modules.
  // Required for the single-binary Docker image.
  // The shared-hosting exporter reads pages from next start, without tracing
  // a Node runtime or requiring Windows symlink privileges on the build host.
  output: process.env.BIGSOCHI_SNAPSHOT === '1' ? undefined : 'standalone',

  // Without this, Next.js traces from apps/web and misses packages/* which
  // live two levels up. The trace must start at the monorepo root so that
  // workspace package sources are included in .next/standalone/node_modules.
  outputFileTracingRoot: path.join(__dirname, '../../'),

  // Remove the X-Powered-By: Next.js response header - reduces fingerprinting.
  poweredByHeader: false,

  async headers() {
    return [
      {
        // Apply static security headers to every route.
        source: '/(.*)',
        headers: [
          {
            key: 'Strict-Transport-Security',
            // 2-year max-age with includeSubDomains and preload eligibility.
            // Only meaningful over HTTPS; browsers ignore it on plain http.
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            // frame-ancestors 'none' in the CSP is the modern equivalent; this
            // is kept for older browsers that do not parse CSP.
            value: 'DENY',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            // geolocation=(self): the product uses GPS verification for POI
            // check-ins. camera and microphone are unused by any feature.
            value: 'camera=(), microphone=(), geolocation=(self)',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
