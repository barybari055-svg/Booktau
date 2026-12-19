'use client';
import { useState, useEffect, useRef } from 'react';
import { createClient, publicIntakeReady } from '../../lib/supabase/client';
import { createShopForOwner } from '../../lib/shop';
import { toMinutes, addDays, isFuture, localDateStr } from '../../lib/availability';
import { phoneNumber, validDay } from '../../lib/appointments';
import Brand from '../brand';

const db = createClient();
const week = {
  mon: 'Понедельник',
  tue: 'Вторник',
  wed: 'Среда',
  thu: 'Четверг',
  fri: 'Пятница',
  sat: 'Суббота',
  sun: 'Воскресенье',
};
const categories = {
  barbershop: 'Барбершоп',
  beauty_salon: 'Салон красоты',
  nail_studio: 'Маникюр',
  massage_spa: 'Массаж и спа',
  tutor: 'Обучение',
  photographer: 'Фотография',
  other: 'Другое',
};
const unwrap = ({ data, error }) => {
  if (error || data == null) throw error || Error();
  return data;
};
const money = (n) => n.toLocaleString('ru-RU') + ' ₸';
const dateLabel = (d) =>
  new Date(d + 'T12:00Z').toLocaleDateString('ru-KZ', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    weekday: 'short',
  });

