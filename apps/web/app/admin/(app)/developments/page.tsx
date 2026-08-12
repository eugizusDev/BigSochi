import Link from 'next/link';
import { listAllDevelopments } from '@bigsochi/db';
import { PROPERTY_CLASS_LABEL, PROPERTY_TYPE_LABEL, formatPriceRub } from '@bigsochi/domain';
import { getDb } from '../../../../lib/db';

const STATUS_LABEL: Record<string, string> = {
  published: 'Опубликовано',
  draft: 'Черновик',
  archived: 'В архиве',
};

export default async function AdminDevelopmentsPage() {
  let items: Awaited<ReturnType<typeof listAllDevelopments>> = [];
  let loadError = false;
  try {
    items = await listAllDevelopments(getDb());
  } catch {
    loadError = true;
  }

  return (
    <>
      <div className="admin-main__head">
        <h1>Новостройки</h1>
        <Link href="/admin/developments/new" className="admin-btn admin-btn--primary">
          + Новый объект
        </Link>
      </div>

      {loadError ? (
        <p className="admin-error">База недоступна — список объектов не загрузился.</p>
      ) : items.length === 0 ? (
        <p className="admin-hint">
          Пока нет ни одного объекта. Создайте первый или загрузите каталог из исследования:{' '}
          <code>pnpm seed:developments</code>.
        </p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Название</th>
              <th>Застройщик</th>
              <th>Класс</th>
              <th>Тип</th>
              <th>Цена от</th>
              <th>Район</th>
              <th>Координата</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {items.map((d) => (
              <tr key={d.id}>
                <td>
                  <Link href={`/admin/developments/${d.id}`}>{d.name}</Link>
                </td>
                <td>{d.developerName}</td>
                <td>{PROPERTY_CLASS_LABEL[d.propertyClass]}</td>
                <td>{PROPERTY_TYPE_LABEL[d.propertyType]}</td>
                <td>{formatPriceRub(d.priceFromRub) ?? '—'}</td>
                <td>{d.district}</td>
                <td>
                  {/* Precision is surfaced in the list, not just the editor: a
                      street-level pin is the thing an editor should notice and
                      fix, so it must be visible without opening the row. */}
                  {d.geoPrecision === 'exact' ? (
                    'точная'
                  ) : (
                    <span className="admin-badge admin-badge--draft">до улицы</span>
                  )}
                </td>
                <td>
                  <span className={`admin-badge admin-badge--${d.status}`}>
                    {STATUS_LABEL[d.status] ?? d.status}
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
