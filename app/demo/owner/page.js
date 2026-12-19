'use client';
import { useState, useEffect } from 'react';
import Brand from '../../brand';
import { demoBookings, demoCancel } from '../../../lib/demo';
import { isFuture } from '../../../lib/availability';
export default function DemoOwner() {
  const [rows, update] = useState([]);
  useEffect(() => {
    const sync = () => update(demoBookings());
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return (
    <main className="booking-shell stack">
      <Brand />
      <div className="demoNote">Демо · Только пробные записи из этого браузера.</div>
      <section className="surface stack">
        <h1>Archa Studio</h1>
        <h2>Расписание салона</h2>
        {!rows.length && <p>Пока нет записей. Откройте страницу клиента и выберите время.</p>}
        {[...rows]
          .sort((a, b) =>
            (a.booking_date + a.booking_time).localeCompare(b.booking_date + b.booking_time),
          )
          .map((row) => (
            <article key={row.id} className="ticket stack">
              <strong>
                {row.booking_date} · {row.booking_time} · {row.staff_name}
              </strong>
              <p>
                {row.service_name} · {row.price} ₸
              </p>
              {row.cancelled ? (
                <span>Отменено</span>
              ) : isFuture(row) ? (
                <button
                  className="danger"
                  onClick={() => {
                    if (confirm('Отменить пробную запись?')) {
                      demoCancel(row.id);
                      update(demoBookings());
                    }
                  }}
                >
                  Отменить запись
                </button>
              ) : (
                <span>Время прошло</span>
              )}
            </article>
          ))}
        <a className="primary wide" href="/demo/booking">
          Записаться как клиент
        </a>
        <a className="link" href="/">
          На главную
        </a>
      </section>
    </main>
  );
}
