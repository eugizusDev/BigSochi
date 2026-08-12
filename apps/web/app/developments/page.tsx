import type { Metadata } from 'next';
import { DevelopmentExplorer } from '../../components/DevelopmentExplorer';
import { loadPublishedDevelopments } from '../../lib/developments';
import '../developments.css';

export const metadata: Metadata = {
  title: 'Новостройки и застройщики Большого Сочи',
  description:
    'Карта новостроек Большого Сочи: жилые комплексы, апарт-отели и курортные кластеры с координатами, ценами, классом и застройщиком. Фильтры по классу, району и продажам через эскроу-счета по 214-ФЗ.',
  alternates: { canonical: '/developments' },
};

// Rendered per-request via the global force-dynamic in app/layout.tsx (the
// nonce CSP forbids static output). Every figure the explorer prints is a live
// catalogue count, so per-request rendering keeps it current.
export default async function DevelopmentsPage() {
  const result = await loadPublishedDevelopments();
  const developments = result.ok ? result.value : [];
  const tilesUrl = process.env.NEXT_PUBLIC_TILES_URL ?? 'http://localhost:8080/sochi.pmtiles';

  return (
    <main className="page page--developments">
      <DevelopmentExplorer
        developments={developments}
        tilesUrl={tilesUrl}
        catalogAvailable={result.ok}
      />
    </main>
  );
}
