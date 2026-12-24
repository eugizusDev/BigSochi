import type { Metadata } from 'next';
import Link from 'next/link';
import { countPoisByCategory } from '@bigsochi/db';
import { poiTone } from '@bigsochi/ui/poiVisual';
import { Panorama } from '../../components/Editorial';
import { categoryPhoto, photoUrl } from '../../lib/photography';
import { getDb } from '../../lib/db';
import {
  BIGSOCHI_DESTINATION_ID,
  BIGSOCHI_ORG_ID,
  BIGSOCHI_WEBSITE_ID,
} from '../../lib/ecosystem';
import { safeJsonLd } from '../../lib/jsonLd';
import { CATEGORY_ENTRIES, collectionNames } from '../../lib/placeCategories';
import { pluralRu, PLACES } from '../../lib/plural';
import { publicPageAlternates } from '../../lib/seoMeta';
import { SITE_URL, absoluteUrl } from '../../lib/siteUrl';

// Rendered per-request via the global force-dynamic in app/layout.tsx (the nonce
// CSP forbids static output). Every figure here is a live catalogue count, so
// per-request rendering keeps the numbers current rather than frozen at deploy.
// generateMetadata, not a static object: the description quotes the catalogue
// size, and a hardcoded "2 500+" becomes a false claim the next time the OSM
// importer runs. The count comes from the same query the page body renders.
export async function generateMetadata(): Promise<Metadata> {
  const counts = await loadCounts();
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const scale =
    total > 0
      ? `${total.toLocaleString('ru-RU')} ${pluralRu(total, PLACES)}`
      : 'Каталог мест';
  const description = `${scale} Большого Сочи: водопады, пещеры, смотровые площадки, рестораны и музеи. Выберите категорию и исследуйте регион с координатами и профилями высот.`;

  return {
    // Bare title - layout template appends " - BigSochi".
    title: 'Места Большого Сочи — каталог по категориям',
    description,
    alternates: publicPageAlternates('/places'),
    openGraph: {
      type: 'website',
      siteName: 'BigSochi',
      locale: 'ru_RU',
      url: '/places',
      title: 'Места Большого Сочи — каталог по категориям',
      description,
      images: [photoUrl('beach')],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'Места Большого Сочи — каталог по категориям',
      description,
      images: [photoUrl('beach')],
    },
  };
}

// Tone -> design-token colour for the category accent stripe.
const TONE_COLOR: Record<string, string> = {
  water: 'var(--color-azure)',
  nature: 'var(--color-emerald)',
  built: 'var(--color-slate-raised)',
};

// SVG icon paths - same set used by CategoryGrid on the landing page so the
// two surfaces feel consistent without importing from the component tree.
const CATEGORY_ICON: Record<string, string> = {
  waterfall:
    'M12 3 C12 3 8 8 8 13 C8 18 10 20 12 22 C14 20 16 18 16 13 C16 8 12 3 12 3Z M9 14 C9 14 6 16 5 19 M15 14 C15 14 18 16 19 19',
  viewpoint: 'M12 5 L22 19 H2 Z M12 5 V3 M7 19 V22 M17 19 V22 M2 19 H22',
  trail: 'M3 20 Q8 14 12 16 Q16 18 21 12 M5 17 L3 20 M19 9 L21 12',
  beach: 'M2 17 Q12 10 22 17 M12 10 V6 M8 5 Q12 2 16 5 M4 20 H20',
  park: 'M12 3 L12 21 M6 10 Q12 5 18 10 M5 15 Q12 10 19 15',
  museum:
    'M3 9 L12 3 L21 9 V10 H3 V9Z M5 10 V19 M9 10 V19 M15 10 V19 M19 10 V19 M3 19 H21',
  restaurant:
    'M8 3 V11 C8 13.2 9.8 15 12 15 C14.2 15 16 13.2 16 11 V3 M12 15 V21 M8 21 H16 M6 3 V7',
  cave: 'M3 21 Q6 10 12 8 Q18 10 21 21 H3Z M9 21 Q10 16 12 15 Q14 16 15 21',
  glamping: 'M12 3 L22 18 H2 L12 3Z M8 18 V21 M16 18 V21 M7 12 H17',
  resort:
    'M4 21 V12 Q4 5 12 5 Q20 5 20 12 V21 M1 21 H23 M10 21 V16 Q10 14 12 14 Q14 14 14 16 V21',
  other: 'M12 12 m-8 0 a8 8 0 1 0 16 0 a8 8 0 1 0-16 0 M12 8 V12 L15 14',
};

