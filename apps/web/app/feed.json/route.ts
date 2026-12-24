import { loadJournalFeedData } from '../../lib/machine/feedLoader';
import { buildJsonFeed } from '../../lib/machine/feeds';
import { absoluteUrl } from '../../lib/siteUrl';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const { channel, items } = await loadJournalFeedData();
  const json = buildJsonFeed(channel, items);

  return new Response(json, {
    headers: {
      'content-type': 'application/feed+json; charset=utf-8',
      'cache-control': 'public, max-age=3600',
      'x-robots-tag': 'noindex, follow',
      link: `<${absoluteUrl('/blog')}>; rel="canonical"; type="text/html"`,
    },
  });
}
