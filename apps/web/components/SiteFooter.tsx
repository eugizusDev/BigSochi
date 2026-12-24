import Link from 'next/link';
import { DOMAVOICE_BRAND_URL, DOMAVOICE_PRO_URL } from '../lib/ecosystem';
import { Brand } from './Brand';

type FooterLink = {
  readonly href: string;
  readonly label: string;
  readonly external?: boolean;
};

const COLUMNS: readonly { readonly title: string; readonly links: readonly FooterLink[] }[] = [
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
      { href: '/feed.xml', label: 'RSS-лента', external: true },
      { href: '/llms.txt', label: 'Карта для ИИ (llms.txt)', external: true },
    ],
  },
  {
    title: 'О проекте',
    links: [
      { href: '/polet/', label: 'Крылья Сочи ↗', external: true },
      { href: '/features', label: 'Как устроен BigSochi' },
      { href: '/features#feat-data-title', label: 'Источники и авторы' },
      { href: DOMAVOICE_BRAND_URL, label: 'Экосистема DomaVoice ↗', external: true },
      { href: DOMAVOICE_PRO_URL, label: 'DomaVoice Pro (B2B) ↗', external: true },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__brand">
          <Link href="/" prefetch={false} aria-label="BigSochi, на главную">
            <Brand />
          </Link>
          <p>
            Маршруты Большого Сочи с учётом рельефа. Карты и данные — OpenStreetMap, высоты — Mapzen
            / AWS Open Data.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <nav key={col.title} className="site-footer__col" aria-label={col.title}>
            <h2>{col.title}</h2>
            <ul>
              {col.links.map((l) => (
                <li key={l.href}>
                  {l.external ? (
                    <a href={l.href}>{l.label}</a>
                  ) : (
                    <Link href={l.href} prefetch={false}>
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}
