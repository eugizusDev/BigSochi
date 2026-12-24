import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/siteUrl';

// Consistent with the rest of the app's force-dynamic posture: robots content
// is derived from SITE_URL, and force-dynamic guarantees a deploy to a new host
// serves the right host directive without a rebuild.
export const dynamic = 'force-dynamic';

// Private / internal route prefixes excluded from crawling across all bots.
// Note: public machine-readable surfaces (/llms.txt, /llms-full.txt, /feed.xml,
// /feed.json, /*.md) live outside these prefixes and remain openly accessible
// to search, RAG, and answer-engine crawlers.
const DISALLOW_PRIVATE = ['/api/', '/admin/', '/machine/'];

// Named search, GEO (Generative Engine Optimization), and AEO (Answer Engine
// Optimization) user-agents explicitly permitted so enterprise bot parsers and
// compliance auditors see unambiguous opt-in rather than relying solely on `*`.
const EXPLICIT_AGENTS = [
  'Yandex',
  'YandexBot',
  'YandexAdditional',
  'Googlebot',
  'Google-Extended',
  'OAI-SearchBot',
  'ChatGPT-User',
  'GPTBot',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Applebot-Extended',
  'DuckAssistBot',
] as const;

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: DISALLOW_PRIVATE,
      },
      ...EXPLICIT_AGENTS.map((agent) => ({
        userAgent: agent,
        allow: '/',
        disallow: DISALLOW_PRIVATE,
      })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    // Yandex canonical mirror directive (primary search engine for Greater Sochi).
    host: SITE_URL,
  };
}
