import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './admin.css';

// Wraps EVERY /admin route, login included. The authenticated shell (sidebar)
// lives in the (app) route group so the login page is not dressed in logged-in
// chrome. noindex: the cabinet must never appear in search results.
export const metadata: Metadata = {
  title: 'Кабинет - BigSochi',
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return <div className="admin">{children}</div>;
}
