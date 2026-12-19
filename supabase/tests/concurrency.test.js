const assert = require('node:assert/strict');

module.exports = async function race(reserve, query, tomorrow) {
  for (const [i, time] of ['13:00', '13:30', '14:00', '14:30', '15:00'].entries()) {
    const outcomes = await Promise.allSettled(
      [1, 2].map((n) => reserve({ time, phone: '+770020000' + i + n })),
    );
    assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1);
    assert.match(outcomes.find((o) => o.status === 'rejected').reason.message, /slot_taken/);
    const rows = await query(
      'select id from bookings where booking_date=$1 and booking_time=$2 and cancelled_at is null',
      [tomorrow, time],
    );
    assert.equal(rows.length, 1);
  }
  console.log('PASS five simultaneous booking races, exactly one stored appointment per time');
};
