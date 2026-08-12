import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/siteUrl';

// Consistent with the rest of the app's force-dynamic posture: robots content
// is derived from SITE_URL, and force-dynamic guarantees a deploy to a new host
// serves the right host directive without a rebuild.
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        // Allow every crawler, including AI answer engines (GPTBot,
        // PerplexityBot, Google-Extended, YandexBot). This site's whole strategy
        // is organic + AI-answer reach, so blocking AI crawlers would be
        // self-defeating - we WANT to be the cited source.
        userAgent: '*',
        allow: '/',
        // API routes and the admin cabinet carry no indexable public content and
        // would only waste crawl budget or expose the editor surface.
        disallow: ['/api/', '/admin/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    // host is a Yandex directive (the primary engine for a Russian Sochi site):
    // it names the canonical mirror so ru/rf duplicates consolidate to one host.
    host: SITE_URL,
  };
}
