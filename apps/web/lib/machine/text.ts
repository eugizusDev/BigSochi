// Escaping primitives shared by every machine-readable surface (RSS, JSON
// Feed, markdown twins, llms.txt). Kept in one module so a feed and a markdown
// file can never disagree on how a title with "<", "&" or "]" is encoded.

const XML_ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

// XML 1.0 forbids most C0 control characters outright; a single stray \u0008
// pasted from a word processor makes the whole feed unparseable for every
// reader. Strip them rather than escape them - they carry no meaning.
// eslint-disable-next-line no-control-regex
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

export function escapeXml(value: string): string {
  return value.replace(XML_INVALID, '').replace(/[&<>"']/g, (ch) => XML_ENTITIES[ch] ?? ch);
}

// HTML body text uses the same entity set; attributes are always double-quoted
// by our renderers, so escaping both quote kinds is sufficient.
export const escapeHtml = escapeXml;

// CDATA cannot contain "]]>". Splitting the terminator across two sections is
// the standard, lossless workaround.
export function cdata(value: string): string {
  return `<![CDATA[${value.replace(XML_INVALID, '').replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;
}

// Markdown link text: brackets would close the link early, backslashes would
// start an escape. Everything else is safe inside [...].
export function mdLinkText(value: string): string {
  return value.replace(/[\\[\]]/g, (ch) => `\\${ch}`);
}

// One logical line: collapses newlines so a summary never breaks a list item
// or a YAML scalar in two.
export function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

// YAML double-quoted scalar. JSON string syntax is a strict subset of YAML
// double-quoted scalars, so JSON.stringify is a correct, dependency-free
// encoder for front matter values.
export function yamlString(value: string): string {
  return JSON.stringify(oneLine(value));
}

// RFC 822 date for RSS <pubDate>. Date-only ISO strings ("2026-08-02") are
// pinned to noon UTC so no timezone shifts them onto the previous day.
export function rfc822(value: string | Date): string {
  const date = typeof value === 'string' ? parseIsoDate(value) : value;
  return date.toUTCString();
}

// RFC 3339 for JSON Feed / Atom / JSON-LD.
export function rfc3339(value: string | Date): string {
  const date = typeof value === 'string' ? parseIsoDate(value) : value;
  return date.toISOString();
}

function parseIsoDate(value: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
}
