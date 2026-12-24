import { buildMarkdownCanonicalLinks } from '../../../../lib/machine/negotiation';
import { renderMarkdownTwinBySegments } from '../../../../lib/machine/pageMarkdown';
import { absoluteUrl } from '../../../../lib/siteUrl';

// Internal route handler targeted by middleware rewrites for:
//   1. Direct Markdown twin URLs (`/index.md`, `/routes.md`, `/blog/<slug>.md`, ...)
//   2. Content-negotiated requests (`Accept: text/markdown`) on public HTML URLs.
//
// `X-Robots-Tag: noindex, follow` + `Link: <canonical>; rel="canonical"` ensures
// Google and Yandex consolidate ranking signals on the rich HTML page while AI
// agents and answer-engine retrievers consume clean structured Markdown.
export const dynamic = 'force-dynamic';

type Context = {
  readonly params: Promise<{ segments?: string[] }>;
};

export async function GET(_request: Request, context: Context): Promise<Response> {
  const { segments = [] } = await context.params;
  const rendered = await renderMarkdownTwinBySegments(segments);

  if (!rendered) {
    return new Response('# 404 — Страница не найдена\n', {
      status: 404,
      headers: {
        'content-type': 'text/markdown; charset=utf-8',
        'x-robots-tag': 'noindex, nofollow',
      },
    });
  }

  const canonicalUrl = absoluteUrl(rendered.canonicalPath);
  const mdPath = rendered.canonicalPath === '/' ? '/index.md' : `${rendered.canonicalPath}.md`;

  return new Response(rendered.markdown, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'content-location': mdPath,
      'cache-control': 'public, max-age=3600',
      vary: 'Accept, Accept-Encoding',
      'x-robots-tag': 'noindex, follow',
      link: buildMarkdownCanonicalLinks(canonicalUrl),
    },
  });
}
