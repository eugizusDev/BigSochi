'use client';

import { useActionState } from 'react';
import { loginAction, type LoginState } from '../actions';
import { Brand } from '../../../components/Brand';

const INITIAL: LoginState = {};

export function LoginForm({ from }: { from: string }) {
  const [state, action, pending] = useActionState(loginAction, INITIAL);

  return (
    <main className="admin-login">
      <form action={action} className="admin-login__card">
        <a href="/" aria-label="BigSochi, на главную"><Brand /></a>
        <h1>Вход в кабинет</h1>
        <input type="hidden" name="from" value={from} />
        <label>
          Пароль
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            autoFocus
          />
        </label>
        {state.error && (
          <p role="alert" className="admin-login__error">
            {state.error}
          </p>
        )}
        <button type="submit" className="admin-btn admin-btn--primary" disabled={pending}>
          {pending ? 'Проверяем…' : 'Войти'}
        </button>
      </form>
    </main>
  );
}
