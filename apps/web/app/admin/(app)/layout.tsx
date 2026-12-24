import type { ReactNode } from 'react';
import { requireAdmin } from '../../../lib/adminSession';
import { logoutAction } from '../actions';
import { AdminNav } from './AdminNav';
import { Brand } from '../../../components/Brand';

// Authenticated shell for every cabinet page except login. requireAdmin is a
// second gate behind the middleware: a layout is server-rendered per request, so
// re-checking here means a misconfigured matcher can never leak a protected page.
export default async function AdminAppLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-sidebar__brand" href="/" aria-label="BigSochi, на главную"><Brand /></a>
        <AdminNav />
        <div className="admin-sidebar__spacer" />
        <form action={logoutAction}>
          <button type="submit" className="admin-logout">
            Выйти
          </button>
        </form>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
