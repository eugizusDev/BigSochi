import Link from 'next/link';

const COLUMNS = [
  {
    title: 'Исследовать',
    links: [
      { href: '/routes', label: 'Готовые маршруты' },
      { href: '/plan', label: 'Планировщик' },
      { href: '/places', label: 'Категории мест' },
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
    links: [{ href: '/features', label: 'Возможности' }],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <span className="site-logo__word">BigSochi</span>
          <p>
            Маршруты Большого Сочи с учётом рельефа. Карты и данные —
            OpenStreetMap, высоты — Mapzen / AWS Open Data.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <nav key={col.title} className="site-footer__col" aria-label={col.title}>
            <h2>{col.title}</h2>
            <ul>
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}
