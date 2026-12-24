import { describe, expect, it } from 'vitest';
import type { Section } from '../../content/articles';
import {
  renderArticleMarkdownDocument,
  sectionsToHtml,
  sectionsToMarkdown,
} from './articleRender';

const SAMPLE_SECTIONS: readonly Section[] = [
  { kind: 'paragraph', text: 'Первый абзац путеводителя.' },
  { kind: 'heading', text: 'Подъём к башне' },
  { kind: 'note', text: 'Возьмите воду и фонарь.' },
  { kind: 'list', title: 'Что учесть', items: ['Обувь с протектором', 'Запас воды 1,5 л'] },
  {
    kind: 'itinerary',
    title: 'Маршрут по часам',
    stops: [
      {
        time: '08:00',
        title: 'Гора Ахун',
        poiSlug: 'akhun',
        text: 'Смотровая башня над побережьем.',
      },
    ],
  },
];

describe('articleRender', () => {
  it('renders resolved itinerary coordinates and elevations into Markdown and HTML', () => {
    const resolve = (slug: string) =>
      slug === 'akhun'
        ? {
            lat: 43.5497,
            lng: 39.8419,
            elevationM: 662.8,
            plannerUrl: 'https://sochi.domavoice.ru/plan?wp=43.54970,39.84190&mode=foot',
          }
        : undefined;

    const md = sectionsToMarkdown(SAMPLE_SECTIONS, resolve);
    expect(md).toContain('## Подъём к башне');
    expect(md).toContain('> Возьмите воду и фонарь.');
    expect(md).toContain('координаты: 43.54970, 39.84190, высота 663 м');
    expect(md).toContain('[На карте](https://sochi.domavoice.ru/plan?wp=43.54970,39.84190&mode=foot)');

    const html = sectionsToHtml(SAMPLE_SECTIONS, resolve);
    expect(html).toContain('<h2>Подъём к башне</h2>');
    expect(html).toContain('<blockquote><p>Возьмите воду и фонарь.</p></blockquote>');
    expect(html).toContain('координаты: 43.54970, 39.84190, высота 663 м');
  });

  it('renders a standalone Markdown twin with YAML frontmatter and deep-links', () => {
    const doc = renderArticleMarkdownDocument({
      slug: 'akhun-i-agura-s-vozduha',
      title: 'Ахун и Агура: вид сверху',
      excerpt: 'Маршрут через скалы и водопады.',
      canonicalUrl: 'https://sochi.domavoice.ru/blog/akhun-i-agura-s-vozduha',
      markdownUrl: 'https://sochi.domavoice.ru/blog/akhun-i-agura-s-vozduha.md',
      section: 'С воздуха',
      keywords: ['Ахун', 'Агурские водопады'],
      publishedAt: '2026-08-02',
      updatedAt: '2026-08-05',
      readingMinutes: 5,
      wordCount: 420,
      sections: SAMPLE_SECTIONS,
      plannerUrl: 'https://sochi.domavoice.ru/plan?wp=43.54970,39.84190&mode=foot',
      flightUrl: 'https://sochi.domavoice.ru/polet/?wp=43.54970,39.84190&mode=foot&air=1',
      brandPortalUrl: 'https://domavoice.ru',
    });

    expect(doc.startsWith('---\n')).toBe(true);
    expect(doc).toContain('canonical_url: "https://sochi.domavoice.ru/blog/akhun-i-agura-s-vozduha"');
    expect(doc).toContain('ecosystem_parent: "https://domavoice.ru"');
    expect(doc).toContain('## Интерактивная карта и маршрут');
    expect(doc).toContain('Крылья Сочи');
  });
});
