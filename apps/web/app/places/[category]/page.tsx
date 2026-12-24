import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  findPoisByCategory,
  countPoisByCategory,
  findPublishedRoutesByIds,
  type LinkedRoute,
} from '@bigsochi/db';
import type { Poi, PoiCategory } from '@bigsochi/domain';
import { Plate } from '../../../components/Editorial';
import { categoryPhoto, photoUrl } from '../../../lib/photography';
import { getDb } from '../../../lib/db';
import {
  BIGSOCHI_DESTINATION_ID,
  BIGSOCHI_ORG_ID,
  BIGSOCHI_WEBSITE_ID,
} from '../../../lib/ecosystem';
import { safeJsonLd } from '../../../lib/jsonLd';
import { getCategoryEntry } from '../../../lib/placeCategories';
import { routeHeadline } from '../../../lib/routeEditorial';
import { pluralRu, PLACES } from '../../../lib/plural';
import { publicPageAlternates } from '../../../lib/seoMeta';
import { SITE_URL, absoluteUrl } from '../../../lib/siteUrl';
import { PlacesList } from '../../../components/places/PlacesList';

// Rendered per-request via the global force-dynamic in app/layout.tsx (the nonce
// CSP forbids static output). Every figure here is a live catalogue count, so
// per-request rendering keeps the numbers current rather than frozen at deploy.
//
// No generateStaticParams on purpose: it would prerender these as static HTML
// (the build marks such routes SSG), and a statically baked page carries no
// per-request CSP nonce on its <script> tags - strict-dynamic then blocks all
// client JS and hydration dies (see app/layout.tsx). Category slugs resolve
// on-demand; an unknown slug still falls through to notFound() below.
type Props = {
  readonly params: Promise<{ category: string }>;
};

// Isolated count loader - uses all-categories query so the result can be
// cached by Next.js between the index and category pages in the same render.
async function loadCount(category: PoiCategory): Promise<number> {
  try {
    const rows = await countPoisByCategory(getDb());
    return rows.find((r) => r.category === category)?.count ?? 0;
  } catch {
    // DB unavailable - fail soft with 0; the page still renders.
    return 0;
  }
}

async function loadPois(category: PoiCategory): Promise<{ pois: Poi[]; unavailable: boolean }> {
  try {
    // Load only this category. The first page is rendered for readers without
    // JavaScript; search and pagination also work on the static hosting mirror.
    const pois: Poi[] = [];
    const pageSize = 200;
    for (;;) {
      const batch = await findPoisByCategory(getDb(), category, pageSize, pois.length);
      pois.push(...batch);
      if (batch.length < pageSize) break;
    }
    return { pois, unavailable: false };
  } catch (err) {
    console.error(`[places/${category}] findPoisByCategory failed:`, err);
    return { pois: [], unavailable: true };
  }
}

// Hydrate a per-POI map of `id -> LinkedRoute[]` in one round-trip. A missing
// route id (deleted, or draft) is silently dropped; the card renders whatever
// remains, and the row disappears entirely if nothing linked resolves.
async function loadLinkedRoutes(pois: readonly Poi[]): Promise<Map<string, LinkedRoute[]>> {
  const union = new Set<string>();
  for (const p of pois) {
    for (const id of p.relatedRouteIds) union.add(id);
  }
  if (union.size === 0) return new Map();

  let all: LinkedRoute[] = [];
  try {
    all = await findPublishedRoutesByIds(getDb(), [...union]);
  } catch (err) {
    console.error('[places] findPublishedRoutesByIds failed:', err);
    return new Map();
  }
  const byId = new Map(all.map((r) => [r.id, { ...r, title: routeHeadline(r) }]));

  const out = new Map<string, LinkedRoute[]>();
  for (const p of pois) {
    const rows = p.relatedRouteIds
      .map((id) => byId.get(id))
      .filter((r): r is LinkedRoute => r !== undefined);
    if (rows.length > 0) out.set(p.id, rows);
  }
  return out;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  const entry = getCategoryEntry(category);

  // Unknown slug -> page component calls notFound(), but generateMetadata
  // runs first and needs a safe return to avoid a build-time crash.
  // `absolute` opts out of the "%s - BigSochi" template for this error title.
  if (!entry) {
    return { title: { absolute: 'Страница не найдена - BigSochi' } };
  }

  const count = await loadCount(entry.category);
  const description = entry.copy.metaDescription(count);
  const image = photoUrl(categoryPhoto(category));

  return {
    title: `${entry.copy.h1}${count > 0 ? ` (${count.toLocaleString('ru-RU')})` : ''}`,
    description,
    alternates: publicPageAlternates(`/places/${entry.slug}`),
    openGraph: {
      title: entry.copy.h1,
      images: [image],
      description,
      url: `/places/${entry.slug}`,
      siteName: 'BigSochi',
      locale: 'ru_RU',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: entry.copy.h1,
      description,
      images: [image],
    },
  };
}

