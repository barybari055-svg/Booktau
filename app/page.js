import Brand from './brand';
import { publicIntakeReady } from '../lib/supabase/client';
export default function Home() {
  const ready = publicIntakeReady();
  return (
    <main className="home">
      <header className="between">
        <Brand />
        <nav className="inlineBtns">
          {ready && (
            <a className="link" href="/login">
              Войти
            </a>
          )}
          <a className="secondary" href={ready ? '/signup' : '/demo/owner'}>
            {ready ? 'Создать страницу' : 'Демо салона'}
          </a>
        </nav>
      </header>
      <section className="hero">
        <div>
          <p className="eyebrow">Для салонов и барбершопов Казахстана</p>
          <h1>
            Пока вы заняты,
            <br />
            <em>клиенты сами выбирают время.</em>
          </h1>
          <p>
            Одна ссылка для записи в WhatsApp и Instagram. Клиенты выбирают услугу, мастера и время.
            Вы видите записи всей команды в одном кабинете.
          </p>
          <div className="inlineBtns">
            <a className="primary" href={ready ? '/signup' : '/demo/booking'}>
              {ready ? 'Создать страницу' : 'Попробовать запись'}
            </a>
            <a className="link" href={ready ? '/demo/booking' : '#how'}>
              {ready ? 'Демо для клиентов' : 'Как это работает'}
            </a>
          </div>
        </div>
        <div className="showcase">
          <svg viewBox="0 0 520 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
              <pattern id="ridge" width="64" height="32" patternUnits="userSpaceOnUse">
                <path d="M0 32 32 0l32 32" stroke="#8baf96" strokeWidth="1" fill="none" />
              </pattern>
            </defs>
            <rect width="520" height="520" fill="#17483f" />
            <circle cx="397" cy="116" r="72" fill="#edb270" />
            <path d="M0 210 183 40 293 184 330 145 520 349V520H0Z" fill="#276258" />
            <path
              d="M0 210 183 40 293 184 330 145 520 349V520H0Z"
              fill="url(#ridge)"
              opacity=".55"
            />
            <path d="M0 450 198 230 300 350 439 210 520 303V520H0Z" fill="#10372f" />
            <path d="M0 366 122 274 316 520H0" fill="#417c68" />
          </svg>
          <a className="mock" href="/demo/booking" aria-label="Открыть демо записи">
            <div className="between">
              <b>Archa Studio</b>
              <small>Демо</small>
            </div>
            <div className="summary">
              <div className="between">
                <b>Стрижка</b>
                <strong>5 000 ₸</strong>
              </div>
              <p>45 мин · Али</p>
            </div>
            <b>Выберите время</b>
            <div className="mock-grid">
              {['10:00', '11:30', '12:00', '14:30', '16:00', '17:30'].map((v) => (
                <span key={v}>{v}</span>
              ))}
            </div>
            <span className="primary wide">Открыть демо</span>
          </a>
        </div>
      </section>
      <section id="how" className="how">
        {[
          [
            'Настройте страницу',
            'Добавьте мастеров, услуги и цены. Укажите смены и выходные каждого мастера.',
          ],
          [
            'Поделитесь ссылкой',
            'Поместите её в профиль или отправьте клиенту. Для записи ему не нужен аккаунт.',
          ],
          [
            'Ведите расписание',
            'Проверяйте новые записи в кабинете и связывайтесь с клиентами напрямую.',
          ],
        ].map(([h, p], i) => (
          <article key={h}>
            <span>0{i + 1}</span>
            <h2>{h}</h2>
            <p>{p}</p>
          </article>
        ))}
      </section>
      <footer className="between">
        <Brand />
        <a href="/privacy">Конфиденциальность</a>
      </footer>
    </main>
  );
}
