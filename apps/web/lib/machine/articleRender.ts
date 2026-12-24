import type { Section } from '../../content/articles';
import { escapeHtml, yamlString } from './text';

// Two renderings of the SAME structured article body:
//
//   markdown - for agents (/blog/<slug>.md, llms-full.txt). Headings, lists and
//              itinerary stops keep their structure, so a model can quote a
//              stop with its time slot and coordinates instead of a flattened
//              blob of prose.
//   html     - for feed readers (RSS <content:encoded>, JSON Feed content_html).
//              Plain semantic tags only: feed readers strip classes and scripts
//              anyway, and an inline style is a liability in a syndicated copy.
//
// Both are section-kind-exhaustive: a new Section kind is a compile error here,
// so no surface can silently drop a new block type.

export type StopLocation = {
  readonly lat: number;
  readonly lng: number;
  readonly elevationM: number | null;
  readonly plannerUrl?: string;
};

export type StopResolver = (poiSlug: string) => StopLocation | undefined;

function stopFactsMarkdown(location: StopLocation | undefined): string {
  if (!location) return '';
  const coords = `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
  const elevation =
    location.elevationM === null ? '' : `, высота ${Math.round(location.elevationM)} м`;
  const link = location.plannerUrl ? ` · [На карте](${location.plannerUrl})` : '';
  return ` _(координаты: ${coords}${elevation}${link})_`;
}

function stopFactsHtml(location: StopLocation | undefined): string {
  if (!location) return '';
  const coords = `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`;
  const elevation =
    location.elevationM === null ? '' : `, высота ${Math.round(location.elevationM)} м`;
  const label = `координаты: ${escapeHtml(coords)}${escapeHtml(elevation)}`;
  if (location.plannerUrl) {
    return ` <em>(${label} · <a href="${escapeHtml(location.plannerUrl)}">На карте</a>)</em>`;
  }
  return ` <em>(${label})</em>`;
}

export function sectionsToMarkdown(
  sections: readonly Section[],
  resolve: StopResolver = () => undefined,
): string {
  const blocks = sections.map((section): string => {
    switch (section.kind) {
      case 'paragraph':
        return section.text;
      case 'heading':
        return `## ${section.text}`;
      case 'note':
        return `> ${section.text}`;
      case 'list':
        return [`## ${section.title}`, '', ...section.items.map((item) => `- ${item}`)].join('\n');
      case 'itinerary':
        return [
          `## ${section.title}`,
          '',
          ...section.stops.map((stop, i) => {
            const location = stop.poiSlug ? resolve(stop.poiSlug) : undefined;
            return `${i + 1}. **${stop.time} — ${stop.title}.** ${stop.text}${stopFactsMarkdown(location)}`;
          }),
        ].join('\n');
      default: {
        const _exhaustive: never = section;
        return _exhaustive;
      }
    }
  });
  return blocks.join('\n\n');
}

export function sectionsToHtml(
  sections: readonly Section[],
  resolve: StopResolver = () => undefined,
): string {
  return sections
    .map((section): string => {
      switch (section.kind) {
        case 'paragraph':
          return `<p>${escapeHtml(section.text)}</p>`;
        case 'heading':
          return `<h2>${escapeHtml(section.text)}</h2>`;
        case 'note':
          return `<blockquote><p>${escapeHtml(section.text)}</p></blockquote>`;
        case 'list':
          return `<h2>${escapeHtml(section.title)}</h2><ul>${section.items
            .map((item) => `<li>${escapeHtml(item)}</li>`)
            .join('')}</ul>`;
        case 'itinerary':
          return `<h2>${escapeHtml(section.title)}</h2><ol>${section.stops
            .map((stop) => {
              const location = stop.poiSlug ? resolve(stop.poiSlug) : undefined;
              return `<li><strong>${escapeHtml(stop.time)} — ${escapeHtml(stop.title)}.</strong> ${escapeHtml(stop.text)}${stopFactsHtml(location)}</li>`;
            })
            .join('')}</ol>`;
        default: {
          const _exhaustive: never = section;
          return _exhaustive;
        }
      }
    })
    .join('\n');
}

export type ArticleMarkdownEnvelope = {
  readonly slug: string;
  readonly title: string;
  readonly excerpt: string;
  readonly canonicalUrl: string;
  readonly markdownUrl: string;
  readonly section: string;
  readonly keywords: readonly string[];
  readonly publishedAt: string;
  readonly updatedAt: string;
  readonly readingMinutes: number;
  readonly wordCount: number;
  readonly sections: readonly Section[];
  readonly resolveStop?: StopResolver;
  readonly plannerUrl?: string;
  readonly flightUrl?: string;
  readonly brandPortalUrl?: string;
};

export function renderArticleMarkdownDocument(doc: ArticleMarkdownEnvelope): string {
  const keywordsYaml = `[${doc.keywords.map((k) => yamlString(k)).join(', ')}]`;
  const frontMatter = [
    '---',
    `title: ${yamlString(doc.title)}`,
    `description: ${yamlString(doc.excerpt)}`,
    `canonical_url: ${yamlString(doc.canonicalUrl)}`,
    `markdown_url: ${yamlString(doc.markdownUrl)}`,
    `section: ${yamlString(doc.section)}`,
    `keywords: ${keywordsYaml}`,
    `published_at: ${yamlString(doc.publishedAt)}`,
    `updated_at: ${yamlString(doc.updatedAt)}`,
    `reading_minutes: ${doc.readingMinutes}`,
    `word_count: ${doc.wordCount}`,
    `region: ${yamlString('Большой Сочи, Краснодарский край, Россия')}`,
    `language: "ru-RU"`,
    ...(doc.plannerUrl ? [`planner_url: ${yamlString(doc.plannerUrl)}`] : []),
    ...(doc.flightUrl ? [`flight_url: ${yamlString(doc.flightUrl)}`] : []),
    ...(doc.brandPortalUrl ? [`ecosystem_parent: ${yamlString(doc.brandPortalUrl)}`] : []),
    '---',
  ].join('\n');

  const actions: string[] = [];
  if (doc.plannerUrl) {
    actions.push(`- [Открыть маршрут статьи в интерактивном планировщике с профилем высот](${doc.plannerUrl})`);
  }
  if (doc.flightUrl) {
    actions.push(`- [Пролететь над маршрутом в 3D («Крылья Сочи»)](${doc.flightUrl})`);
  }

  return [
    frontMatter,
    '',
    `# ${doc.title}`,
    '',
    `> ${doc.excerpt}`,
    '',
    `Рубрика: **${doc.section}** · Опубликовано: ${doc.publishedAt} · Время чтения: ${doc.readingMinutes} мин.`,
    '',
    sectionsToMarkdown(doc.sections, doc.resolveStop),
    ...(actions.length > 0 ? ['', '## Интерактивная карта и маршрут', '', ...actions] : []),
    '',
  ].join('\n');
}
