// Safe JSON-LD serialisation for `<script type="application/ld+json">`.
//
// JSON.stringify does not escape `<`, so a string value holding `</script>` or
// `<!--` (a POI name, an article title, admin content) would end the data block
// early and the rest would parse as HTML: a stored XSS vector. Writing every `<`
// as the JSON escape \u003c closes all variants and parses back to the same text.
//
// application/ld+json is a DATA block, not executable script, so it needs no
// CSP nonce; only the break-out needs guarding.
export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