function Hours({ item, save, saving }) {
  const [day, set] = useState(item);
  const change = (patch) => set((old) => ({ ...old, ...patch }));
  const input = (title, key) => (
    <label>
      {title}
      <input
        type="time"
        required
        aria-label={week[item.day_key] + ' ' + title}
        value={day[key] || ''}
        onChange={(e) => change({ [key]: e.target.value })}
      />
    </label>
  );
  const dirty = ['open_time', 'close_time', 'lunch_start', 'lunch_end', 'closed'].some(
    (k) => item[k] !== day[k],
  );
  return (
    <form
      className="panelLine stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (validDay(day)) save(day);
      }}
    >
      <div className="between">
        <b>{week[item.day_key]}</b>
        <label className="check">
          <input
            type="checkbox"
            checked={day.closed}
            onChange={(e) => change({ closed: e.target.checked })}
          />
          Выходной
        </label>
      </div>
      {!day.closed && (
        <>
          <div className="pair">
            {input('Начало', 'open_time')}
            {input('Конец', 'close_time')}
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={day.lunch_start !== null}
              onChange={(e) =>
                change(
                  e.target.checked
                    ? { lunch_start: '13:00', lunch_end: '14:00' }
                    : { lunch_start: null, lunch_end: null },
                )
              }
            />
            Перерыв
          </label>
          {day.lunch_start !== null && (
            <div className="pair">
              {input('С', 'lunch_start')}
              {input('До', 'lunch_end')}
            </div>
          )}
        </>
      )}
      {dirty &&
        (!validDay(day) ? (
          <p className="warning">Проверьте порядок часов. Перерыв должен быть в пределах смены.</p>
        ) : (
          <button className="primary" disabled={saving}>
            Сохранить день
          </button>
        ))}
    </form>
  );
}
function ServiceForm({ initial, save, cancel, saving }) {
  return (
    <form
      className="ticket stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const values = new FormData(form);
        const payload = {
          name: values.get('name').trim(),
          price: Number(values.get('price')),
          duration_minutes: Number(values.get('duration')),
        };
        if (await save(payload)) form.reset();
      }}
    >
      <label>
        Название услуги
        <input
          name="name"
          required
          maxLength={80}
          defaultValue={initial?.name}
          placeholder="Стрижка"
        />
      </label>
      <div className="pair">
        <label>
          Цена, ₸
          <input
            name="price"
            required
            type="number"
            min={0}
            max={100000000}
            defaultValue={initial?.price}
          />
        </label>
        <label>
          Время, мин
          <input
            name="duration"
            required
            type="number"
            min={1}
            max={720}
            defaultValue={initial?.duration_minutes || 30}
          />
        </label>
      </div>
      <div className="inlineBtns">
        <button disabled={saving} className="primary">
          {initial ? 'Сохранить' : 'Добавить услугу'}
        </button>
        {initial && (
          <button type="button" onClick={cancel} className="secondary">
            Закрыть
          </button>
        )}
      </div>
    </form>
  );
}
function SpecialistForm({ person, services, save, saving, cancel }) {
  const [all, setAll] = useState(person?.service_ids == null);
  return (
    <form
      className="ticket stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const values = new FormData(form);
        const payload = {
          name: values.get('name').trim(),
          active: values.has('active'),
          service_ids: all ? null : values.getAll('services'),
        };
        if (await save(payload)) {
          form.reset();
          setAll(true);
        }
      }}
    >
      <label>
        Имя мастера
        <input
          name="name"
          required
          maxLength={60}
          defaultValue={person?.name}
          placeholder="Например, Дана"
        />
      </label>
      <fieldset className="stack">
        <legend>Услуги мастера</legend>
        <label className="check">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Все услуги, включая новые
        </label>
        {!all &&
          services.map((s) => (
            <label key={s.id} className="check">
              <input
                type="checkbox"
                name="services"
                value={s.id}
                defaultChecked={person?.service_ids?.includes(s.id)}
              />
              {s.name}
            </label>
          ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" name="active" defaultChecked={person?.active ?? false} />
        Принимать записи к этому мастеру
      </label>
      <div className="inlineBtns">
        <button disabled={saving} className="primary">
          {person ? 'Сохранить мастера' : 'Добавить мастера'}
        </button>
        {person && (
          <button type="button" onClick={cancel} className="secondary">
            Закрыть
          </button>
        )}
      </div>
    </form>
  );
}

function Visit({ booking: b, shop, cancel, saving }) {
  const cancelled = Boolean(b.cancelled_at);
  const when = dateLabel(b.booking_date) + ' в ' + b.booking_time;
  const phone = phoneNumber(b.customer_phone);
  const text =
    shop.name +
    ' · ' +
    b.staff_name +
    ' · ' +
    b.service_name +
    ', ' +
    when +
    '. ' +
    (cancelled ? 'Запись отменена.' : 'Ждём вас! ' + (shop.address || ''));
  return (
    <article className="panelLine stack">
      <div className="between">
        <h3>
          {b.booking_time} · {dateLabel(b.booking_date)}
        </h3>
        <strong>{cancelled ? 'Отменено' : money(b.price)}</strong>
      </div>
      <p>
        Мастер · <b>{b.staff_name}</b>
      </p>
      <p>
        <b>{b.customer_name}</b> · {b.service_name} · {b.duration_minutes} мин
      </p>
      <div className="inlineBtns">
        {phone ? (
          <>
            <a className="secondary" href={'tel:' + phone}>
              {phone}
            </a>
            <a
              className="secondary"
              href={'https://wa.me/' + phone.slice(1) + '?text=' + encodeURIComponent(text)}
              target="_blank"
              rel="noreferrer"
            >
              WhatsApp
            </a>
          </>
        ) : (
          <span>{b.customer_phone}</span>
        )}
        {!cancelled && isFuture(b) && (
          <button
            className="danger"
            disabled={saving}
            onClick={() => {
              if (confirm('Отменить запись ' + when + '? Сообщите об отмене клиенту отдельно.'))
                cancel();
            }}
          >
            Отменить
          </button>
        )}
      </div>
    </article>
  );
}

export default function Dashboard() {
  const [user, setUser] = useState(null),
    [shop, setShop] = useState(null),
    [loading, setLoading] = useState(true);
  const [team, setTeam] = useState([]),
    [person, setPerson] = useState(''),
    [shift, setShift] = useState(''),
    [specialist, setSpecialist] = useState('');
  const [hours, setHours] = useState([]),
    [services, setServices] = useState([]),
    [blocked, setBlocked] = useState([]);
  const [holds, setHolds] = useState([]);
  const [visits, setVisits] = useState([]),
    [failed, setFailed] = useState(false),
    [tab, setTab] = useState(0);
  const [alert, setAlert] = useState(''),
    [note, setNote] = useState(''),
    [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('upcoming'),
    [editing, edit] = useState(''),
    [updated, setUpdated] = useState('');
  const lock = useRef(false),
    generation = useRef(0),
    last = useRef(null);
  const url = shop ? window.location.origin + '/' + shop.slug : '';
  // Page through busy salons without silently truncating at the API row limit.
  async function upcoming(table, columns, id) {
    const out = [],
      today = localDateStr();
    for (;;) {
      const batch = unwrap(
        await db
          .from(table)
          .select(columns)
          .eq('shop_id', id)
          .gte('booking_date', today)
          .order('booking_date')
          .order('booking_time')
          .order('id')
          .range(out.length, out.length + 249),
      );
      out.push(...batch);
      if (batch.length < 250) return out;
    }
  }
  async function fetchVisits(id) {
    const current = ++generation.current;
    try {
      const [rows, offline] = await Promise.all([
        upcoming(
          'bookings',
          'id,staff_id,staff_name,booking_date,booking_time,customer_name,customer_phone,price,duration_minutes,service_name,cancelled_at',
          id,
        ),
        upcoming('staff_holds', '*', id),
      ]);
      if (current !== generation.current) return;
      const signature = rows.map((b) => b.id + String(b.cancelled_at)).join(',');
      if (last.current !== null && last.current !== signature)
        setNote('Расписание обновилось. Проверьте записи.');
      last.current = signature;
      setVisits(rows);
      setHolds(offline);
      setFailed(false);
      setUpdated(
        new Date().toLocaleTimeString('ru', {
          timeZone: 'Asia/Almaty',
          hour: '2-digit',
          minute: '2-digit',
        }),
      );
    } catch {
      if (current === generation.current) setFailed(true);
    }
  }
  useEffect(() => {
    let current = true;
    (async () => {
      const { data, error } = await db.auth.getUser();
      if (error || !data.user) {
        window.location.replace('/login');
        return;
      }
      const { data: profile, error: err } = await db
        .from('shops')
        .select('*')
        .eq('owner_id', data.user.id)
        .maybeSingle();
      if (err) throw err;
      if (!current) return;
      if (profile) {
        const [h, s, d, m] = (
          await Promise.all([
            db.from('shop_hours').select('*').eq('shop_id', profile.id),
            db.from('services').select('*').eq('shop_id', profile.id).order('created_at'),
            db
              .from('blocked_dates')
              .select('*')
              .eq('shop_id', profile.id)
              .gte('date', localDateStr())
              .order('date'),
            db.from('staff').select('*').eq('shop_id', profile.id).order('created_at'),
          ])
        ).map(unwrap);
        if (!current) return;
        setTeam(m);
        setShift(m[0]?.id || '');
        setHours(h);
        setServices(s);
        setBlocked(d);
        setShop(profile);
        await fetchVisits(profile.id);
      }
      if (current) {
        setUser(data.user);
        setLoading(false);
      }
    })().catch(() => {
      if (current) {
        setAlert('Не удалось загрузить кабинет. Проверьте подключение и настройки базы.');
        setLoading(false);
      }
    });
    return () => {
      current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => {
    if (!shop) return;
    const update = () => {
      if (!document.hidden) fetchVisits(shop.id);
    };
    const timer = setInterval(update, 30000);
    window.addEventListener('focus', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', update);
    };
  }, [shop]);
  async function save(action, success = 'Сохранено') {
    if (lock.current) return false;
    lock.current = true;
    setSaving(true);
    setAlert('');
    setNote('');
    try {
      await action();
      setNote(success);
      return true;
    } catch (err) {
      setAlert(
        err?.friendly || 'Не удалось сохранить. Проверьте данные и подключение, затем повторите.',
      );
      return false;
    } finally {
      setSaving(false);
      lock.current = false;
    }
  }
  function invalid(friendly) {
    throw { friendly };
  }
  const updateDay = (day) =>
    save(async () => {
      const { closed, open_time, close_time, lunch_start, lunch_end } = day;
      const result = unwrap(
        await db
          .from('shop_hours')
          .update({ closed, open_time, close_time, lunch_start, lunch_end })
          .eq('id', day.id)
          .select()
          .single(),
      );
      setHours((list) => list.map((h) => (h.id === day.id ? result : h)));
    }, 'Часы сохранены. Существующие записи остались в расписании.');
  const saveService = (payload, id) =>
    save(async () => {
      if (!payload.name) invalid('Укажите название услуги.');
      const query = id
        ? db.from('services').update(payload).eq('id', id)
        : db.from('services').insert({ ...payload, shop_id: shop.id });
      const row = unwrap(await query.select().single());
      setServices((list) => (id ? list.map((s) => (s.id === id ? row : s)) : [...list, row]));
      edit('');
    });
  const saveStaff = (payload, id) =>
    save(
      async () => {
        if (!payload.name) invalid('Укажите имя мастера.');
        if (payload.active && payload.service_ids?.length === 0)
          invalid('Выберите услуги мастера или отключите запись.');
        if (team.some((m) => m.id !== id && m.name.toLowerCase() === payload.name.toLowerCase()))
          invalid('Укажите другое имя, чтобы клиенты различали мастеров.');
        const query = id
          ? db.from('staff').update(payload).eq('id', id)
          : db.from('staff').insert({ ...payload, shop_id: shop.id });
        const row = unwrap(await query.select().single());
        setTeam((list) => (id ? list.map((m) => (m.id === id ? row : m)) : [...list, row]));
        setPerson('');
        if (!id) {
          setShift(row.id);
          const result = await db.from('shop_hours').select('*').eq('staff_id', row.id);
          if (result.error) invalid('Мастер добавлен. Обновите страницу, чтобы увидеть график.');
          setHours((list) => [...list, ...result.data]);
        }
      },
      id
        ? 'Мастер обновлён. Существующие записи сохраняют исходное имя.'
        : 'Мастер добавлен. Проверьте график.',
    );
  const remove = (table, id, setter) =>
    save(async () => {
      unwrap(await db.from(table).delete().eq('id', id).select('id').single());
      setter((list) => list.filter((x) => x.id !== id));
    });
  const signout = () =>
    save(async () => {
      const { error } = await db.auth.signOut({ scope: 'local' });
      if (error) throw error;
      window.location.replace('/login');
    }, '');
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNote('Ссылка скопирована');
    } catch {
      setAlert('Выделите и скопируйте ссылку вручную.');
    }
  }
  const shown = [
    ...visits,
    ...holds.map((h) => ({
      ...h,
      hold: true,
      staff_name: team.find((m) => m.id === h.staff_id)?.name,
    })),
  ]
    .sort((a, b) =>
      (a.booking_date + a.booking_time).localeCompare(b.booking_date + b.booking_time),
    )
    .filter((b) => !specialist || b.staff_id === specialist)
    .filter((b) =>
      filter === 'cancelled'
        ? b.cancelled_at
        : !b.cancelled_at && (filter === 'today' ? b.booking_date === localDateStr() : isFuture(b)),
    );
  return (
    <main className="owner">
      <header className="between">
        <Brand />
        <button className="link" onClick={signout} disabled={saving}>
          Выйти
        </button>
      </header>
      {alert && (
        <p className="warning stickyMsg" role="alert">
          {alert}
        </p>
      )}
      {note && (
        <p className="notice stickyMsg" role="status">
          {note}
        </p>
      )}
      {loading ? (
        <p>Загружаем кабинет…</p>
      ) : !user ? (
        <button className="secondary" onClick={() => location.reload()}>
          Повторить
        </button>
      ) : !shop ? (
        <form
          className="booking-shell surface stack"
          onSubmit={(e) => {
            e.preventDefault();
            const values = new FormData(e.currentTarget);
            save(async () => {
              const result = await createShopForOwner({
                name: values.get('name'),
                category: values.get('category'),
              });
              if (result.error) throw result.error;
              location.reload();
            });
          }}
        >
          <h1>Оформите страницу</h1>
          <label>
            Название
            <input
              name="name"
              required
              maxLength="80"
              defaultValue={user.user_metadata?.shop_name || ''}
            />
          </label>
          <label>
            Категория
            <select name="category" defaultValue={user.user_metadata?.category}>
              {Object.entries(categories).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" disabled={saving}>
            Создать страницу
          </button>
        </form>
      ) : (
        <div className="ownerGrid">
          <aside className="stack">
            <h1>{shop.name}</h1>
            {!publicIntakeReady() && (
              <p className="warning">Запись закрыта до заполнения сведений об обработке данных.</p>
            )}
            <div className="stack share">
              <b>
                {publicIntakeReady() &&
                shop.taking_bookings &&
                team.some(
                  (m) =>
                    m.active &&
                    services.some((s) => !m.service_ids || m.service_ids.includes(s.id)),
                )
                  ? 'Страница записи'
                  : 'Запись закрыта'}
              </b>
              <a href={url} target="_blank" rel="noreferrer">
                {url}
              </a>
              {services.length ? (
                <button className="secondary wide" onClick={copy}>
                  Скопировать ссылку
                </button>
              ) : (
                <button className="secondary wide" onClick={() => setTab(1)}>
                  Добавить первую услугу
                </button>
              )}
              {team.some((m) => m.name === 'Мастер 1') && (
                <button className="link" onClick={() => setTab(4)}>
                  Указать имя мастера
                </button>
              )}
              {(!shop.address || !shop.contact_phone) && (
                <button className="link" onClick={() => setTab(3)}>
                  Добавить контакты
                </button>
              )}
            </div>
            <nav className="tabs">
              {['Записи', 'Услуги', 'График', 'Профиль', 'Команда'].map((n, i) => (
                <button
                  key={n}
                  aria-pressed={tab === i}
                  onClick={() => {
                    setTab(i);
                    setNote('');
                    setAlert('');
                  }}
                >
                  {n}
                </button>
              ))}
            </nav>
          </aside>
          <div className="surface stack">
            {tab === 0 && (
              <>
                <div className="between">
                  <h2>Записи</h2>
                  <button className="link" onClick={() => fetchVisits(shop.id)}>
                    Обновить
                  </button>
                </div>
                <p>
                  Время Астаны · Обновление каждые 30 секунд, пока кабинет открыт.{' '}
                  {updated && 'Последняя проверка в ' + updated + '.'}
                </p>
                <label>
                  Мастер
                  <select value={specialist} onChange={(e) => setSpecialist(e.target.value)}>
                    <option value="">Вся команда</option>
                    {team.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Показать
                  <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                    <option value="upcoming">Предстоящие</option>
                    <option value="today">Сегодня</option>
                    <option value="cancelled">Отменённые с сегодняшнего дня</option>
                  </select>
                </label>
                {failed ? (
                  <p role="alert" className="warning">
                    Не удалось проверить расписание. Обновите его перед изменениями.
                  </p>
                ) : shown.length === 0 ? (
                  <p>Здесь пока нет записей.</p>
                ) : (
                  shown.map((b) =>
                    b.hold ? (
                      <article className="panelLine stack" key={b.id}>
                        <h3>
                          {b.booking_time} · {dateLabel(b.booking_date)}
                        </h3>
                        <p>
                          Мастер · <b>{b.staff_name}</b>
                        </p>
                        <p>Занято вручную · {b.duration_minutes} мин</p>
                        <button
                          className="link"
                          onClick={() => {
                            setShift(b.staff_id);
                            setTab(2);
                          }}
                        >
                          Перейти к графику
                        </button>
                      </article>
                    ) : (
                      <Visit
                        key={b.id}
                        booking={b}
                        shop={shop}
                        saving={saving}
                        cancel={() =>
                          save(async () => {
                            if (
                              !unwrap(
                                await db.rpc('cancel_appointment', {
                                  p_shop_id: shop.id,
                                  p_booking_id: b.id,
                                }),
                              )
                            )
                              invalid('Не удалось отменить. Проверьте время визита.');
                            setFilter('cancelled');
                            await fetchVisits(shop.id);
                          }, 'Запись отменена. Свяжитесь с клиентом.')
                        }
                      />
                    ),
                  )
                )}
              </>
            )}
            {tab === 1 && (
              <>
                <h2>Услуги и цены</h2>
                {services.map((s) =>
                  editing === s.id ? (
                    <ServiceForm
                      key={s.id}
                      initial={s}
                      cancel={() => edit('')}
                      saving={saving}
                      save={(payload) => saveService(payload, s.id)}
                    />
                  ) : (
                    <div key={s.id} className="panelLine between wrap">
                      <div>
                        <b>{s.name}</b>
                        <p>
                          {money(s.price)} · {s.duration_minutes} мин
                        </p>
                      </div>
                      <div className="inlineBtns">
                        <button className="link" onClick={() => edit(s.id)}>
                          Изменить
                        </button>
                        <button
                          className="danger"
                          disabled={saving}
                          onClick={() => {
                            if (confirm('Убрать услугу из списка? Существующие записи сохранятся.'))
                              remove('services', s.id, setServices);
                          }}
                        >
                          Убрать
                        </button>
                      </div>
                    </div>
                  ),
                )}
                {!editing && (
                  <ServiceForm saving={saving} save={(payload) => saveService(payload)} />
                )}
              </>
            )}
            {tab === 4 && (
              <>
                <h2>Команда</h2>
                <p>
                  Укажите имена, которые увидят клиенты. Сначала настройте график нового мастера,
                  затем включите запись. Если её выключить, назначенные визиты сохранятся.
                </p>
                {team.map((m) =>
                  person === m.id ? (
                    <SpecialistForm
                      key={m.id}
                      person={m}
                      services={services}
                      save={(data) => saveStaff(data, m.id)}
                      saving={saving}
                      cancel={() => setPerson('')}
                    />
                  ) : (
                    <article className="panelLine stack" key={m.id}>
                      <div className="between">
                        <h3>{m.name}</h3>
                        <span>{m.active ? 'Принимает записи' : 'На паузе'}</span>
                      </div>
                      <p>
                        {m.service_ids === null
                          ? 'Все услуги'
                          : services
                              .filter((s) => m.service_ids.includes(s.id))
                              .map((s) => s.name)
                              .join(', ') || 'Нет услуг'}
                      </p>
                      <div className="inlineBtns">
                        <button className="secondary" onClick={() => setPerson(m.id)}>
                          Изменить мастера
                        </button>
                        <button
                          className="link"
                          onClick={() => {
                            setShift(m.id);
                            setTab(2);
                          }}
                        >
                          График
                        </button>
                      </div>
                    </article>
                  ),
                )}
                {!person && (
                  <>
                    <h3>Новый мастер</h3>
                    <p>
                      Для начала скопируем недельный график первого мастера. Дальше расписания
                      независимы.
                    </p>
                    <SpecialistForm
                      services={services}
                      save={(data) => saveStaff(data)}
                      saving={saving}
                    />
                  </>
                )}
              </>
            )}

            {tab === 2 && (
              <>
                <h2>График мастера</h2>
                <label>
                  Мастер
                  <select value={shift} onChange={(e) => setShift(e.target.value)}>
                    {team.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <h2>Занять время</h2>
                <p>
                  Закройте время для записи по телефону или визита без записи. Клиентские данные не
                  нужны.
                </p>
                <form
                  className="ticket stack"
                  key={shift}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    save(async () => {
                      const start = f.get('start'),
                        end = f.get('end');
                      if (end <= start) invalid('Конец должен быть позже начала.');
                      const payload = {
                        shop_id: shop.id,
                        staff_id: shift,
                        booking_date: f.get('date'),
                        booking_time: start,
                        duration_minutes: toMinutes(end) - toMinutes(start),
                      };
                      const { data, error } = await db
                        .from('staff_holds')
                        .insert(payload)
                        .select()
                        .single();
                      if (error?.message?.includes('slot_taken'))
                        invalid('Время уже занято. Проверьте записи мастера.');
                      if (error || !data) throw Error();
                      await fetchVisits(shop.id);
                    }, 'Время закрыто для онлайн-записи.');
                  }}
                >
                  <label>
                    День
                    <input
                      type="date"
                      name="date"
                      required
                      min={localDateStr()}
                      max={addDays(localDateStr(), 60)}
                      defaultValue={localDateStr()}
                    />
                  </label>
                  <div className="pair">
                    <label>
                      С<input type="time" name="start" required />
                    </label>
                    <label>
                      До
                      <input type="time" name="end" required />
                    </label>
                  </div>
                  <button className="secondary" disabled={saving}>
                    Занять время
                  </button>
                </form>
                {holds
                  .filter((b) => b.staff_id === shift)
                  .map((b) => (
                    <div className="between" key={b.id}>
                      <span>
                        {dateLabel(b.booking_date)} · {b.booking_time} · {b.duration_minutes} мин
                      </span>
                      <button
                        className="link"
                        disabled={saving}
                        onClick={() => {
                          if (confirm('Снова открыть это время для записи?'))
                            remove('staff_holds', b.id, setHolds);
                        }}
                      >
                        Освободить
                      </button>
                    </div>
                  ))}

                <h2>Выходные и отпуска</h2>
                <p>
                  Изменения действуют для новых записей. Сначала согласуйте перенос уже назначенных
                  визитов.
                </p>
                <form
                  className="inlineBtns"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const date = new FormData(e.currentTarget).get('date');
                    save(async () => {
                      if (blocked.some((b) => b.staff_id === shift && b.date === date))
                        invalid('Дата уже закрыта.');
                      if (
                        visits.some(
                          (b) =>
                            b.staff_id === shift &&
                            !b.cancelled_at &&
                            isFuture(b) &&
                            b.booking_date === date,
                        )
                      )
                        invalid('На эту дату уже есть записи. Сначала перенесите их.');
                      const row = unwrap(
                        await db
                          .from('blocked_dates')
                          .insert({ shop_id: shop.id, staff_id: shift, date })
                          .select()
                          .single(),
                      );
                      setBlocked((list) =>
                        [...list, row].sort((a, b) => a.date.localeCompare(b.date)),
                      );
                    });
                  }}
                >
                  <label>
                    Дата
                    <input
                      type="date"
                      required
                      name="date"
                      min={localDateStr()}
                      max={addDays(localDateStr(), 60)}
                    />
                  </label>
                  <button className="secondary" disabled={saving || failed}>
                    Закрыть день
                  </button>
                </form>
                {blocked
                  .filter((b) => b.staff_id === shift)
                  .map((b) => (
                    <div key={b.id} className="between">
                      <span>{dateLabel(b.date)}</span>
                      <button
                        disabled={saving}
                        className="link"
                        onClick={() => remove('blocked_dates', b.id, setBlocked)}
                      >
                        Убрать
                      </button>
                    </div>
                  ))}
                <h2>Часы работы</h2>
                <p>Время Астаны · Сохраняйте каждый день отдельно.</p>
                {hours.filter((h) => h.staff_id === shift).length < 7 && (
                  <button
                    className="secondary"
                    disabled={saving}
                    onClick={() =>
                      save(async () => {
                        const missing = Object.keys(week).filter(
                          (day_key) =>
                            !hours.some((h) => h.staff_id === shift && h.day_key === day_key),
                        );
                        const rows = unwrap(
                          await db
                            .from('shop_hours')
                            .insert(
                              missing.map((day_key) => ({
                                shop_id: shop.id,
                                staff_id: shift,
                                day_key,
                                closed: true,
                                open_time: '10:00',
                                close_time: '19:00',
                              })),
                            )
                            .select(),
                        );
                        setHours((list) => [...list, ...rows]);
                      })
                    }
                  >
                    Добавить недостающие дни как выходные
                  </button>
                )}
                {Object.keys(week)
                  .map((key) => hours.find((h) => h.staff_id === shift && h.day_key === key))
                  .filter(Boolean)
                  .map((h) => (
                    <Hours key={h.id} item={h} save={updateDay} saving={saving} />
                  ))}
              </>
            )}
            {tab === 3 && (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  save(async () => {
                    const name = f.get('name').trim(),
                      phone = f.get('phone').trim();
                    if (!name || (phone && !phoneNumber(phone)))
                      invalid('Проверьте название и номер телефона.');
                    const payload = {
                      name,
                      address: f.get('address').trim() || null,
                      contact_phone: phone ? phoneNumber(phone) : null,
                      taking_bookings: f.has('active'),
                    };
                    setShop(
                      unwrap(
                        await db.from('shops').update(payload).eq('id', shop.id).select().single(),
                      ),
                    );
                  });
                }}
              >
                <h2>Публичная страница</h2>
                <p>
                  Эти сведения видны всем, у кого есть ссылка. При отключении записи действующие
                  визиты сохраняются.
                </p>
                <label>
                  Название
                  <input name="name" required maxLength={80} defaultValue={shop.name} />
                </label>
                <label>
                  Адрес или место встречи
                  <input name="address" maxLength={180} defaultValue={shop.address || ''} />
                </label>
                <label>
                  Телефон для клиентов
                  <input
                    type="tel"
                    name="phone"
                    maxLength={24}
                    defaultValue={shop.contact_phone || ''}
                    placeholder="+7 700 000 00 00"
                  />
                </label>
                <label className="check">
                  <input type="checkbox" name="active" defaultChecked={shop.taking_bookings} />
                  Принимать новые записи
                </label>
                <button disabled={saving} className="primary">
                  Сохранить профиль
                </button>
              </form>
            )}
          </div>
        </div>
      )}
      <footer>
        <a href="/privacy">Конфиденциальность</a>
      </footer>
    </main>
  );
}
