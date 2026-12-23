import type { Metadata } from 'next';
import { RouteExplorer } from '../../components/RouteExplorer';
import { loadPublishedPois } from '../../lib/pois';
import { loadPublishedDevelopments } from '../../lib/developments';
import '../developments.css';
import '../relief.css';
import '../sun.css';

export const metadata: Metadata = {
  title: 'Планировщик маршрутов',
  description:
    'Постройте маршрут по Большому Сочи с учётом рельефа: профиль высот, время в пути, набор высоты и подсказки о местах рядом с маршрутом.',
  alternates: { canonical: '/plan' },
};

// Fullscreen planner - the map takes the full viewport under the site header
// and every functional element (search, panel, controls, offline packs) floats
// over it. No heading, no prose intro: the /features and blog pages carry
// discoverability copy; the planner earns its screen by being the tool.
export default async function PlanPage() {
  // Independent loads: the developments overlay is opt-in, so its failure must
  // not cost the planner its POIs (or vice versa). Parallel because neither
  // depends on the other.
  const [result, developmentsResult] = await Promise.all([
    loadPublishedPois(),
    loadPublishedDevelopments(),
  ]);
  const pois = result.ok ? result.value : [];
  const developments = developmentsResult.ok ? developmentsResult.value : [];
  const tilesUrl = process.env.NEXT_PUBLIC_TILES_URL ?? 'http://localhost:8080/sochi.pmtiles';

  return (
    <main className="page page--planner">
      <h1 className="sr-only">Карта и планировщик маршрутов Большого Сочи</h1>
      <RouteExplorer
        pois={pois}
        tilesUrl={tilesUrl}
        developments={developments}
        catalogAvailable={result.ok}
      />
    </main>
  );
}
