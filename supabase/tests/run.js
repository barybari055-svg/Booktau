// Only use a disposable local PostgreSQL cluster. Never drop an existing database.
const { Client } = require('pg');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const race = require('./concurrency.test');
const connection = {
  host: process.env.PGHOST || '127.0.0.1',
  user: process.env.PGUSER || 'postgres',
};
assert(['127.0.0.1', 'localhost', '::1'].includes(connection.host), 'Use a loopback test server');
const db = 'bt_test_' + randomUUID().replaceAll('-', '');
const shop = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const service = 'c1c1c1c1-c1c1-c1c1-c1c1-c1c1c1c1c1c1';
const owner = '11111111-1111-1111-1111-111111111111';
const other = '22222222-2222-2222-2222-222222222222';
const file = (name) => readFileSync(require('node:path').join(__dirname, name), 'utf8');
async function query(sql, values = [], uid = 'admin') {
  const c = new Client({ ...connection, database: db });
  await c.connect();
  try {
    if (uid !== 'admin') {
      await c.query(uid ? 'set role authenticated' : 'set role anon');
      if (uid) await c.query("select set_config('myapp.uid',$1,false)", [uid]);
    }
    return (await c.query(sql, values)).rows;
  } finally {
    await c.end();
  }
}
const anon = (s, v) => query(s, v, null);
const single = async (q) => (await q)[0].result;
async function test() {
  await query(file('00_auth_shim.sql'));
  await query(
    'alter default privileges in schema public grant all on tables to anon,authenticated; alter default privileges in schema public grant execute on functions to anon,authenticated;',
  );
  if (process.env.BOOKTAU_BASELINE) {
    await query(readFileSync(process.env.BOOKTAU_BASELINE, 'utf8'));
    await query(file('01_seed.sql'));
    await query(
      `insert into bookings(shop_id,service_id,service_name,price,duration_minutes,booking_date,booking_time,customer_name,customer_phone)
      values ($1,$2,'Legacy',5000,30,current_date-1,'10:30','Example','+77000000000')`,
      [shop, service],
    );
    await query(file('../migrations/004_customer_booking.sql'));
    const [old] = await query("select * from bookings where service_name='Legacy'", [], owner);
    assert(old.staff_id && old.staff_name === 'Мастер 1' && old.manage_key === null);
    await query("delete from bookings where service_name='Legacy'");
    console.log('PASS legacy appointment retained and assigned to the initial specialist');
  } else {
    const schema = file('../schema.sql');
    assert.ok(schema.endsWith(file('../migrations/004_customer_booking.sql')));
    await query(schema);
    await query(file('01_seed.sql'));
  }
  const [{ tomorrow, blocked, yesterday, far }] = await query(
    "select (d+1)::text tomorrow, (d+2)::text blocked,(d-1)::text yesterday,(d+61)::text far from (select (now() at time zone 'Asia/Almaty')::date d) t",
  );
  const [{ id: first }] = await query('select id from staff where shop_id=$1', [shop], owner);
  const reserve = ({
    staff = first,
    staffName = 'Мастер 1',
    id = service,
    date = tomorrow,
    time = '10:00',
    name = 'Test',
    phone = '+77001112233',
    consent = true,
    key = randomUUID(),
    price = 5000,
    duration = 30,
    title = 'Haircut',
  } = {}) =>
    single(
      anon('select reserve_appointment($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) result', [
        shop,
        id,
        date,
        time,
        name,
        phone,
        consent,
        key,
        price,
        duration,
        title,
        staff,
        staffName,
      ]),
    );
  const deny = assert.rejects;
  await deny(anon('insert into bookings default values'), /permission denied|row-level security/);
  assert.deepEqual(await anon('select * from shops'), []);
  const [profile] = await anon("select * from shop_profile('shop-a')");
  assert.equal(profile.name, 'Shop A');
  assert(!('owner_id' in profile));
  await deny(anon("select recent_booking_count_for_phone('+77001112233',10)"), /permission denied/);
  assert.equal(
    (await anon('select * from booked_on($1,$2,$3)', [shop, tomorrow, first])).length,
    0,
  );
  console.log('PASS public profile, private owner, blocked direct writes and private counters');
  for (const [changes, reason] of [
    [{ id: 'd2d2d2d2-d2d2-d2d2-d2d2-d2d2d2d2d2d2' }, /invalid_service/],
    [{ price: 1 }, /invalid_service/],
    [{ duration: 5 }, /invalid_service/],
    [{ title: 'Other' }, /invalid_service/],
    [{ phone: '123456' }, /invalid_input/],
    [{ name: '  ' }, /invalid_input/],
    [{ consent: false }, /invalid_input/],
    [{ time: '10:60' }, /invalid_input/],
    [{ time: '10:05' }, /outside_hours/],
    [{ time: '18:00' }, /outside_hours/],
    [{ date: yesterday }, /past_date/],
    [{ date: blocked }, /blocked_date/],
    [{ date: far }, /outside_window/],
  ])
    await deny(reserve(changes), reason);
  await query("update shop_hours set lunch_start='12:00',lunch_end='13:00'", [], owner);
  await deny(reserve({ time: '12:30' }), /lunch_break/);
  await query('update shops set taking_bookings=false', [], owner);
  await deny(reserve(), /shop_closed/);
  await query("update shops set taking_bookings=true, address='Test street'", [], owner);
  await deny(query('update services set price=-1', [], owner), /valid_service/);
  await deny(query("update shop_hours set close_time='07:00'", [], owner), /valid_schedule/);
  console.log('PASS scheduling, consent, phone, price, duration and availability validation');
  const key = randomUUID();
  const [a, b] = await Promise.all([reserve({ key }), reserve({ key })]);
  assert.deepEqual(a, b);
  assert.equal(a.booking_time, '10:00');
  assert.equal(a.cancelled, false);
  assert(!('customer_phone' in a || 'customer_name' in a));
  await deny(reserve(), /slot_taken/);
  await deny(reserve({ key, time: '11:00' }), /request_changed/);
  const [slot] = await anon('select * from booked_on($1,$2,$3)', [shop, tomorrow, first]);
  assert.deepEqual(Object.keys(slot), ['booking_date', 'booking_time', 'duration_minutes']);
  assert.deepEqual(await query('select * from bookings', [], other), []);
  const [booking] = await query('select * from bookings', [], owner);
  assert.ok(booking.consent_at);
  await query('update services set price=1 where id=$1', [service], other);
  assert.equal((await query('select price from services where id=$1', [service]))[0].price, 5000);
  const cancel = (key, id = null, uid = null) =>
    single(query('select cancel_appointment($1,$2,$3) result', [shop, key, id], uid));
  assert.equal(await cancel(null, booking.id, other), false);
  assert.equal(await cancel(randomUUID()), false);
  assert.equal(
    await single(anon('select booking_receipt($1,$2) result', [shop, randomUUID()])),
    null,
  );
  assert.equal(await cancel(key), true);
  assert.equal((await reserve({ key })).cancelled, true);
  await reserve();
  const [newBooking] = await query('select * from bookings where cancelled_at is null', [], owner);
  assert.equal(await cancel(null, newBooking.id, owner), true);
  console.log(
    'PASS private receipts, retry safety, owner isolation, customer and owner cancellations, rebooking',
  );
  const [{ id: second }] = await query(
    "insert into staff(shop_id,name) values ($1,'Dana') returning id",
    [shop],
    owner,
  );
  const asDana = { staff: second, staffName: 'Dana', phone: '+77001112255' };
  assert.equal((await query('select * from shop_hours where staff_id=$1', [second])).length, 7);
  await deny(
    query("insert into staff(shop_id,name) values ($1,'Other')", [shop], other),
    /row-level security/,
  );
  await deny(reserve({ staff: randomUUID() }), /invalid_staff/);
  await deny(reserve({ staff: second }), /invalid_staff/);
  await query('update staff set active=false where id=$1', [second], owner);
  await deny(reserve(asDana), /invalid_staff/);
  assert.deepEqual(await anon('select * from staff where id=$1', [second]), []);
  await query("update staff set active=true, service_ids='{}' where id=$1", [second], owner);
  await deny(reserve(asDana), /invalid_staff/);
  await query('update staff set service_ids=array[$2::uuid] where id=$1', [second, service], owner);
  await query("update shop_hours set open_time='11:00' where staff_id=$1", [second], owner);
  await deny(reserve(asDana), /outside_hours/);
  const pair = await Promise.all([
    reserve({ time: '16:00' }),
    reserve({ ...asDana, time: '16:00' }),
  ]);
  assert.deepEqual(
    pair.map((x) => x.staff_name),
    ['Мастер 1', 'Dana'],
  );
  await deny(reserve({ ...asDana, time: '16:00' }), /slot_taken/);
  const off = 'insert into blocked_dates(shop_id,staff_id,date) values($1,$2,$3)';
  await deny(query(off, [shop, second, tomorrow], owner), /appointments_exist/);
  await reserve({ ...asDana, time: '15:30', date: blocked });
  await deny(reserve({ time: '15:30', date: blocked }), /blocked_date/);
  assert.equal((await anon('select * from booked_on($1,$2,$3)', [shop, blocked, first])).length, 0);
  assert.equal(
    (await anon('select * from booked_on($1,$2,$3)', [shop, blocked, second])).length,
    1,
  );
  console.log(
    'PASS simultaneous staff bookings, assignments, staff shifts, restricted access and independent days off',
  );
  const hold = (time, uid = owner) =>
    query(
      'insert into staff_holds(shop_id,staff_id,booking_date,booking_time,duration_minutes) values($1,$2,$3,$4,40) returning id',
      [shop, second, tomorrow, time],
      uid,
    );
  await deny(hold('15:45'), /slot_taken/);
  await deny(hold('17:00', other), /not_authorized/);
  const [held] = await hold('17:00');
  await deny(hold('16:45'), /slot_taken/);
  await deny(reserve({ ...asDana, time: '17:30' }), /slot_taken/);
  await deny(anon('select * from staff_holds'), /permission denied/);
  assert.deepEqual(await query('select * from staff_holds', [], other), []);
  assert.equal(
    (await anon('select * from booked_on($1,$2,$3)', [shop, tomorrow, second])).length,
    2,
  );
  await query('delete from staff_holds where id=$1', [held.id], owner);
  await reserve({ ...asDana, time: '17:30' });
  console.log('PASS manual holds, interval overlap, release and owner boundaries');
  await race(reserve, query, tomorrow);
  const quota = await Promise.allSettled(
    ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30'].map((time) =>
      reserve({ time, phone: '+77001112244' }),
    ),
  );
  assert.equal(quota.filter((r) => r.status === 'fulfilled').length, 5);
  assert.match(quota.find((r) => r.status === 'rejected').reason.message, /rate_limited/);
  await query('delete from services where id=$1', [service], owner);
  assert.equal(
    (await query('select service_name from bookings where id=$1', [booking.id]))[0].service_name,
    'Haircut',
  );
  console.log('PASS concurrent quota and immutable appointment details after service deletion');
  const uid = randomUUID();
  await query('insert into auth.users(id) values ($1)', [uid]);
  const create = () =>
    query("select * from create_shop_with_defaults('login','barbershop')", [], uid);
  const [newShop] = await create();
  assert.notEqual(newShop.slug, 'login');
  await deny(create(), /duplicate key/);
  assert.equal((await query('select * from shop_hours where shop_id=$1', [newShop.id])).length, 7);
  console.log('PASS shop setup, reserved URL protection and duplicate prevention');
}
async function main() {
  const c = new Client({ ...connection, database: process.env.PGDATABASE || 'postgres' });
  await c.connect();
  try {
    await c.query('create database ' + db);
    try {
      await test();
    } finally {
      await c.query('drop database ' + db + ' with (force)');
    }
  } finally {
    await c.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
