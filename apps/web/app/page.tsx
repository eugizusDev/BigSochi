import type { Metadata } from 'next';
import { countPoisByCategory, loadCatalogStats } from '@bigsochi/db';
import type { CatalogStats } from '@bigsochi/db';
import { getDb } from '../lib/db';
import { loadHeroPois } from '../lib/heroPois';
import { Hero } from '../components/landing/Hero';
import { StatBand } from '../components/landing/StatBand';
import { FeatureRow } from '../components/landing/FeatureRow';
import { TerrainFeatureSection } from '../components/landing/TerrainFeatureSection';
import { CategoryGrid } from '../components/landing/CategoryGrid';
import { OfflineVisual } from '../components/landing/FeatureVisuals';

// Rendered per-request via the global force-dynamic in app/layout.tsx (the nonce
// CSP forbids static output). Every figure here is a live catalogue count, so
// per-request rendering keeps the numbers current rather than frozen at deploy.
export const metadata: Metadata = {
  // No `title`: the layout's title.default already IS the home headline, and
  // setting a string title here would trip the "%s - BigSochi" template into
  // doubling the brand. Home just declares its canonical root.
  description:
    'Интерактивная карта Большого Сочи: маршруты с учётом рельефа, профили высот и каталог мест от моря до вершин.',
  alternates: { canonical: '/' },
};

// Fail-soft: a dead DB must not 500 the marketing front door. Each query is
// isolated so a single failure degrades only its own section.
async function loadCounts() {
  try {
    return await countPoisByCategory(getDb());
  } catch (err) {
    console.error('[page] countPoisByCategory failed:', err);
    return [];
  }
}

const EMPTY_STATS: CatalogStats = { total: 0, gems: 0, maxElevationM: null };

async function loadStats(): Promise<CatalogStats> {
  try {
    return await loadCatalogStats(getDb());
  } catch (err) {
    console.error('[page] loadCatalogStats failed:', err);
    return EMPTY_STATS;
  }
}

export default async function HomePage() {
  // All three run in parallel - none depends on another. loadHeroPois is its own
  // fail-soft loader, so losing it costs the terrain scroll section its
  // constellation of places and nothing else on the page.
  const [categoryCounts, stats, heroPois] = await Promise.all([
    loadCounts(),
    loadStats(),
    loadHeroPois(),
  ]);

  return (
    <main className="lp-page">
      <Hero
        totalPois={stats.total}
        gemPois={stats.gems}
        maxElevationM={stats.maxElevationM}
      />

      <StatBand categoryCounts={categoryCounts} />

      {/* One pinned 3D scene telling both the "routes know the terrain" and
          "hidden gems" claims across two scroll-linked panels - see
          TerrainFeatureSection for why this replaced two separate FeatureRow
          entries. */}
      <TerrainFeatureSection pois={heroPois} gemPois={stats.gems} />

      <FeatureRow
        eyebrow="Офлайн-карты"
        title="Работает там, где нет связи"
        body="Карты Большого Сочи на векторных тайлах: скачай один раз, пользуйся без интернета. Рельеф, дороги и POI доступны даже в горах."
        ctaHref="/features"
        ctaLabel="Подробнее о возможностях"
      >
        <OfflineVisual />
      </FeatureRow>

      <CategoryGrid categoryCounts={categoryCounts} />
    </main>
  );
}
