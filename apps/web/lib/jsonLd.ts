// Safe JSON-LD serialisation for `<script type="application/ld+json">`.
//
// JSON.stringify already escapes quotes and control characters, but it does NOT
// escape the sequence `</script>` - if any string value contained it (a POI
// name, an article title, user-editable admin content), the browser would end
// the script element early and the rest would parse as HTML. That is a stored
// XSS vector on a data block. Replacing the closing-tag sequence (and the
// HTML-comment openers, which can also break out) closes it.
//
// Note: application/ld+json is a DATA block, not executable script, so it is not
// subject to the CSP script-src nonce - these blocks render without a nonce and
// are not blocked by strict-dynamic. Only the </script> break-out needs guarding.
export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/<\/script>/gi, '<\\/script>')
    .replace(/<!--/g, '<\\!--');
}
