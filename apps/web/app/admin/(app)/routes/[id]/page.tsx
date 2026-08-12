import { notFound } from 'next/navigation';
import { findStarterRouteById } from '@bigsochi/db';
import { getDb } from '../../../../../lib/db';
import { RouteEditor } from './RouteEditor';

type Props = { params: Promise<{ id: string }> };

export default async function RouteEditorPage({ params }: Props) {
  const { id } = await params;
  const tilesUrl = process.env.NEXT_PUBLIC_TILES_URL ?? 'http://localhost:8080/sochi.pmtiles';
  if (id === 'new') {
    return <RouteEditor route={null} tilesUrl={tilesUrl} />;
  }
  const route = await findStarterRouteById(getDb(), id);
  if (!route) {
    notFound();
  }
  return <RouteEditor route={route} tilesUrl={tilesUrl} />;
}
