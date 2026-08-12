import { notFound } from 'next/navigation';
import { findPoiById, listStarterRoutePicks } from '@bigsochi/db';
import { getDb } from '../../../../../lib/db';
import { PoiEditor } from './PoiEditor';

type Props = { params: Promise<{ id: string }> };

export default async function PoiEditorPage({ params }: Props) {
  const { id } = await params;
  const db = getDb();
  // Two queries run in parallel: the POI itself, and the pick list of every
  // starter route the admin might link. Same-page render, both cheap - no
  // reason to serialise.
  if (id === 'new') {
    const routes = await listStarterRoutePicks(db);
    return <PoiEditor poi={null} routes={routes} />;
  }
  const [poi, routes] = await Promise.all([findPoiById(db, id), listStarterRoutePicks(db)]);
  if (!poi) {
    notFound();
  }
  return <PoiEditor poi={poi} routes={routes} />;
}
