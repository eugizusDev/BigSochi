import type { Metadata } from 'next';

// Shared alternates builder for public pages.
//
// Why a helper instead of setting feed alternates in app/layout.tsx:
// Next.js App Router shallow-merges top-level `metadata` keys, so a child page
// declaring `alternates: { canonical: '/routes' }` overwrites any layout-level
// `alternates.types`. Returning the full `alternates` descriptor per page keeps
// canonical, the page-specific Markdown twin, RSS 2.0, and JSON Feed 1.1 intact
// on every public HTML surface.
export function publicPageAlternates(
  canonicalPath: string,
  markdownPath: string = canonicalPath === '/' ? '/index.md' : `${canonicalPath}.md`,
): NonNullable<Metadata['alternates']> {
  return {
    canonical: canonicalPath,
    types: {
      'text/markdown': markdownPath,
      'application/rss+xml': [
        { url: '/feed.xml', title: 'Журнал BigSochi — маршруты Большого Сочи (RSS)' },
      ],
      'application/feed+json': [
        { url: '/feed.json', title: 'Журнал BigSochi — маршруты Большого Сочи (JSON Feed)' },
      ],
    },
  };
}