function buildJsonLd(
  category: PoiCategory,
  label: string,
  intro: string,
  pois: readonly Poi[],
  count: number,
): Record<string, unknown> {
  // schema.org CollectionPage + ItemList of TouristAttraction + BreadcrumbList
  // gives AI search & answer engines a structured citation surface without
  // requiring a proprietary API.
  //
  // NO per-POI `url`: /places/<category>/<slug> detail pages do not exist yet
  // (tracked as item 9 in docs/design/IMPLEMENTATION-STATUS.md). Emitting them
  // anyway would hand crawlers a list of 404s and cost trust on the exact
  // surface this markup exists to win. `elevation` and `containedInPlace` are
  // included instead - real data we hold, worth being cited for.
  const catUrl = absoluteUrl(`/places/${category}`);
  const items = pois.map((poi, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    item: {
      '@type': 'TouristAttraction',
      name: poi.name,
      ...(poi.description !== null && { description: poi.description }),
      containedInPlace: { '@id': BIGSOCHI_DESTINATION_ID },
      geo: {
        '@type': 'GeoCoordinates',
        // GeoJSON coordinates are [lng, lat]; schema.org GeoCoordinates is lat then lng.
        latitude: poi.location.coordinates[1],
        longitude: poi.location.coordinates[0],
        ...(poi.elevationM !== null && { elevation: `${Math.round(poi.elevationM)} m` }),
      },
    },
  }));

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${catUrl}#page`,
        url: catUrl,
        name: label,
        description: intro,
        inLanguage: 'ru-RU',
        isPartOf: { '@id': BIGSOCHI_WEBSITE_ID },
        about: { '@id': BIGSOCHI_DESTINATION_ID },
        publisher: { '@id': BIGSOCHI_ORG_ID },
        mainEntity: { '@id': `${catUrl}#list` },
        speakable: {
          '@type': 'SpeakableSpecification',
          cssSelector: ['.brand-title', '.places-cat__intro'],
        },
      },
      {
        '@type': 'ItemList',
        '@id': `${catUrl}#list`,
        url: catUrl,
        name: label,
        description: `Каталог: ${count} объектов категории "${label}" в Большом Сочи`,
        numberOfItems: count,
        itemListElement: items,
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${catUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Места', item: absoluteUrl('/places') },
          { '@type': 'ListItem', position: 3, name: label, item: catUrl },
        ],
      },
    ],
  };
}

export default async function CategoryPage({ params }: Props) {
  const { category } = await params;
  const entry = getCategoryEntry(category);

  if (!entry) {
    notFound();
  }

  // Both queries run in parallel - neither depends on the other's result.
  const [count, { pois, unavailable }] = await Promise.all([
    loadCount(entry.category),
    loadPois(entry.category),
  ]);

  // Hydrate linked routes for every POI in one round-trip: collect the union
  // of every poi.relatedRouteIds, resolve to published routes, then bucket
  // per-poi for rendering. One query, not N.
  const linkedRoutesByPoi = await loadLinkedRoutes(pois);

  const pageSize = 60;
  const jsonLd = buildJsonLd(
    entry.category,
    entry.copy.h1,
    entry.copy.intro,
    pois.slice(0, pageSize),
    count,
  );

  return (
    <main className="page places-cat">
      {/* JSON-LD scoped to this page's content region. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />

      <header className="atlas-spread">
        <div>
          <a className="brand-tag atlas-back" href="/places">
            ← Все места
          </a>
          <h1 className="brand-title">{entry.copy.h1}</h1>
          <p className="places-cat__intro">{entry.copy.intro}</p>
          {count > 0 && (
            <p className="places-cat__tally">
              {count.toLocaleString('ru-RU')} {pluralRu(count, PLACES)} в каталоге
            </p>
          )}
        </div>
        <Plate photo={categoryPhoto(category)} />
      </header>

      {unavailable && (
        <p className="places-cat__notice" role="status">
          Данные временно недоступны. Попробуйте обновить страницу позже.
        </p>
      )}

      {pois.length > 0 ? (
        // This h2 is structural, not decorative: PoiCard titles are <h3>, so
        // without a level-2 above them the outline jumps h1 -> h3 on every card.
        <section aria-labelledby="places-list-heading">
          <h2 id="places-list-heading" className="sr-only">
            Места в категории
          </h2>
          <PlacesList pois={pois} pageSize={pageSize} linkedRoutesByPoi={linkedRoutesByPoi} />
        </section>
      ) : !unavailable ? (
        <p className="places-cat__empty">В этой категории пока нет опубликованных объектов.</p>
      ) : null}
    </main>
  );
}
