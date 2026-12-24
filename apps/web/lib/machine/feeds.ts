import { cdata, escapeXml, rfc3339, rfc822 } from './text';

// Syndication feeds for the journal. One neutral item model, two encodings:
//
//   RSS 2.0  (/feed.xml)   - consumed by Yandex, Google Discover's feed reader
//                            path, Telegram/RSS bots and desktop readers. Full
//                            HTML travels in <content:encoded> with resolved
//                            coordinates and planner deep-links; cover images
//                            use Media RSS (<media:content>) rather than a
//                            zero-length <enclosure>, which passes strict W3C
//                            RSS 2.0 validation without stat-ing static files.
//   JSON Feed 1.1 (/feed.json) - the same items for AI agents and pipelines,
//                            enriched with a spec-compliant `_bigsochi`
//                            extension carrying `markdown_url` and `planner_url`.
//
// Pure functions: route handlers own I/O and caching, this module owns the byte
// format, and unit tests pin it.

export type FeedItem = {
  readonly url: string; // absolute canonical HTML URL, also stable id/guid
  readonly markdownUrl?: string; // absolute .md twin URL for agents
  readonly plannerUrl?: string; // absolute interactive map deep-link
  readonly title: string;
  readonly summary: string;
  readonly contentHtml: string;
  readonly contentText?: string;
  readonly published: string | Date;
  readonly updated: string | Date;
  readonly imageUrl?: string; // absolute
  readonly section?: string;
  readonly tags?: readonly string[];
  readonly readingMinutes?: number;
};

export type FeedChannel = {
  readonly title: string;
  readonly description: string;
  readonly homeUrl: string; // absolute
  readonly rssUrl: string; // absolute
  readonly jsonUrl: string; // absolute
  readonly llmsUrl?: string; // absolute
  readonly iconUrl: string; // absolute
  readonly language: string; // BCP 47, e.g. "ru-RU"
  readonly author: string;
  readonly parentBrandUrl?: string;
};

function latest(items: readonly FeedItem[]): Date {
  const times = items.map((item) => new Date(rfc3339(item.updated)).getTime());
  return times.length > 0 ? new Date(Math.max(...times)) : new Date(0);
}

function inferImageMime(url: string): string {
  if (url.endsWith('.jpg') || url.endsWith('.jpeg')) return 'image/jpeg';
  if (url.endsWith('.png')) return 'image/png';
  return 'image/webp';
}

export function buildRssFeed(channel: FeedChannel, items: readonly FeedItem[]): string {
  const entries = items
    .map((item) => {
      const categories = [item.section, ...(item.tags ?? [])]
        .filter((tag): tag is string => Boolean(tag))
        .map((tag) => `      <category>${escapeXml(tag)}</category>`)
        .join('\n');
      const media = item.imageUrl
        ? `\n      <media:content url="${escapeXml(item.imageUrl)}" medium="image" type="${inferImageMime(item.imageUrl)}" />`
        : '';
      const mdLink = item.markdownUrl
        ? `\n      <atom:link href="${escapeXml(item.markdownUrl)}" rel="alternate" type="text/markdown" />`
        : '';
      return [
        '    <item>',
        `      <title>${escapeXml(item.title)}</title>`,
        `      <link>${escapeXml(item.url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(item.url)}</guid>`,
        `      <pubDate>${rfc822(item.published)}</pubDate>`,
        `      <dc:creator>${escapeXml(channel.author)}</dc:creator>`,
        `      <description>${cdata(item.summary)}</description>`,
        `      <content:encoded>${cdata(item.contentHtml)}</content:encoded>${media}${mdLink}`,
        ...(categories ? [categories] : []),
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  const llmsLink = channel.llmsUrl
    ? `\n    <atom:link href="${escapeXml(channel.llmsUrl)}" rel="llms-txt" type="text/plain" />`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(channel.title)}</title>
    <link>${escapeXml(channel.homeUrl)}</link>
    <description>${escapeXml(channel.description)}</description>
    <language>${escapeXml(channel.language.toLowerCase())}</language>
    <lastBuildDate>${rfc822(latest(items))}</lastBuildDate>
    <atom:link href="${escapeXml(channel.rssUrl)}" rel="self" type="application/rss+xml" />
    <atom:link href="${escapeXml(channel.jsonUrl)}" rel="alternate" type="application/feed+json" />${llmsLink}
    <image>
      <url>${escapeXml(channel.iconUrl)}</url>
      <title>${escapeXml(channel.title)}</title>
      <link>${escapeXml(channel.homeUrl)}</link>
    </image>
${entries}
  </channel>
</rss>
`;
}

export function buildJsonFeed(channel: FeedChannel, items: readonly FeedItem[]): string {
  const feed = {
    version: 'https://jsonfeed.org/version/1.1',
    title: channel.title,
    home_page_url: channel.homeUrl,
    feed_url: channel.jsonUrl,
    description: channel.description,
    icon: channel.iconUrl,
    language: channel.language,
    authors: [{ name: channel.author, url: channel.homeUrl }],
    _bigsochi: {
      region: 'Большой Сочи, Краснодарский край, Россия',
      ...(channel.llmsUrl ? { llms_txt_url: channel.llmsUrl } : {}),
      ...(channel.parentBrandUrl ? { parent_ecosystem_url: channel.parentBrandUrl } : {}),
    },
    items: items.map((item) => ({
      id: item.url,
      url: item.url,
      title: item.title,
      summary: item.summary,
      content_html: item.contentHtml,
      ...(item.contentText ? { content_text: item.contentText } : {}),
      ...(item.imageUrl ? { image: item.imageUrl } : {}),
      date_published: rfc3339(item.published),
      date_modified: rfc3339(item.updated),
      tags: [item.section, ...(item.tags ?? [])].filter((tag): tag is string => Boolean(tag)),
      _bigsochi: {
        ...(item.markdownUrl ? { markdown_url: item.markdownUrl } : {}),
        ...(item.plannerUrl ? { planner_url: item.plannerUrl } : {}),
        ...(item.readingMinutes !== undefined ? { reading_minutes: item.readingMinutes } : {}),
      },
    })),
  };
  return JSON.stringify(feed, null, 2);
}
