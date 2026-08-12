import { SITE_URL } from '../../lib/siteUrl';
import { safeJsonLd } from '../../lib/jsonLd';

// Sitewide structured data, rendered once in the public layout. Two graphs:
//
//   Organization - the ENTITY the whole site is about. This is what a search
//     engine (and an AI answer engine) resolves "BigSochi" to. Giving it a
//     stable @id that other JSON-LD blocks reference (article publisher, place
//     provider) is what lets the crawler build a single knowledge-graph node
//     instead of treating every page's publisher as a new unknown org.
//
//   WebSite - carries the SearchAction (sitelinks search box eligibility) and
//     names the site in the language it serves. inLanguage ru is a real signal
//     for a Russian-market site whose primary engine is Yandex.
//
// Both use @id anchors on SITE_URL so cross-references are unambiguous.
export function SiteJsonLd() {
  const orgId = `${SITE_URL}/#organization`;
  const siteId = `${SITE_URL}/#website`;

  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': orgId,
        name: 'BigSochi',
        url: SITE_URL,
        description:
          'Интерактивная карта и планировщик маршрутов по Большому Сочи: маршруты с учётом рельефа, профили высот и каталог проверенных мест от моря до вершин.',
        // The destination the org is about - a strong geographic entity signal
        // that ties every page to the Sochi place node in the knowledge graph.
        areaServed: {
          '@type': 'AdministrativeArea',
          name: 'Большой Сочи',
        },
      },
      {
        '@type': 'WebSite',
        '@id': siteId,
        url: SITE_URL,
        name: 'BigSochi',
        inLanguage: 'ru-RU',
        publisher: { '@id': orgId },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_URL}/places?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      // safeJsonLd guards the </script> break-out; the content is our own
      // static copy, no user data.
      dangerouslySetInnerHTML={{ __html: safeJsonLd(graph) }}
    />
  );
}
