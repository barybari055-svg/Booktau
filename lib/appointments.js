export function phoneNumber(input) {
  if (!/^[+]?[- ()0-9]+$/.test(input.trim())) return '';
  let digits = input.replace(/\D/g, '');
  if (digits.length === 10 && !input.trim().startsWith('+')) digits = '7' + digits;
  if (digits.startsWith('8') && !input.trim().startsWith('+')) digits = '7' + digits.slice(1);
  return /^7[67]\d{9}$/.test(digits) ? '+' + digits : '';
}

export function validDay(day) {
  const valid = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const { closed, open_time: o, close_time: c, lunch_start: s, lunch_end: e } = day;
  return (
    closed ||
    (valid(o) &&
      valid(c) &&
      o < c &&
      ((!s && !e) || (valid(s) && valid(e) && o <= s && s < e && e <= c)))
  );
}

// Kazakhstan has observed UTC+5 across the country since March 2024.
// Build UTC timestamps for the current 60-day booking window.
export function calendarFile(shop, receipt, key, stamp = new Date()) {
  const utc = (d) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const start = new Date(receipt.booking_date + 'T' + receipt.booking_time + ':00+05:00');
  const end = new Date(+start + receipt.duration_minutes * 60000);
  const escape = (v) =>
    v
      .replace(/\\/g, '\\\\')
      .replace(/[\r\n]+/g, '\\n')
      .replace(/([,;])/g, '\\$1');
  // Do not put the private receipt key or the customer's contact details in calendar exports.
  const rows = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Booktau//Appointments//EN',
    'BEGIN:VEVENT',
    'UID:' + key + '@booktau',
    'DTSTAMP:' + utc(stamp),
    'DTSTART:' + utc(start),
    'DTEND:' + utc(end),
    'SUMMARY:' +
      escape([shop.name, receipt.staff_name, receipt.service_name].filter(Boolean).join(' · ')),
    'LOCATION:' + escape(shop.address || ''),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ];
  const encoder = new TextEncoder();
  return rows
    .map((row) => {
      let line = '',
        out = '';
      for (const ch of row) {
        if (encoder.encode(line + ch).length > 75) {
          out += line + '\r\n ';
          line = '';
        }
        line += ch;
      }
      return out + line;
    })
    .join('\r\n');
}
