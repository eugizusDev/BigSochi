'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS: readonly { href: string; label: string; exact?: boolean }[] = [
  { href: '/admin', label: 'Обзор', exact: true },
  { href: '/admin/places', label: 'Места' },
  { href: '/admin/routes', label: 'Маршруты' },
  { href: '/admin/developments', label: 'Новостройки' },
  { href: '/admin/developers', label: 'Застройщики' },
  { href: '/admin/blog', label: 'Блог' },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Разделы кабинета">
      {LINKS.map((l) => {
        const active = l.exact ? path === l.href : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? 'page' : undefined}
            className={`admin-sidebar__link${active ? ' admin-sidebar__link--active' : ''}`}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
