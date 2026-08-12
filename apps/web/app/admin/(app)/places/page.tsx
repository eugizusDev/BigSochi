import Link from 'next/link';
import { listAllPois } from '@bigsochi/db';
import { CATEGORY_LABEL } from '@bigsochi/ui';
import type { PoiCategory } from '@bigsochi/domain';
import { getDb } from '../../../../lib/db';

const STATUS_LABEL: Record<string, string> = {
  published: 'Опубликовано',
  draft: 'Черновик',
  archived: 'В архиве',
};

export default async function AdminPlacesPage() {
  let pois: Awaited<ReturnType<typeof listAllPois>> = [];
  let loadError = false;
  try {
    pois = await listAllPois(getDb());
  } catch {
    loadError = true;
  }

  return (
    <>
      <div className="admin-main__head">
        <h1>Места</h1>
        <Link href="/admin/places/new" className="admin-btn admin-btn--primary">
          + Новое место
        </Link>
      </div>

      {loadError ? (
        <p className="admin-error">База недоступна — список мест не загрузился.</p>
      ) : pois.length === 0 ? (
        <p className="admin-hint">Пока нет ни одного места. Создайте первое.</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Название</th>
              <th>Категория</th>
              <th>Уровень</th>
              <th>Статус</th>
              <th>Описание</th>
            </tr>
          </thead>
          <tbody>
            {pois.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/admin/places/${p.id}`}>{p.name}</Link>
                </td>
                <td>{CATEGORY_LABEL[p.category as PoiCategory] ?? p.category}</td>
                <td>{p.tier}</td>
                <td>
                  <span className={`admin-badge admin-badge--${p.status}`}>
                    {STATUS_LABEL[p.status] ?? p.status}
                  </span>
                </td>
                <td>{p.description ? '✓' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
