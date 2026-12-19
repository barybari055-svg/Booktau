'use client';
import { useState, useEffect } from 'react';
import Brand from './brand';
import { createClient, isSupabaseConfigured, publicIntakeReady } from '../lib/supabase/client';

const db = createClient();
const titles = {
  signup: 'Создать кабинет',
  login: 'Войти в кабинет',
  forgot: 'Восстановить доступ',
  reset: 'Новый пароль',
};

export default function Account({ mode }) {
  const [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false),
    [session, ready] = useState(null);
  const signup = mode === 'signup',
    reset = mode === 'reset',
    forgot = mode === 'forgot';
  const configured = signup ? publicIntakeReady() : isSupabaseConfigured();
  useEffect(() => {
    if (!configured) return;
    if (mode === 'login') {
      db.auth
        .getSession()
        .then(({ data }) => {
          if (data.session) location.replace('/dashboard');
        })
        .catch(() => {});
      return;
    }
    if (!reset) return;
    let live = true;
    // getSession waits for the browser client's initial PKCE exchange.
    db.auth
      .getSession()
      .then(({ data }) => {
        if (live) ready(!!data.session);
      })
      .catch(() => {
        if (live) ready(false);
      });
    return () => {
      live = false;
    };
  }, [mode, reset, configured]);
  async function submit(e) {
    e.preventDefault();
    if (loading) return;
    const f = new FormData(e.currentTarget);
    const email = f.get('email')?.trim(),
      password = f.get('password');
    setError('');
    setLoading(true);
    try {
      if (signup) {
        if (!f.has('consent')) return;
        const { data, error } = await db.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: location.origin + '/login',
            data: { consented_at: new Date().toISOString() },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setMessage(
            'Проверьте почту и подтвердите адрес, затем войдите в кабинет. Если у вас уже есть аккаунт, просто войдите.',
          );
          return;
        }
      } else if (forgot) {
        const { error } = await db.auth.resetPasswordForEmail(email, {
          redirectTo: location.origin + '/reset-password',
        });
        if (error) throw error;
        setMessage(
          'Если аккаунт существует, на эту почту придёт ссылка для смены пароля. Откройте её в том же браузере.',
        );
        return;
      } else if (reset) {
        if (password !== f.get('repeat')) {
          setError('Пароли не совпадают.');
          return;
        }
        const { error } = await db.auth.updateUser({ password });
        if (error) throw error;
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      location.assign('/dashboard');
    } catch (err) {
      setError(
        err.status === 429
          ? 'Слишком много попыток. Попробуйте позже.'
          : mode === 'login'
            ? 'Не удалось войти. Проверьте почту, пароль и подтверждение адреса.'
            : 'Не удалось выполнить запрос. Проверьте данные и соединение.',
      );
    } finally {
      setLoading(false);
    }
  }
  return (
    <main className="booking-shell">
      <Brand />
      <div className="surface stack">
        <h1>{titles[mode]}</h1>
        {!configured ? (
          <>
            <p>Для этой версии доступен только деморежим.</p>
            <a className="primary" href="/demo/booking">
              Попробовать запись
            </a>
          </>
        ) : message ? (
          <p role="status">{message}</p>
        ) : reset && session === null ? (
          <p>Проверяем ссылку…</p>
        ) : reset && !session ? (
          <a className="link" href="/forgot-password">
            Ссылка недействительна. Запросить новую
          </a>
        ) : (
          <form className="stack" onSubmit={submit}>
            {signup && <p>Подтвердите почту, затем укажите название и услуги в кабинете.</p>}
            {!reset && (
              <label>
                Электронная почта
                <input name="email" type="email" required autoComplete="email" />
              </label>
            )}
            {!forgot && (
              <label>
                {signup || reset ? 'Пароль (от 8 символов)' : 'Пароль'}
                <input
                  name="password"
                  type="password"
                  autoComplete={signup || reset ? 'new-password' : 'current-password'}
                  minLength={signup || reset ? 8 : 1}
                  required
                />
              </label>
            )}
            {reset && (
              <label>
                Повторите пароль
                <input name="repeat" type="password" autoComplete="new-password" required />
              </label>
            )}
            {signup && (
              <label className="check">
                <input name="consent" type="checkbox" required />
                <span>
                  Согласен на обработку данных для ведения записи.{' '}
                  <a href="/privacy" target="_blank" rel="noreferrer">
                    Конфиденциальность
                  </a>
                </span>
              </label>
            )}
            {error && (
              <p className="warning" role="alert">
                {error}
              </p>
            )}
            <button className="primary wide" disabled={loading}>
              {loading
                ? 'Подождите…'
                : forgot
                  ? 'Отправить ссылку'
                  : reset
                    ? 'Сохранить пароль'
                    : titles[mode]}
            </button>
          </form>
        )}
        <div className="between wrap">
          {mode === 'login' ? (
            <>
              <a className="link" href="/forgot-password">
                Забыли пароль?
              </a>
              <a className="link" href="/signup">
                Регистрация
              </a>
            </>
          ) : (
            <a className="link" href="/login">
              Войти в кабинет
            </a>
          )}
        </div>
      </div>
    </main>
  );
}
