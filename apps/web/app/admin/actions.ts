'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_S,
  verifyPassword,
  createSessionToken,
  isAdminConfigured,
} from '../../lib/auth';

export type LoginState = { readonly error?: string };

// Only allow redirecting back to an in-app admin path. Without this an attacker
// could craft ?from=//evil.example to turn login into an open redirect.
function safeFrom(from: string): string {
  return from.startsWith('/admin') && !from.startsWith('//') ? from : '/admin';
}

// secure flag follows the ACTUAL transport, not NODE_ENV: the container runs
// NODE_ENV=production but is reached over plain http on localhost, and a
// secure-only cookie would then never be sent back, silently breaking login.
// Behind a TLS proxy x-forwarded-proto=https flips it on where it belongs.
async function isHttps(): Promise<boolean> {
  return (await headers()).get('x-forwarded-proto') === 'https';
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!isAdminConfigured()) {
    return { error: 'Админ-кабинет не настроен: задайте ADMIN_PASSWORD и AUTH_SECRET.' };
  }
  const password = String(formData.get('password') ?? '');
  const from = safeFrom(String(formData.get('from') ?? '/admin'));

  if (!(await verifyPassword(password))) {
    return { error: 'Неверный пароль' };
  }
  const token = await createSessionToken();
  if (!token) {
    return { error: 'Не удалось создать сессию' };
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: await isHttps(),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_S,
  });
  redirect(from);
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect('/admin/login');
}
