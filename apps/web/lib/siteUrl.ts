// Single source of truth for the canonical public origin.
//
// robots.txt, sitemap.xml and every JSON-LD block must agree on this. They
// previously disagreed - two read process.env.SITE_URL, one hardcoded
// https://bigsochi.ru - which is the kind of split that produces a sitemap
// pointing at one host and structured data claiming another.
//
// Falling back to localhost is deliberate IN DEVELOPMENT: a wrong absolute host
// is worse than an obviously local one, because search engines cache the
// canonical they are given and a bad one is expensive to unwind.
//
// IN PRODUCTION the fallback is a trap, not a safety net: a container that boots
// without SITE_URL would stamp `http://localhost:3000` into every canonical, OG
// url, robots host and JSON-LD @id - a silent, high-durability SEO defect that
// needs a 301 chain plus a manual deindex to unwind. So production REFUSES to
// boot without it. A startup crash surfaces immediately; a wrong canonical
// ships silently and rots for weeks.
function resolveSiteUrl(): string {
  const raw = process.env.SITE_URL;
  if (!raw || raw.trim() === '') {
    // Throw only when a production SERVER is booting, never during `next build`.
    // At build time this module is imported to collect metadata; crashing there
    // would break CI for a value that is only actually needed at request time.
    // NEXT_PHASE is 'phase-production-build' during the build and unset (or
    // '...-server') when the running server evaluates this at startup - so a
    // misconfigured deploy crash-loops loudly, while the build stays green.
    const isBuildPhase = process.env.NEXT_PHASE === 'phase-production-build';
    if (process.env.NODE_ENV === 'production' && !isBuildPhase) {
      throw new Error(
        'SITE_URL is required in production - it is the canonical origin baked into ' +
          'every canonical URL, sitemap entry, robots host and JSON-LD @id.',
      );
    }
    return 'http://localhost:3000';
  }
  const trimmed = raw.replace(/\/+$/, '');
  // A value without a scheme (e.g. "bigsochi.ru") makes `new URL()` throw later
  // in metadataBase; catch it here with a message that names the fix.
  if (!URL.canParse(trimmed)) {
    throw new Error(`SITE_URL is malformed ("${raw}") - include the scheme, e.g. https://bigsochi.ru`);
  }
  return trimmed;
}

export const SITE_URL = resolveSiteUrl();

export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}
