import Link from 'next/link';
import { listAllDevelopers, listDeveloperPicks } from '@bigsochi/db';
import { DEVELOPER_SCALE_LABEL } from '@bigsochi/domain';
import { getDb } from '../../../../lib/db';

const STATUS_LABEL: Record<string, string> = {
  published: 'Опубликовано',
  draft: 'Черновик',
  archived: 'В архиве',
};

export default async function AdminDevelopersPage() {
  let developers: Awaited<ReturnType<typeof listAllDevelopers>> = [];
  let picks: Awaited<ReturnType<typeof listDeveloperPicks>> = [];
  let loadError = false;
  try {
    // Both in one round trip each; the pick list carries the project counts
    // that tell an editor which companies can actually be deleted.
    [developers, picks] = await Promise.all([
      listAllDevelopers(getDb()),
      listDeveloperPicks(getDb()),
    ]);
  } catch {
    loadError = true;
  }

  const projectCount = new Map(picks.map((p) => [p.id, p.projectCount]));

  return (
    <>
      <div className="admin-main__head">
        <h1>Застройщики</h1>
        <Link href="/admin/developers/new" className="admin-btn admin-btn--primary">
          + Новый застройщик
        </Link>
      </div>

      {loadError ? (
        <p className="admin-error">База недоступна — список застройщиков не загрузился.</p>
      ) : developers.length === 0 ? (
        <p className="admin-hint">
          Пока нет ни одного застройщика. Объект нельзя создать без него — начните отсюда.
        </p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Название</th>
              <th>Масштаб</th>
              <th>Объектов</th>
              <th>Офис</th>
              <th>Телефон</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {developers.map((dev) => (
              <tr key={dev.id}>
                <td>
                  <Link href={`/admin/developers/${dev.id}`}>{dev.name}</Link>
                </td>
                <td>{DEVELOPER_SCALE_LABEL[dev.scale]}</td>
                <td>{projectCount.get(dev.id) ?? 0}</td>
                <td>{dev.officeLocation ? 'с меткой' : (dev.officeAddress ?? '—')}</td>
                <td>{dev.phones[0] ?? '—'}</td>
                <td>
                  <span className={`admin-badge admin-badge--${dev.status}`}>
                    {STATUS_LABEL[dev.status] ?? dev.status}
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
