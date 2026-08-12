import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, verifySessionToken } from './auth';

// Server-component / server-action side session read. Kept separate from auth.ts
// because it depends on next/headers, which is NOT available in the Edge
// middleware where auth.ts's crypto primitives also run.

export async function isAdminAuthenticated(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

// Guard for server actions and any server code that must not run for an
// anonymous caller. Middleware already blocks page navigations, but a server
// ACTION is a POST endpoint that must re-check on its own - never trust that the
// gate upstream ran. Redirects to login when unauthenticated.
export async function requireAdmin(): Promise<void> {
  if (!(await isAdminAuthenticated())) {
    redirect('/admin/login');
  }
}
