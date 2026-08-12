import Link from 'next/link';
import {
  countPoisByStatus,
  listAllStarterRoutes,
  listAllArticles,
  countDevelopmentsByStatus,
  listDeveloperPicks,
} from '@bigsochi/db';
import { getDb } from '../../../lib/db';

// The dashboard tolerates a cold/absent DB: each count fails soft to 0 rather
// than 500-ing the whole cabinet, so an editor can still reach the sub-sections.
async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

export default async function AdminDashboard() {
  const db = getDb();
  const [poiCounts, routes, articles, developmentCounts, developers] = await Promise.all([
    safe(countPoisByStatus(db), []),
    safe(listAllStarterRoutes(db), []),
    safe(listAllArticles(db), []),
    safe(countDevelopmentsByStatus(db), []),
    safe(listDeveloperPicks(db), []),
  ]);

  const poiTotal = poiCounts.reduce((sum, r) => sum + r.count, 0);
  const poiPublished = poiCounts.find((r) => r.status === 'published')?.count ?? 0;
  const routesPublished = routes.filter((r) => r.status === 'published').length;
  const articlesPublished = articles.filter((a) => a.status === 'published').length;
  const developmentTotal = developmentCounts.reduce((sum, r) => sum + r.count, 0);
  const developmentPublished = developmentCounts.find((r) => r.status === 'published')?.count ?? 0;
  const developersPublished = developers.filter((d) => d.status === 'published').length;

  return (
    <>
      <div className="admin-main__head">
        <h1>Обзор</h1>
      </div>
      <div className="admin-cards">
        <Link href="/admin/places" className="admin-card">
          <div className="admin-card__num">{poiTotal}</div>
          <div className="admin-card__label">Мест · {poiPublished} опубликовано</div>
        </Link>
        <Link href="/admin/routes" className="admin-card">
          <div className="admin-card__num">{routes.length}</div>
          <div className="admin-card__label">Маршрутов · {routesPublished} опубликовано</div>
        </Link>
        <Link href="/admin/developments" className="admin-card">
          <div className="admin-card__num">{developmentTotal}</div>
          <div className="admin-card__label">Новостроек · {developmentPublished} опубликовано</div>
        </Link>
        <Link href="/admin/developers" className="admin-card">
          <div className="admin-card__num">{developers.length}</div>
          <div className="admin-card__label">Застройщиков · {developersPublished} опубликовано</div>
        </Link>
        <Link href="/admin/blog" className="admin-card">
          <div className="admin-card__num">{articles.length}</div>
          <div className="admin-card__label">Статей · {articlesPublished} опубликовано</div>
        </Link>
      </div>
    </>
  );
}
