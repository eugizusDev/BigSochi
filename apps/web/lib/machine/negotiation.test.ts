import { describe, expect, it } from 'vitest';
import {
  buildHtmlDiscoveryLinks,
  buildMarkdownCanonicalLinks,
  matchMarkdownTwinRequest,
  matchPublicHtmlRoute,
  prefersMarkdown,
  resolveCategoryAliasRedirect,
} from './negotiation';

describe('prefersMarkdown', () => {
  it('returns false for empty or standard browser Accept headers', () => {
    expect(prefersMarkdown(undefined)).toBe(false);
    expect(prefersMarkdown('')).toBe(false);
    expect(
      prefersMarkdown(
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      ),
    ).toBe(false);
    expect(prefersMarkdown('*/*')).toBe(false);
    expect(prefersMarkdown('text/*')).toBe(false);
  });

  it('returns true when text/markdown or text/x-markdown is explicitly requested', () => {
    expect(prefersMarkdown('text/markdown')).toBe(true);
    expect(prefersMarkdown('text/x-markdown')).toBe(true);
    expect(prefersMarkdown('text/markdown, */*;q=0.1')).toBe(true);
    expect(prefersMarkdown('text/markdown;q=1.0, text/html;q=0.7')).toBe(true);
    expect(prefersMarkdown('text/html;q=0.5, text/markdown;q=0.9')).toBe(true);
  });

  it('returns false when text/html has equal or higher quality or q=0', () => {
    expect(prefersMarkdown('text/html, text/markdown')).toBe(false);
    expect(prefersMarkdown('text/html;q=0.9, text/markdown;q=0.8')).toBe(false);
    expect(prefersMarkdown('text/markdown;q=0')).toBe(false);
  });
});

describe('Markdown twin route matching', () => {
  it('maps every public HTML route to its deterministic .md twin', () => {
    expect(matchPublicHtmlRoute('/')).toEqual({
      canonicalPath: '/',
      markdownPath: '/index.md',
      internalSegments: ['index'],
    });
    expect(matchPublicHtmlRoute('/routes')).toEqual({
      canonicalPath: '/routes',
      markdownPath: '/routes.md',
      internalSegments: ['routes'],
    });
    expect(matchPublicHtmlRoute('/places/waterfall')).toEqual({
      canonicalPath: '/places/waterfall',
      markdownPath: '/places/waterfall.md',
      internalSegments: ['places', 'waterfall'],
    });
    expect(matchPublicHtmlRoute('/blog/vodopady-sochi')).toEqual({
      canonicalPath: '/blog/vodopady-sochi',
      markdownPath: '/blog/vodopady-sochi.md',
      internalSegments: ['blog', 'vodopady-sochi'],
    });
  });

  it('rejects private, admin, and API routes', () => {
    expect(matchPublicHtmlRoute('/admin')).toBeNull();
    expect(matchPublicHtmlRoute('/admin/articles')).toBeNull();
    expect(matchPublicHtmlRoute('/api/pois')).toBeNull();
    expect(matchPublicHtmlRoute('/blog/UpperCase')).toBeNull();
  });

  it('parses direct .md twin URLs back to canonical paths', () => {
    expect(matchMarkdownTwinRequest('/index.md')).toEqual({
      canonicalPath: '/',
      markdownPath: '/index.md',
      internalSegments: ['index'],
    });
    expect(matchMarkdownTwinRequest('/developments.md')).toEqual({
      canonicalPath: '/developments',
      markdownPath: '/developments.md',
      internalSegments: ['developments'],
    });
    expect(matchMarkdownTwinRequest('/blog/vodopady-sochi.md')).toEqual({
      canonicalPath: '/blog/vodopady-sochi',
      markdownPath: '/blog/vodopady-sochi.md',
      internalSegments: ['blog', 'vodopady-sochi'],
    });
    expect(matchMarkdownTwinRequest('/admin.md')).toBeNull();
  });

  it('resolves Russian category aliases for both HTML and .md paths', () => {
    expect(resolveCategoryAliasRedirect('/places/vodopady')).toBe('/places/waterfall');
    expect(resolveCategoryAliasRedirect('/places/vodopady.md')).toBe('/places/waterfall.md');
    expect(resolveCategoryAliasRedirect('/places/glamping')).toBeNull();
    expect(resolveCategoryAliasRedirect('/places/waterfall')).toBeNull();
  });

  it('builds RFC 8288 discovery and canonical Link headers', () => {
    const discovery = buildHtmlDiscoveryLinks('/blog/vodopady-sochi.md');
    expect(discovery).toContain('</blog/vodopady-sochi.md>; rel="alternate"; type="text/markdown"');
    expect(discovery).toContain('</llms.txt>; rel="llms-txt"');
    expect(discovery).toContain('</feed.xml>; rel="alternate"; type="application/rss+xml"');
    expect(discovery).toContain('</feed.json>; rel="alternate"; type="application/feed+json"');

    const canonical = buildMarkdownCanonicalLinks('https://sochi.domavoice.ru/routes');
    expect(canonical).toContain('<https://sochi.domavoice.ru/routes>; rel="canonical"; type="text/html"');
  });
});
