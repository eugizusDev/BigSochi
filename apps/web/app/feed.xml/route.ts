import { loadJournalFeedData } from '../../lib/machine/feedLoader';
import { buildRssFeed } from '../../lib/machine/feeds';
import { absoluteUrl } from '../../lib/siteUrl';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const { channel, items } = await loadJournalFeedData();
  const xml = buildRssFeed(channel, items);

  return new Response(xml, {
    headers: {
      'content-type': 'application/rss+xml; charset=utf-8',
      'cache-control': 'public, max-age=3600',
      'x-robots-tag': 'noindex, follow',
      link: `<${absoluteUrl('/blog')}>; rel="canonical"; type="text/html"`,
    },
  });
}
