import { SLUG_ALIASES } from '../placeCategories';

// HTTP Content Negotiation (RFC 9110) and Markdown Twin URL routing for AI
// agents, answer engines, and CLI tools.
//
// Design invariants:
//   1. Browsers send `Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8`.
//      Wildcards (`*/*`, `text/*`) MUST NEVER trigger Markdown delivery - only an
//      explicit `text/markdown` or `text/x-markdown` media range with q > 0 and
//      strictly higher priority than `text/html` (or when `text/html` is absent).
//   2. Every public HTML page has a deterministic `.md` twin URL:
//        /                   <-> /index.md
//        /plan               <-> /plan.md
//        /routes             <-> /routes.md
//        /places             <-> /places.md
//        /places/<category>  <-> /places/<category>.md
//        /developments       <-> /developments.md
//        /blog               <-> /blog.md
//        /blog/<slug>        <-> /blog/<slug>.md
//        /features           <-> /features.md
//   3. Private/non-editorial surfaces (`/admin/*`, `/api/*`, `/_next/*`) never
//      expose Markdown twins.

const MARKDOWN_TYPES = new Set(['text/markdown', 'text/x-markdown']);
const HTML_TYPES = new Set(['text/html', 'application/xhtml+xml']);

const PUBLIC_PAGE_RE =
  /^\/(?:plan|routes|developments|features|(?:places|blog)(?:\/[a-z0-9-]+)?)?$/;

export type TwinMatch = {
  readonly canonicalPath: string; // e.g. "/" or "/blog/vodopady-sochi"
  readonly markdownPath: string; // e.g. "/index.md" or "/blog/vodopady-sochi.md"
  readonly internalSegments: readonly string[]; // e.g. ["index"] or ["blog", "vodopady-sochi"]
};

function parseQuality(params: readonly string[]): number {
  for (const raw of params) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('q=') || trimmed.startsWith('Q=')) {
      const value = Number(trimmed.slice(2));
      if (!Number.isFinite(value) || value < 0 || value > 1) {
        return 0;
      }
      return value;
    }
  }
  return 1;
}

export function prefersMarkdown(acceptHeader: string | null | undefined): boolean {
  if (!acceptHeader || acceptHeader.trim() === '') {
    return false;
  }

  let bestMarkdown = -1;
  let bestHtml = -1;

  for (const part of acceptHeader.split(',')) {
    const segments = part.split(';');
    const mediaType = (segments[0] ?? '').trim().toLowerCase();
    if (!mediaType) continue;
    const q = parseQuality(segments.slice(1));

    if (MARKDOWN_TYPES.has(mediaType)) {
      bestMarkdown = Math.max(bestMarkdown, q);
    } else if (HTML_TYPES.has(mediaType)) {
      bestHtml = Math.max(bestHtml, q);
    }
  }

  if (bestMarkdown <= 0) {
    return false;
  }
  if (bestHtml < 0) {
    return true;
  }
  return bestMarkdown > bestHtml;
}

function normalizePath(pathname: string): string {
  if (pathname === '' || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '');
}

// Resolves Russian category aliases (e.g. /places/vodopady -> /places/waterfall,
// /places/vodopady.md -> /places/waterfall.md). Returns null when no redirect is needed.
export function resolveCategoryAliasRedirect(pathname: string): string | null {
  const normalized = normalizePath(pathname);
  const mdMatch = /^\/places\/([a-z0-9-]+)\.md$/.exec(normalized);
  if (mdMatch) {
    const slug = mdMatch[1];
    const target = slug ? SLUG_ALIASES[slug] : undefined;
    return target && target !== slug ? `/places/${target}.md` : null;
  }
  const htmlMatch = /^\/places\/([a-z0-9-]+)$/.exec(normalized);
  if (htmlMatch) {
    const slug = htmlMatch[1];
    const target = slug ? SLUG_ALIASES[slug] : undefined;
    return target && target !== slug ? `/places/${target}` : null;
  }
  return null;
}

export function matchPublicHtmlRoute(pathname: string): TwinMatch | null {
  const normalized = normalizePath(pathname);
  if (normalized === '/') {
    return {
      canonicalPath: '/',
      markdownPath: '/index.md',
      internalSegments: ['index'],
    };
  }
  if (!PUBLIC_PAGE_RE.test(normalized)) {
    return null;
  }
  const segments = normalized.slice(1).split('/');
  return {
    canonicalPath: normalized,
    markdownPath: `${normalized}.md`,
    internalSegments: segments,
  };
}

export function matchMarkdownTwinRequest(pathname: string): TwinMatch | null {
  const normalized = normalizePath(pathname);
  if (!normalized.endsWith('.md')) {
    return null;
  }
  const stem = normalized.slice(0, -3);
  if (stem === '/index') {
    return {
      canonicalPath: '/',
      markdownPath: '/index.md',
      internalSegments: ['index'],
    };
  }
  return matchPublicHtmlRoute(stem);
}

// RFC 8288 Link header emitted on public HTML responses so crawlers and AI
// agents discover the Markdown twin, llms.txt map, and RSS/JSON feeds in a
// single HEAD or GET without parsing HTML.
export function buildHtmlDiscoveryLinks(markdownPath: string): string {
  return [
    `<${markdownPath}>; rel="alternate"; type="text/markdown"`,
    '</llms.txt>; rel="llms-txt"; type="text/plain"',
    '</llms-full.txt>; rel="alternate"; type="text/plain"; title="BigSochi Full Corpus"',
    '</feed.xml>; rel="alternate"; type="application/rss+xml"; title="BigSochi RSS"',
    '</feed.json>; rel="alternate"; type="application/feed+json"; title="BigSochi JSON Feed"',
  ].join(', ');
}

// RFC 8288 Link header emitted on Markdown twin responses: points search engines
// back to the canonical HTML URL so raw `.md` endpoints never cannibalize SERPs.
export function buildMarkdownCanonicalLinks(canonicalAbsoluteUrl: string): string {
  return [
    `<${canonicalAbsoluteUrl}>; rel="canonical"; type="text/html"`,
    '</llms.txt>; rel="llms-txt"; type="text/plain"',
  ].join(', ');
}
