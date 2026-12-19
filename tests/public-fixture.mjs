// Local, synthetic HTTP responses exercise the real browser client. SQL and RLS
// are covered separately by the disposable PostgreSQL tests.
import { createServer } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';
export async function checkPublic(page, origin, shot) {
  const port = 54321;
  const endpoint = 'http://127.0.0.1:' + port;
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, endpoint);
  const user = { id: 'test-owner', email: 'owner@example.test', user_metadata: {} };
  const shop = {
    id: 'shop',
    name: 'Studio',
    slug: 'studio',
    taking_bookings: true,
    owner_id: user.id,
  };
  const service = { id: 's', name: 'Haircut', price: 4500, duration_minutes: 30 };
  const staff = [{ id: 'a', name: 'Ali', active: true, service_ids: null }];
  const shifts = (id) =>
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day_key) => ({
      id: id + day_key,
      day_key,
      staff_id: id,
      open_time: '09:00',
      close_time: '18:00',
      closed: false,
      lunch_start: null,
      lunch_end: null,
    }));
  const hours = shifts('a');
  let holds = [],
    failures = 0,
    busy = [],
    receipt = null,
    attempts = [];
  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader(
      'Access-Control-Allow-Headers',
      req.headers['access-control-request-headers'] || '*',
    );
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS,DELETE');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const send = (body, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    let raw = '';
    for await (const part of req) raw += part;
    const p = raw ? JSON.parse(raw) : {};
    const url = new URL(req.url, endpoint);
    const path = url.pathname.split('/').pop();
    const id = url.searchParams.get('id')?.slice(3);
    const single = (row) => send(req.headers.accept?.includes('vnd.pgrst.object') ? row : [row]);
    if (path === 'user') return send(user);
    if (path === 'token') {
      // Opaque fixture values accepted only by the in-process test user endpoint.
      const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
      const claims = {
        sub: user.id,
        role: 'authenticated',
        exp: Math.floor(Date.now() / 1000) + 3600,
      };
      const token = [b64({ alg: 'HS256', typ: 'JWT' }), b64(claims), 'dGVzdA'].join('.');
      return send({
        user,
        access_token: token,
        refresh_token: 'fixture',
        expires_in: 3600,
        token_type: 'bearer',
      });
    }
    if (path === 'shops' || path === 'shop_profile') return single(shop);
    if (path === 'services') return send([service]);
    if (path === 'staff') {
      if (req.method === 'POST') {
        const member = { ...p, id: 'b' };
        staff.push(member);
        hours.push(...shifts(member.id));
        return send(member, 201);
      }
      if (req.method === 'PATCH')
        return send(
          Object.assign(
            staff.find((s) => s.id === id),
            p,
          ),
        );
      return send(staff.filter((s) => !url.searchParams.has('active') || s.active));
    }
    if (path === 'shop_hours') {
      if (req.method === 'PATCH')
        return send(
          Object.assign(
            hours.find((h) => h.id === id),
            p,
          ),
        );
      return send(
        hours.filter(
          (h) =>
            !url.searchParams.has('staff_id') ||
            url.searchParams.get('staff_id') === 'eq.' + h.staff_id,
        ),
      );
    }
    if (path === 'staff_holds') {
      if (req.method === 'POST') {
        holds.push({ ...p, id: 'hold' });
        return send(holds[0], 201);
      }
      if (req.method === 'DELETE') return send(holds.pop());
      return send(holds);
    }
    if (path === 'blocked_dates') return send([]);
    if (path === 'booked_on') {
      if (!failures++) return send({ message: 'temporary' }, 400);
      return send(busy);
    }
    if (path === 'reserve_appointment') {
      attempts.push(p);
      receipt = {
        staff_name: p.p_staff_name,
        service_name: p.p_service_name,
        booking_time: p.p_time,
        booking_date: p.p_date,
        duration_minutes: p.p_duration,
        price: p.p_price,
        cancelled: false,
      };
      if (attempts.length === 1) {
        busy = [receipt];
        receipt = null;
        return send({ message: 'slot_taken', code: 'P0001' }, 400);
      }
      if (attempts.length === 2) return send({ message: 'gateway error' }, 502);
      return send(receipt);
    }
    if (path === 'booking_receipt')
      return send(p.p_key === attempts.at(-1)?.p_key ? receipt : null);
    if (path === 'cancel_appointment') {
      receipt.cancelled = true;
      return send(true);
    }
    if (path === 'bookings')
      return send(
        receipt
          ? [
              {
                ...receipt,
                id: 'visit',
                staff_id: 'a',
                customer_name: 'Example Guest',
                customer_phone: '+77000000000',
                cancelled_at: receipt.cancelled ? '2026-01-01' : null,
              },
            ]
          : [],
      );
    return send({ message: 'unhandled fixture request' }, 404);
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  try {
    // Never send test form data outside the two local servers.
    await page.route('**/*', (route) =>
      [origin, endpoint].includes(new URL(route.request().url()).origin)
        ? route.continue()
        : route.abort(),
    );
    const click = (name) => page.getByRole('button', { name, exact: true }).click();
    const visible = (text) => page.getByText(text, { exact: true }).first().waitFor();
    const times = page.locator('.times button');
    await page.goto(origin + '/studio?lang=en');
    await page.locator('.service').first().click();
    await click('Ali');
    await visible('Try again');
    assert.equal(await times.count(), 0);
    await click('Try again');
    await click('+7');
    const first = await times.first().innerText();
    await click(first);
    const confirm = page.getByRole('button', { name: 'Confirm booking' });
    assert(await confirm.isDisabled());
    await page.getByLabel('Name', { exact: true }).fill('Example Guest');
    await page.getByLabel('Phone', { exact: true }).fill('123');
    await page.getByRole('checkbox').check();
    await confirm.click();
    await visible('Enter your name and a Kazakhstan phone number starting with +7.');
    await page.getByLabel('Phone', { exact: true }).fill('8 (700) 000-00-00');
    await confirm.click();
    await visible('That time is no longer available. Choose another.');
    await times.first().waitFor();
    assert(!(await times.allInnerTexts()).includes(first));
    await times.first().click();
    assert.equal(await page.getByLabel('Name', { exact: true }).inputValue(), 'Example Guest');
    await confirm.click();
    await visible('Check booking');
    await click('Try again');
    await visible('Booking confirmed');
    assert.equal(attempts.length, 3);
    assert.deepEqual(attempts[1], attempts[2]);
    assert.notEqual(attempts[0].p_key, attempts[1].p_key);
    assert.equal(attempts[2].p_phone, '+77000000000');
    assert.equal(attempts[2].p_staff_id, 'a');
    const link = new URL(page.url());
    assert.equal(link.hash, '#visit=' + attempts[2].p_key);
    assert.equal(link.search, '?lang=en');
    const download = page.waitForEvent('download');
    await click('Add to calendar');
    assert.equal((await download).suggestedFilename(), 'booktau.ics');
    await page.reload();
    await visible('Booking confirmed');
    console.log(
      'PASS unavailable schedule, validation, collision, safe retry, receipt reload and calendar',
    );
    await page.goto(origin + '/login');
    await page.getByLabel('Электронная почта').fill(user.email);
    await page.getByLabel('Пароль').fill('LOCAL-ONLY');
    await click('Войти в кабинет');
    await visible('Команда');
    await shot('salon');
    await click('Команда');
    await page.getByLabel('Имя мастера').fill('Dana');
    await page.getByLabel('Все услуги, включая новые').uncheck();
    await page.getByLabel('Haircut').check();
    await click('Добавить мастера');
    await visible('Dana');
    assert.equal(staff[1].active, false);
    assert.deepEqual(staff[1].service_ids, ['s']);
    await page.getByRole('button', { name: 'Изменить мастера' }).last().click();
    await page.getByLabel('Принимать записи к этому мастеру').check();
    await click('Сохранить мастера');
    await visible('Мастер обновлён. Существующие записи сохраняют исходное имя.');
    assert(staff[1].active);
    await page.getByRole('button', { name: 'График' }).first().click();
    await page.locator('input[name=start]').fill('11:30');
    await page.locator('input[name=end]').fill('12:15');
    await click('Занять время');
    await visible('Освободить');
    assert.equal(holds[0].staff_id, 'b');
    assert.equal(holds[0].duration_minutes, 45);
    page.once('dialog', (dialog) => dialog.accept());
    await click('Освободить');
    await page.getByRole('button', { name: 'Освободить' }).waitFor({ state: 'hidden' });
    assert.equal(holds.length, 0);
    const monday = page.getByLabel('Понедельник Начало');
    await monday.fill('11:00');
    await click('Сохранить день');
    await visible('Часы сохранены. Существующие записи остались в расписании.');
    assert.equal(hours.find((h) => h.id === 'bmon').open_time, '11:00');
    assert.equal(hours.find((h) => h.id === 'amon').open_time, '09:00');
    await click('Записи');
    await visible('Example Guest');
    await page.getByRole('combobox', { name: 'Мастер' }).selectOption('b');
    await visible('Здесь пока нет записей.');
    await page.getByRole('combobox', { name: 'Мастер' }).selectOption('a');
    await visible('Example Guest');
    await page.goto(link.href);
    await click('Cancel booking');
    await click('Yes, cancel');
    await visible('Booking cancelled');
    await page.reload();
    await visible('Booking cancelled');
    console.log(
      'PASS fixture sign-in, team creation, services, shifts, owner filters and guest cancellation',
    );
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
