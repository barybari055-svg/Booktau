import Brand from './brand';
export default function NotFound() {
  return (
    <main className="booking-shell">
      <Brand />
      <section className="surface stack">
        <h1>Страница не найдена</h1>
        <p>Проверьте ссылку или запросите её у мастера.</p>
        <a className="primary" href="/">
          На главную
        </a>
      </section>
    </main>
  );
}
