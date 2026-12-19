import './globals.css';

export const metadata = {
  title: { default: 'Booktau · Онлайн-запись', template: '%s | Booktau' },
  description:
    'Онлайн-запись к мастерам в Казахстане. Выберите услугу и удобное время без регистрации.',
  applicationName: 'Booktau',
  referrer: 'no-referrer',
};
export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
