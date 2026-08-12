import Link from 'next/link';
import { listAllArticles } from '@bigsochi/db';
import { getDb } from '../../../../lib/db';

const STATUS_LABEL: Record<string, string> = {
  published: 'Опубликовано',
  draft: 'Черновик',
};

// Russian month names - keeps output locale-independent on the server.
const MONTHS = [
  'янв',
  'фев',
  'мар',
  'апр',
  'мая',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const;

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]} ${year}`;
}

export default async function AdminBlogPage() {
  let articles: Awaited<ReturnType<typeof listAllArticles>> = [];
  let loadError = false;
  try {
    articles = await listAllArticles(getDb());
  } catch {
    loadError = true;
  }

  return (
    <>
      <div className="admin-main__head">
        <h1>Блог</h1>
        <Link href="/admin/blog/new" className="admin-btn admin-btn--primary">
          + Новая статья
        </Link>
      </div>

      {loadError ? (
        <p className="admin-error">База недоступна — список статей не загрузился.</p>
      ) : articles.length === 0 ? (
        <p className="admin-hint">Пока нет ни одной статьи. Создайте первую.</p>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Заголовок</th>
              <th>Статус</th>
              <th>Дата публикации</th>
              <th>Мин. чтения</th>
            </tr>
          </thead>
          <tbody>
            {articles.map((a) => (
              <tr key={a.id}>
                <td>
                  <Link href={`/admin/blog/${a.id}`}>{a.title}</Link>
                </td>
                <td>
                  <span className={`admin-badge admin-badge--${a.status}`}>
                    {STATUS_LABEL[a.status] ?? a.status}
                  </span>
                </td>
                <td>{formatDate(a.publishedAt)}</td>
                <td>{a.readingMinutes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
