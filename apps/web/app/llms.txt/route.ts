import { buildLlmsTxt } from '../../lib/machine/pageMarkdown';
import { SITE_URL } from '../../lib/siteUrl';

// llms.txt - curated plain-Markdown discovery map (llmstxt.org) for AI agents,
// answer engines, and RAG crawlers. Lists every public section, Markdown twin,
// syndication feed, deep-link URL grammar for /plan, and the DomaVoice
// 4-domain ecosystem topology.
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const body = await buildLlmsTxt();

  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
      'x-robots-tag': 'noindex, follow',
      link: `<${SITE_URL}>; rel="canonical"; type="text/html"`,
    },
  });
}
