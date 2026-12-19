'use client';
import { useEffect, useState, useRef } from 'react';
import Brand from './brand';
import { phrases, languages } from './phrases';
import { createClient, isSupabaseConfigured, publicIntakeReady } from '../lib/supabase/client';
import { getAvailableSlots, addDays, localDateStr, getDayKey, isFuture } from '../lib/availability';
import { calendarFile, phoneNumber } from '../lib/appointments';
import {
  demoTeam,
  demoShop,
  demoHours,
  demoServices,
  demoBookings,
  demoReserve,
  demoCancel,
} from '../lib/demo';

const db = createClient();
const format = (date, lang, options = { day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Date(date + 'T12:00Z').toLocaleDateString(lang, { timeZone: 'UTC', ...options });
const money = (n) => Number(n).toLocaleString('ru-RU') + ' ₸';
const unwrap = ({ data, error }) => {
  if (error) throw error;
  return data;
};
function readKey() {
  return window.location.hash.match(/^#visit=([0-9a-f-]{36})$/i)?.[1] || '';
}

async function getInfo(slug, demo) {
  if (demo)
    return {
      team: demoTeam,
      shop: demoShop,
      services: demoServices,
      hours: demoHours,
      blocked: [],
    };
  const shop = unwrap(await db.rpc('shop_profile', { p_slug: slug }).maybeSingle());
  if (!shop) return null;
  const [services, hours, blocked, team] = (
    await Promise.all([
      db
        .from('services')
        .select('id,name,price,duration_minutes')
        .eq('shop_id', shop.id)
        .order('created_at'),
      db
        .from('shop_hours')
        .select('staff_id,day_key,open_time,close_time,lunch_start,lunch_end,closed')
        .eq('shop_id', shop.id),
      db
        .from('blocked_dates')
        .select('staff_id,date')
        .eq('shop_id', shop.id)
        .gte('date', localDateStr())
        .lte('date', addDays(localDateStr(), 60)),
      db
        .from('staff')
        .select('id,name,service_ids')
        .eq('shop_id', shop.id)
        .eq('active', true)
        .order('created_at'),
    ])
  ).map(unwrap);
  return { shop, services, hours, blocked, team };
}
function saveCalendar(shop, receipt) {
  const file = new Blob([calendarFile(shop, receipt, crypto.randomUUID())], {
    type: 'text/calendar;charset=utf-8',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'booktau.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
function Receipt({ shop, demo, initial, t, lang, token }) {
  const [data, setData] = useState(initial),
    [status, setStatus] = useState(''),
    [ask, setAsk] = useState(false),
    [copy, setCopy] = useState('');
  const future = isFuture(data);
  async function cancel() {
    if (status === 'working') return;
    setStatus('working');
    try {
      const saved = demo
        ? demoCancel(token)
        : unwrap(await db.rpc('cancel_appointment', { p_shop_id: shop.id, p_key: token }));
      if (!saved) throw Error();
      setData({ ...data, cancelled: true });
      setStatus('');
      setAsk(false);
    } catch {
      setStatus('failed');
    }
  }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopy('copied');
    } catch {
      setCopy(location.href);
    }
  }
  return (
    <div className="visit-result">
      <div className="seal" aria-hidden="true">
        {data.cancelled ? '×' : '✓'}
      </div>
      <h1>{data.cancelled ? t.cancelled : demo ? t.demoDone : t.booked}</h1>
      <div className="ticket">
        <h2>
          {shop.name} · {data.staff_name}
        </h2>
        {shop.address && <p>{shop.address}</p>}
        <div className="between">
          <b>
            {demo
              ? demoServices.find((s) => s.name === data.service_name)?.[lang] || data.service_name
              : data.service_name}
          </b>
          <b>{money(data.price)}</b>
        </div>
        <div className="between">
          <span>{format(data.booking_date, lang)}</span>
          <strong>
            {data.booking_time} · {data.duration_minutes} {t.minute}
          </strong>
        </div>
        <p>{t.when}</p>
        {shop.contact_phone && <a href={'tel:' + shop.contact_phone}>{shop.contact_phone}</a>}
      </div>
      {demo && (
        <a className="primary wide" href="/demo/owner">
          {t.demoOwner}
        </a>
      )}
      {!data.cancelled && future && (
        <>
          {!demo && (
            <>
              <p>{t.receipt}</p>
              <button className="primary wide" onClick={copyLink}>
                {t.copy}
              </button>
              {copy && (
                <div role="status">
                  {copy === 'copied' ? (
                    t.copied
                  ) : (
                    <input
                      aria-label={t.copy}
                      readOnly
                      value={copy}
                      onFocus={(e) => e.target.select()}
                    />
                  )}
                </div>
              )}
              <button className="secondary wide" onClick={() => saveCalendar(shop, data)}>
                {t.calendar}
              </button>
            </>
          )}
          {ask ? (
            <div className="ticket">
              <b>{t.sure}</b>
              <div className="between">
                <button className="danger" disabled={status === 'working'} onClick={cancel}>
                  {t.yes}
                </button>
                <button
                  className="secondary"
                  disabled={status === 'working'}
                  onClick={() => setAsk(false)}
                >
                  {t.keep}
                </button>
              </div>
            </div>
          ) : (
            <button className="danger wide" onClick={() => setAsk(true)}>
              {t.cancel}
            </button>
          )}
          {status && <p role="alert">{t[status]}</p>}
        </>
      )}
      {(data.cancelled || !future) && (
        <a href={location.pathname + location.search} className="primary wide">
          {t.new}
        </a>
      )}
    </div>
  );
}

export default function Booking({ slug, demo = false }) {
  const [lang, setLang] = useState('ru'),
    [info, setInfo] = useState(null),
    [load, setLoad] = useState('working'),
    [reload, setReload] = useState(0);
  const [member, setMember] = useState(null);
  const [service, setService] = useState(null),
    [day, setDay] = useState(''),
    [time, setTime] = useState(''),
    [busy, setBusy] = useState(null);
  const [name, setName] = useState(''),
    [phone, setPhone] = useState(''),
    [consent, setConsent] = useState(false);
  const [problem, setProblem] = useState(''),
    [pending, setPending] = useState(false),
    [receipt, setReceipt] = useState(null);
  const [revision, refresh] = useState(0),
    [page, setPage] = useState(0);
  const submitLock = useRef(false),
    request = useRef(null);
  const t = phrases[lang];
  useEffect(() => {
    const l = new URLSearchParams(location.search).get('lang') || navigator.language.split('-')[0];
    if (languages.includes(l)) setLang(l);
    const onHash = () => location.reload();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    let current = true;
    setLoad('working');
    if (!demo && (!isSupabaseConfigured() || (!publicIntakeReady() && !readKey()))) {
      setLoad('disabled');
      return;
    }
    (async () => {
      const data = await getInfo(slug, demo);
      if (!current) return;
      if (!data) {
        setLoad('notFound');
        return;
      }
      setInfo(data);
      const key = readKey();
      if (key) {
        const visit = demo
          ? demoBookings().find((b) => b.id === key)
          : unwrap(await db.rpc('booking_receipt', { p_shop_id: data.shop.id, p_key: key }));
        if (!current) return;
        if (!visit) {
          setLoad('notFound');
          return;
        }
        setReceipt({ data: visit, key });
      }
      setLoad('');
    })().catch(() => {
      if (current) setLoad('offline');
    });
    return () => {
      current = false;
    };
  }, [slug, demo, reload]);

  useEffect(() => {
    if (!member || !service || !day || receipt || time) return;
    let current = true;
    setBusy(null);
    (async () => {
      const rows = demo
        ? demoBookings().filter((b) => !b.cancelled && b.staff_id === member.id)
        : unwrap(
            await db.rpc('booked_on', {
              p_shop_id: info.shop.id,
              p_date: day,
              p_staff_id: member.id,
            }),
          );
      if (current) setBusy({ day, rows });
    })().catch(() => {
      if (current) setBusy({ day, error: true });
    });
    const update = () => {
      if (!document.hidden) refresh((x) => x + 1);
    };
    const interval = setInterval(update, 60000);
    window.addEventListener('focus', update);
    return () => {
      current = false;
      clearInterval(interval);
      window.removeEventListener('focus', update);
    };
  }, [member, service, day, info, receipt, time, demo, revision]);

  const { shop, team = [] } = info || {};
  const specialists = (s) => team.filter((m) => !m.service_ids || m.service_ids.includes(s.id));
  const services = (info?.services || []).filter((s) => specialists(s).length > 0);
  const calendar = (m) => ({
    hours: (info?.hours || []).filter((h) => h.staff_id === m?.id),
    blocked: (info?.blocked || []).filter((b) => b.staff_id === m?.id).map((b) => b.date),
  });
  const { hours, blocked } = calendar(member);
  const today = localDateStr();
  const dates = Array.from({ length: 61 }, (_, i) => addDays(today, i));
  const open = (d) =>
    !blocked.includes(d) && hours.some((h) => h.day_key === getDayKey(d) && !h.closed);
  const slots =
    busy?.rows && busy.day === day && open(day)
      ? getAvailableSlots({
          hours,
          existingBookings: busy.rows,
          dateStr: day,
          durationMinutes: service?.duration_minutes,
        })
      : [];
  const title = (s) => (demo ? s[lang] || s.name : s.name);
  function choose(s) {
    setService(s);
    setProblem('');
    setBusy(null);
    setTime('');
    setMember(null);
    setDay('');
  }
  function pick(m) {
    setMember(m);
    setProblem('');
    setBusy(null);
    setTime('');
    const { hours, blocked } = calendar(m);
    const open = (d) =>
      !blocked.includes(d) && hours.some((h) => h.day_key === getDayKey(d) && !h.closed);
    const next = dates.find(
      (d) =>
        open(d) &&
        getAvailableSlots({
          hours,
          existingBookings: [],
          dateStr: d,
          durationMinutes: service.duration_minutes,
        }).length,
    );
    setDay(next || today);
    setPage(Math.floor(Math.max(0, dates.indexOf(next)) / 7));
  }
  function moveWeek(index) {
    const week = dates.slice(index * 7, index * 7 + 7);
    const available = week.find(
      (d) =>
        open(d) &&
        getAvailableSlots({
          hours,
          existingBookings: [],
          dateStr: d,
          durationMinutes: service.duration_minutes,
        }).length,
    );
    setPage(index);
    setDay(available || week.find(open) || week[0]);
    setTime('');
    setBusy(null);
    setProblem('');
  }
  function back() {
    setProblem('');
    request.current = null;
    if (time) {
      setBusy(null);
      setTime('');
    } else if (member) {
      setMember(null);
      setBusy(null);
      setDay('');
    } else {
      setService(null);
    }
  }
  async function reserve(e) {
    e.preventDefault();
    if (submitLock.current) return;
    const normalized = phoneNumber(phone);
    if (!demo && (!normalized || !name.trim() || !consent)) {
      setProblem('invalid');
      return;
    }
    submitLock.current = true;
    setPending(true);
    setProblem('');
    try {
      request.current ??= crypto.randomUUID();
      const key = request.current;
      const data = demo
        ? demoReserve(key, service, member, day, time)
        : unwrap(
            await db.rpc('reserve_appointment', {
              p_shop_id: shop.id,
              p_service_id: service.id,
              p_staff_id: member.id,
              p_staff_name: member.name,
              p_date: day,
              p_time: time,
              p_name: name.trim(),
              p_phone: normalized,
              p_consent: consent,
              p_key: key,
              p_price: service.price,
              p_duration: service.duration_minutes,
              p_service_name: service.name,
            }),
          );
      if (!data?.booking_date) throw Error();
      setReceipt({ data, key });
      window.history.replaceState(null, '', location.pathname + location.search + '#visit=' + key);
      setName('');
      setPhone('');
    } catch (err) {
      const reason = err?.message || '';
      if (/invalid_staff|blocked_date|outside_hours|lunch_break|shop_closed/.test(reason))
        setProblem('staffChanged');
      else if (/slot_taken|past_time|past_date|outside_window/.test(reason)) {
        setTime('');
        setBusy(null);
        request.current = null;
        setProblem('lost');
        refresh((x) => x + 1);
      } else if (reason.includes('invalid_service')) setProblem('changed');
      else if (reason.includes('rate_limited')) setProblem('limited');
      else if (reason.includes('invalid_input')) setProblem('invalid');
      else setProblem(request.current ? 'uncertain' : 'offline');
    } finally {
      submitLock.current = false;
      setPending(false);
    }
  }
  const step = !service ? 1 : !member ? 2 : !time ? 3 : 4;
  const needsRefresh = problem === 'changed' || problem === 'staffChanged';
  const message = problem && (
    <div className="warning" role="alert">
      {t[problem]}
      {needsRefresh && (
        <button className="link" type="button" onClick={() => location.reload()}>
          {t.retry}
        </button>
      )}
      {problem === 'uncertain' && <a href={'#visit=' + request.current}>{t.verify}</a>}
    </div>
  );
  return (
    <main lang={lang} className="booking-shell">
      <div className="between">
        <Brand />
        <div className="langs">
          {languages.map((k) => (
            <button
              key={k}
              aria-pressed={lang === k}
              onClick={() => {
                setLang(k);
                const url = new URL(location.href);
                url.searchParams.set('lang', k);
                history.replaceState(null, '', url);
              }}
            >
              {k === 'kk' ? 'ҚАЗ' : k.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      {demo && <div className="demoNote">{t.demo}</div>}
      {load ? (
        <div className="surface stack" role="status">
          <p>{t[load]}</p>
          {load === 'offline' && (
            <button className="secondary" onClick={() => setReload((x) => x + 1)}>
              {t.retry}
            </button>
          )}
        </div>
      ) : receipt ? (
        <div className="surface">
          <Receipt
            shop={shop}
            demo={demo}
            token={receipt.key}
            initial={receipt.data}
            lang={lang}
            t={t}
          />
        </div>
      ) : (
        <section className="surface book">
          <div className="profile">
            <span aria-hidden="true">{shop.name.slice(0, 1).toUpperCase()}</span>
            <div>
              <h1>{shop.name}</h1>
              {shop.address && <p>{shop.address}</p>}
              {shop.contact_phone && <a href={'tel:' + shop.contact_phone}>{shop.contact_phone}</a>}
            </div>
          </div>
          {!shop.taking_bookings || services.length === 0 ? (
            <p className="pad">{t.noServices}</p>
          ) : (
            <>
              <div className="flow">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className={step >= i ? 'filled' : ''} />
                ))}
              </div>
              <div className="pad stack">
                <div className="between">
                  <h2 aria-live="polite">{[t.service, t.staff, t.date, t.details][step - 1]}</h2>
                  {step > 1 ? (
                    <button className="link" disabled={pending} onClick={back}>
                      {t.back}
                    </button>
                  ) : (
                    <small>1 / 4</small>
                  )}
                </div>
                {step === 1 ? (
                  services.map((s) => (
                    <button className="service" key={s.id} onClick={() => choose(s)}>
                      <span>
                        <b>{title(s)}</b>
                        <small>
                          {s.duration_minutes} {t.minute}
                        </small>
                      </span>
                      <strong>{money(s.price)}</strong>
                      <span aria-hidden="true">›</span>
                    </button>
                  ))
                ) : (
                  <div className="summary">
                    <div className="between">
                      <b>
                        {title(service)}
                        {member && ' · ' + member.name}
                      </b>
                      <b>{money(service.price)}</b>
                    </div>
                    <span>
                      {time ? format(day, lang) + ' · ' + time + ' · ' : ''}
                      {service.duration_minutes} {t.minute}
                    </span>
                  </div>
                )}
                {step === 2 &&
                  specialists(service).map((m) => (
                    <button className="service specialist" key={m.id} onClick={() => pick(m)}>
                      <span className="avatar" aria-hidden="true">
                        {m.name[0]}
                      </span>
                      <b>{m.name}</b>
                      <span aria-hidden="true">›</span>
                    </button>
                  ))}
                {step === 3 && (
                  <>
                    {message}
                    <div className="between">
                      <strong>
                        {format(dates[page * 7], lang, { month: 'long', year: 'numeric' })}
                      </strong>
                      <div className="inlineBtns">
                        <button
                          aria-label="−7"
                          className="secondary"
                          disabled={!page}
                          onClick={() => moveWeek(page - 1)}
                        >
                          ‹
                        </button>
                        <button
                          aria-label="+7"
                          className="secondary"
                          disabled={page >= 8}
                          onClick={() => moveWeek(page + 1)}
                        >
                          ›
                        </button>
                      </div>
                    </div>
                    <div className="days">
                      {dates.slice(page * 7, page * 7 + 7).map((d) => (
                        <button
                          key={d}
                          aria-label={format(d, lang)}
                          disabled={!open(d)}
                          aria-pressed={day === d}
                          onClick={() => {
                            setProblem('');
                            setDay(d);
                            refresh((x) => x + 1);
                          }}
                        >
                          <small>{format(d, lang, { weekday: 'short' })}</small>
                          <b>{Number(d.slice(-2))}</b>
                        </button>
                      ))}
                    </div>
                    <p>{t.when}</p>
                    <b>
                      {t.time} · {format(day, lang, { day: 'numeric', month: 'short' })}
                    </b>
                    {busy?.day !== day ? (
                      <p role="status">{t.working}</p>
                    ) : busy.error ? (
                      <div className="warning">
                        {t.offline}{' '}
                        <button className="link" onClick={() => refresh((x) => x + 1)}>
                          {t.retry}
                        </button>
                      </div>
                    ) : slots.length ? (
                      <div className="times">
                        {slots.map((slot) => (
                          <button
                            key={slot}
                            onClick={() => {
                              setTime(slot);
                              setProblem('');
                            }}
                          >
                            {slot}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p>{t.noTimes}</p>
                    )}
                  </>
                )}
                {step === 4 && (
                  <form className="stack" onSubmit={reserve}>
                    {demo ? (
                      <p>{t.demoContact}</p>
                    ) : (
                      <>
                        <label>
                          {t.name}
                          <input
                            required
                            maxLength={80}
                            autoComplete="name"
                            value={name}
                            disabled={pending || problem === 'uncertain'}
                            onChange={(e) => setName(e.target.value)}
                          />
                        </label>
                        <label>
                          {t.number}
                          <input
                            required
                            maxLength={24}
                            type="tel"
                            autoComplete="tel"
                            placeholder="+7 700 000 00 00"
                            value={phone}
                            disabled={pending || problem === 'uncertain'}
                            onChange={(e) => setPhone(e.target.value)}
                          />
                        </label>
                        <label className="check">
                          <input
                            type="checkbox"
                            required
                            checked={consent}
                            disabled={pending || problem === 'uncertain'}
                            onChange={(e) => setConsent(e.target.checked)}
                          />
                          <span>
                            {t.consent}{' '}
                            <a href="/privacy" target="_blank" rel="noreferrer">
                              {t.privacy}
                            </a>
                          </span>
                        </label>
                      </>
                    )}
                    {message}
                    <button
                      disabled={pending || needsRefresh || (!demo && !consent)}
                      className="primary wide"
                    >
                      {pending
                        ? t.working
                        : problem === 'uncertain'
                          ? t.retry
                          : demo
                            ? t.demoSubmit
                            : t.submit}
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </section>
      )}
      <footer className="between">
        <span>Booktau</span>
        <a href="/privacy">{t.privacy}</a>
      </footer>
    </main>
  );
}
