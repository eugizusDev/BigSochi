import { describe, expect, it } from 'vitest';
import { buildJsonFeed, buildRssFeed, type FeedChannel, type FeedItem } from './feeds';

const CHANNEL: FeedChannel = {
  title: 'Журнал BigSochi',
  description: 'Маршруты и рельеф Большого Сочи',
  homeUrl: 'https://sochi.domavoice.ru/blog',
  rssUrl: 'https://sochi.domavoice.ru/feed.xml',
  jsonUrl: 'https://sochi.domavoice.ru/feed.json',
  llmsUrl: 'https://sochi.domavoice.ru/llms.txt',
  iconUrl: 'https://sochi.domavoice.ru/brand/v1/icon-192.png',
  language: 'ru-RU',
  author: 'BigSochi · DomaVoice',
  parentBrandUrl: 'https://domavoice.ru',
};

const ITEMS: readonly FeedItem[] = [
  {
    url: 'https://sochi.domavoice.ru/blog/vodopady-sochi',
    markdownUrl: 'https://sochi.domavoice.ru/blog/vodopady-sochi.md',
    plannerUrl: 'https://sochi.domavoice.ru/plan?wp=43.54160,39.89690&mode=foot',
    title: 'Водопады Сочи & Кавказа',
    summary: 'Агурские, Змейковские и ]]> каскады\u0007.',
    contentHtml: '<p>Полный текст статьи</p>',
    contentText: 'Полный текст статьи',
    published: '2026-08-02',
    updated: '2026-08-10T09:30:00Z',
    imageUrl: 'https://sochi.domavoice.ru/brand/v1/photo/waterfall.webp',
    section: 'Природа',
    tags: ['водопады сочи', 'агурские водопады'],
    readingMinutes: 7,
  },
];

describe('buildRssFeed', () => {
  it('emits valid RSS 2.0 XML with Media RSS, escaped entities, and safe CDATA', () => {
    const xml = buildRssFeed(CHANNEL, ITEMS);
    expect(xml).toContain('xmlns:media="http://search.yahoo.com/mrss/"');
    expect(xml).toContain('<title>Водопады Сочи &amp; Кавказа</title>');
    expect(xml).not.toContain('\u0007');
    // Ensure CDATA terminator breakout is safely split.
    expect(xml).toContain(']]]]><![CDATA[>');
    expect(xml).toContain(
      '<media:content url="https://sochi.domavoice.ru/brand/v1/photo/waterfall.webp" medium="image" type="image/webp" />',
    );
    expect(xml).toContain(
      '<atom:link href="https://sochi.domavoice.ru/blog/vodopady-sochi.md" rel="alternate" type="text/markdown" />',
    );
  });
});

describe('buildJsonFeed', () => {
  it('emits JSON Feed 1.1 with _bigsochi agent metadata extensions', () => {
    const parsed = JSON.parse(buildJsonFeed(CHANNEL, ITEMS)) as Record<string, unknown>;
    expect(parsed.version).toBe('https://jsonfeed.org/version/1.1');
    expect(parsed.feed_url).toBe('https://sochi.domavoice.ru/feed.json');
    const items = parsed.items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(1);
    const first = items[0]!;
    expect(first.id).toBe('https://sochi.domavoice.ru/blog/vodopady-sochi');
    expect(first.content_text).toBe('Полный текст статьи');
    expect(first._bigsochi).toEqual({
      markdown_url: 'https://sochi.domavoice.ru/blog/vodopady-sochi.md',
      planner_url: 'https://sochi.domavoice.ru/plan?wp=43.54160,39.89690&mode=foot',
      reading_minutes: 7,
    });
  });
});
