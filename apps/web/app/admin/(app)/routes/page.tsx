import Link from 'next/link';
import { listAllStarterRoutes } from '@bigsochi/db';
import { getDb } from '../../../../lib/db';

const STATUS_LABEL: Record<string, string> = {
  published: 'Опубликовано',
  draft: 'Черновик',
};
const MODE_LABEL: Record<string, string> = {
  foot: 'Пешком',
  bike: 'Вело',
  car: 'Авто',
};

export default async function AdminRoutesPage() {
  let routes: Awaited<ReturnType<typeof listAllStarterRoutes>> = [];
  let loadError = false;
  try {
    routes = await listAllStarterRoutes(getDb());
  } catch {
    loadError = true;
  }

  return (
    <>
      <div className="admin-main__head">
        <h1>Маршруты</h1>
        <Link href="/admin/routes/new" className="admin-btn admin-btn--primary">
          + Новый маршрут
        </Link>
      </div>

      {loadError ? (
        <p className="admin-error">База недоступна — список маршрутов не загрузился.</p>
      ) : routes.length === 0 ? (
        <p className="admin-hint">Пока нет ни одного маршрута. Создайте первый.</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Название</th>
              <th>Режим</th>
              <th>Точек</th>
              <th>Позиция</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {routes.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/admin/routes/${r.id}`}>{r.title}</Link>
                </td>
                <td>{MODE_LABEL[r.mode] ?? r.mode}</td>
                <td>{r.waypoints.length}</td>
                <td>{r.position}</td>
                <td>
                  <span className={`admin-badge admin-badge--${r.status}`}>
                    {STATUS_LABEL[r.status] ?? r.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