// Isolated loader: index page stays up even if the DB is unavailable.
async function loadCounts(): Promise<Map<string, number>> {
  try {
    const rows = await countPoisByCategory(getDb());
    return new Map(rows.map((r) => [r.category, r.count]));
  } catch (err) {
    console.error('[places] countPoisByCategory failed:', err);
    return new Map();
  }
}

export default async function PlacesIndexPage() {
  const counts = await loadCounts();

  // Only show categories that have at least one published POI.
  const visible = CATEGORY_ENTRIES.filter((e) => (counts.get(e.category) ?? 0) > 0);
  const totalPois = [...counts.values()].reduce((s, n) => s + n, 0);
  const dbUnavailable = counts.size === 0;
  const shownCategories = dbUnavailable ? CATEGORY_ENTRIES : visible;

  const placesUrl = absoluteUrl('/places');
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${placesUrl}#page`,
        url: placesUrl,
        name: 'Места Большого Сочи — каталог по категориям',
        inLanguage: 'ru-RU',
        isPartOf: { '@id': BIGSOCHI_WEBSITE_ID },
        about: { '@id': BIGSOCHI_DESTINATION_ID },
        publisher: { '@id': BIGSOCHI_ORG_ID },
        mainEntity: {
          '@type': 'ItemList',
          '@id': `${placesUrl}#categories`,
          numberOfItems: shownCategories.length,
          itemListElement: shownCategories.map((entry, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: entry.copy.h1,
            url: absoluteUrl(`/places/${entry.slug}`),
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${placesUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Главная', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'Места', item: placesUrl },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <main className="page places-index">
        <Panorama section="Каталог мест" photo="beach" title={<>Места <em>Большого Сочи</em></>}>
          {dbUnavailable ? (
            <p className="places-index__lead places-index__lead--warn">
              Каталог временно недоступен - данные о количестве мест не загружены. Выберите
              категорию, чтобы посмотреть содержимое.
            </p>
          ) : (
            <p>
              {totalPois.toLocaleString('ru-RU')} {pluralRu(totalPois, PLACES)} в каталоге ·{' '}
              {visible.length} категорий. От пляжей у порта до троп Кавказа.
            </p>
          )}
        </Panorama>

        <ul className="places-index__grid" role="list">
          {shownCategories.map((entry) => {
            const count = counts.get(entry.category) ?? 0;
            const tone = poiTone(entry.category);
            const color = TONE_COLOR[tone] ?? TONE_COLOR['built'];
            const icon = CATEGORY_ICON[entry.category] ?? CATEGORY_ICON['other'];
            const label = collectionNames[entry.category];

            return (
              <li key={entry.slug}>
                <Link
                  href={`/places/${entry.slug}`}
                  prefetch={false}
                  className="places-tile"
                  style={{ '--places-tone': color } as React.CSSProperties}
                  aria-label={`${label} — ${count > 0 ? `${count.toLocaleString('ru-RU')} ${pluralRu(count, PLACES)}` : 'смотреть'}`}
                >
                  <span className="tile-photo">
                    <img
                      width="160"
                      height="120"
                      loading="lazy"
                      src={photoUrl(categoryPhoto(entry.slug), true)}
                      alt=""
                    />
                  </span>
                  <span className="places-tile__icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="22"
                      height="22"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d={icon} />
                    </svg>
                  </span>

                  <span className="places-tile__body">
                    <span className="places-tile__label">{label}</span>
                    <span className="places-tile__intro">{entry.copy.h1}</span>
                  </span>

                  {count > 0 && (
                    <span className="places-tile__count" aria-hidden="true">
                      {count.toLocaleString('ru-RU')}
                    </span>
                  )}
                  <span className="tile-arrow" aria-hidden="true">
                    ↗
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
