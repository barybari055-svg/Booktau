import Booking from '../booking';
export const metadata = { title: 'Онлайн-запись', robots: { index: false } };
export default async function BookingPage({ params }) {
  const { slug } = await params;
  return <Booking key={slug} slug={slug} />;
}
