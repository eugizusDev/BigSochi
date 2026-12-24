import { buildLlmsFullTxt } from '../../lib/machine/pageMarkdown';
import { SITE_URL } from '../../lib/siteUrl';

// llms-full.txt - single-request full Markdown corpus of BigSochi for LLM
// context windows and RAG ingestion: ecosystem map, planner URL grammar,
// category counts, starter routes with elevation metrics, 214-ФЗ developments
// registry, AEO FAQ, and complete text of every published journal article.
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const body = await buildLlmsFullTxt();

  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
      'x-robots-tag': 'noindex, follow',
      link: `<${SITE_URL}>; rel="canonical"; type="text/html"`,
    },
  });
}
