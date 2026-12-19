import assert from 'node:assert/strict';
import { localDateStr, localTime, addDays, getAvailableSlots, isFuture } from '../availability.js';
import { phoneNumber, validDay, calendarFile } from '../appointments.js';

const now = new Date('2026-12-31T19:01:00Z');
assert.equal(localDateStr(now), '2027-01-01');
assert.equal(localTime(now), '00:01');
assert.equal(addDays('2028-02-28', 1), '2028-02-29');
assert.equal(isFuture({ booking_date: '2027-01-01', booking_time: '00:01' }, now), false);
const hrs = {
  closed: false,
  open_time: '09:15',
  close_time: '11:00',
  lunch_start: '09:45',
  lunch_end: '10:15',
};
assert(validDay(hrs));
assert(!validDay({ ...hrs, lunch_end: '11:30' }));
assert(!validDay({ ...hrs, open_time: '11:15' }));
const opts = {
  hours: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day_key) => ({ ...hrs, day_key })),
  existingBookings: [],
  now,
  durationMinutes: 30,
};
assert.deepEqual(getAvailableSlots({ ...opts, dateStr: '2026-12-31' }), []);
assert.deepEqual(getAvailableSlots({ ...opts, dateStr: '2027-01-01' }), ['09:15', '10:15']);
assert.deepEqual(getAvailableSlots({ ...opts, dateStr: addDays(localDateStr(now), 61) }), []);
for (const p of ['+7 (701) 555-12-34', '87015551234', '7015551234'])
  assert.equal(phoneNumber(p), '+77015551234');
for (const p of ['+78005555555', '+7700123456', 'abc', '7xxx1234567', '++77015551234'])
  assert.equal(phoneNumber(p), '');
const calendar = calendarFile(
  { name: 'Шымкент'.repeat(7), address: 'A;B,C' },
  {
    booking_date: '2027-01-01',
    booking_time: '00:01',
    duration_minutes: 30,
    service_name: 'Haircut\nEND:VEVENT',
  },
  'uid',
  now,
);
assert(calendar.includes('DTSTART:20261231T190100Z'));
assert(calendar.includes('DTEND:20261231T193100Z'));
assert(calendar.includes('LOCATION:A\\;B\\,C'));
assert.equal(calendar.split('\r\nEND:VEVENT').length, 2);
assert(calendar.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
console.log('PASS time zone, date boundaries, contact format, schedule and calendar');
