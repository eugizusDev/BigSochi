import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../public/brand/v1/identity.css';
import './globals.css';
import './pages.css';
import './mobile.css';
import './chrome.css';
import './atlas.css';
import './instruments.css';
import { Providers } from './providers';
import { SiteHeader } from '../components/SiteHeader';
import { SiteFooter } from '../components/SiteFooter';
import { ServiceWorkerRegister } from '../components/ServiceWorkerRegister';
import { SiteJsonLd } from '../components/seo/SiteJsonLd';
import { SITE_URL } from '../lib/siteUrl';

const siteTitle = 'BigSochi — путеводитель по Большому Сочи';
const images = [{ url: '/hero/flight-v1/share.jpg', width: 1200, height: 630, alt: 'Беркут над Кавказским хребтом' }];

export const metadata: Metadata = {
  // metadataBase makes every relative canonical / OG url in the app resolve to
  // an absolute one. Without it Next emits relative og:url / canonical, which
  // some crawlers and every social scraper treat as invalid. Single source:
  // SITE_URL (env-driven, falls back to localhost).
  metadataBase: new URL(SITE_URL),
  title: {
    // Per-page titles get " - BigSochi" appended automatically; the home page
    // uses the default. This keeps the brand in every SERP title without each
    // page restating it.
    default: siteTitle,
    template: '%s | BigSochi',
  },
  description:
    'Интерактивная карта Большого Сочи: маршруты с учётом рельефа, профили высот и проверенные точки притяжения.',
  applicationName: 'BigSochi',
  manifest: '/manifest.webmanifest?v=atlas1',
  icons: { icon: '/brand/v1/icon-192.png', apple: '/brand/v1/icon-192.png' },
  // NO canonical default here: a layout-level canonical is INHERITED by every
  // child that does not override it, so `/routes`, `/places`, `/features` would
  // all claim `/` as their canonical and be consolidated into the home page.
  // Each page declares its own canonical instead.
  openGraph: {
    type: 'website',
    siteName: 'BigSochi',
    locale: 'ru_RU',
    url: SITE_URL,
    title: siteTitle,
    images,
    description:
      'Интерактивная карта Большого Сочи: маршруты с учётом рельефа, профили высот и каталог мест от моря до вершин.',
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
    images,
    description:
      'Интерактивная карта Большого Сочи: маршруты с учётом рельефа и каталог мест от моря до вершин.',
  },
  // Explicit rich-result directives. max-image-preview:large is what makes a
  // page eligible for large image thumbnails in Google and AI Overviews;
  // max-snippet:-1 lifts the text-snippet cap so an AI answer can quote enough
  // to actually cite us. These live at the TOP LEVEL (emitted as
  // <meta name="robots">) so EVERY crawler honours them - Yandex, the primary
  // engine for a Russian Sochi site, reads name="robots", not name="googlebot".
  // The googleBot block repeats them for Google's more granular parser.
  robots: {
    index: true,
    follow: true,
    'max-image-preview': 'large',
    'max-snippet': -1,
    'max-video-preview': -1,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
};

export const viewport: Viewport = {
  themeColor: '#09222c',
  // viewportFit=cover extends the page under the iOS notch / home-indicator so
  // env(safe-area-inset-*) becomes non-zero and our layout can honor it. Without
  // this, insets are always 0 and content sits in an ugly white bar. width=device-width
  // and initialScale=1 are the safe portrait defaults.
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

// Every route renders per-request, never statically. This is a CORRECTNESS
// requirement, not a performance choice. middleware.ts injects a per-request CSP
// nonce and relies on 'strict-dynamic'; under strict-dynamic the browser trusts
// ONLY scripts carrying that nonce and ignores 'self'. A statically prerendered
// page has its <script> tags baked at BUILD time, before any request nonce
// exists, so every one of them is nonce-less and the browser blocks the entire
// client bundle: React never hydrates, the map (a client-only dynamic import)
// never mounts, and the page is dead HTML. A per-request nonce is fundamentally
// incompatible with static/ISR output. force-dynamic here cascades to every
// nested segment so the served HTML's scripts always match the header nonce.
// Pages still server-render their prose and live counts for crawlers; only the
// build-time caching is given up.
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The admin cabinet is its own world: it must not wear the public marketing
  // header/footer. x-pathname is set by middleware (Next does not expose the
  // path to a server layout otherwise); on /admin we render the page bare.
  const pathname = (await headers()).get('x-pathname') ?? '';
  const isAdmin = pathname.startsWith('/admin');
  return (
    <html lang="ru">
      <head>
        <link rel="preload" href="/brand/v1/inter-cyr.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/brand/v1/inter.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/brand/v1/unbounded.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      {/* Browser extensions (ad blockers, antivirus) inject attributes such as
          bis_register and __processed_<uuid>__ into <body> before React
          hydrates, which React reports as a mismatch. This suppresses the
          warning for THIS element's attributes only - it does not affect our
          own markup or any child, so a real mismatch would still surface. */}
      <body suppressHydrationWarning>
        {/* Sitewide Organization + WebSite structured data. Rendered OUTSIDE
            <Providers> (a client component) and directly in the server tree, so
            the entity graph is always in the initial server HTML regardless of
            any future client-side gating inside Providers. Public routes only -
            the admin cabinet is noindex. */}
        {!isAdmin && <SiteJsonLd />}
        <Providers>
          {isAdmin ? (
            children
          ) : (
            <>
              <SiteHeader />
              {children}
              <SiteFooter />
            </>
          )}
        </Providers>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
