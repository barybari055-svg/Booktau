import { getAvailableSlots } from './availability';

// The demo uses synthetic data only. Never persist customer inputs here.
const store = 'booktau-demo-v2';
export const demoShop = {
  name: 'Archa Studio',
  slug: 'demo/booking',
  category: 'barbershop',
  address: 'Шымкент · Демо',
  taking_bookings: true,
};
export const demoTeam = [
  { id: 'a', name: 'Али', active: true, service_ids: null },
  { id: 'd', name: 'Дана', active: true, service_ids: [1] },
  { id: 'r', name: 'Ринат', active: true, service_ids: [2, 3] },
];
export const demoHours = demoTeam.flatMap(({ id }) =>
  ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day_key) => ({
    staff_id: id,
    day_key,
    open_time: '09:00',
    close_time: '19:00',
    closed: day_key === 'sun',
    lunch_start: '13:00',
    lunch_end: '14:00',
  })),
);
export const demoServices = [
  { id: 1, name: 'Стрижка', en: 'Haircut', kk: 'Шаш қию', duration_minutes: 45, price: 5000 },
  {
    id: 2,
    name: 'Оформление бороды',
    en: 'Beard trim',
    kk: 'Сақал түзету',
    duration_minutes: 30,
    price: 3000,
  },
  {
    id: 3,
    name: 'Стрижка и борода',
    en: 'Cut and beard',
    kk: 'Шаш және сақал',
    duration_minutes: 75,
    price: 7500,
  },
];
export function demoBookings() {
  return JSON.parse(localStorage.getItem(store) || '[]');
}
export function demoReserve(key, service, member, date, time) {
  const rows = demoBookings();
  const prior = rows.find((r) => r.id === key);
  if (prior) return prior;
  if (
    !getAvailableSlots({
      hours: demoHours.filter((h) => h.staff_id === member.id),
      existingBookings: rows.filter((r) => !r.cancelled && r.staff_id === member.id),
      dateStr: date,
      durationMinutes: service.duration_minutes,
    }).includes(time)
  )
    throw Error('slot_taken');
  const receipt = {
    id: key,
    staff_id: member.id,
    staff_name: member.name,
    service_name: service.name,
    price: service.price,
    duration_minutes: service.duration_minutes,
    booking_date: date,
    booking_time: time,
    cancelled: false,
  };
  localStorage.setItem(store, JSON.stringify([...rows, receipt]));
  return receipt;
}
export function demoCancel(key) {
  const rows = demoBookings();
  if (!rows.some((r) => r.id === key)) return false;
  localStorage.setItem(
    store,
    JSON.stringify(rows.map((r) => (r.id === key ? { ...r, cancelled: true } : r))),
  );
  return true;
}
