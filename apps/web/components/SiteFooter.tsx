import Link from 'next/link';
import { Brand } from './Brand';

const COLUMNS = [
  {
    title: 'Исследовать',
    links: [
      { href: '/routes', label: 'Готовые маршруты' },
      { href: '/plan', label: 'Планировщик' },
      { href: '/places', label: 'Категории мест' },
      { href: '/developments', label: 'Новостройки' },
    ],
  },
  {
    title: 'Журнал',
    links: [
      { href: '/blog', label: 'Все статьи' },
      { href: '/blog/odnodnevnyy-marshrut-po-sochi-na-mashine', label: 'Сочи за один день' },
    ],
  },
  {
    title: 'О проекте',
    links: [
      { href: '/features', label: 'Как устроен BigSochi' },
      { href: '/features#feat-data-title', label: 'Источники и авторы' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <Link href="/" prefetch={false} aria-label="BigSochi, на главную"><Brand /></Link>
          <p>
            Маршруты Большого Сочи с учётом рельефа. Карты и данные —
            OpenStreetMap, высоты — Mapzen / AWS Open Data.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <nav key={col.title} className="site-footer__col" aria-label={col.title}>
            <h2>{col.title}</h2>
            <ul>
              {col.title === 'О проекте' && <li><a href="/polet/">Крылья Сочи ↗</a></li>}
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} prefetch={false}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}
