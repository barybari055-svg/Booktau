'use client';

export default function ErrorPage({ reset }) {
  return (
    <main className="booking-shell">
      <div className="surface stack" role="alert">
        <h1>Не удалось открыть страницу</h1>
        <p>
          Если вы уже отправили заявку, проверьте запись по личной ссылке или свяжитесь с мастером.
        </p>
        <button className="primary" onClick={() => reset()}>
          Повторить
        </button>
      </div>
    </main>
  );
}
