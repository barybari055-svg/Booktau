'use client';

import './globals.css';
import ErrorPage from './error';

export default function GlobalError({ reset }) {
  return (
    <html lang="ru">
      <body>
        <ErrorPage reset={reset} />
      </body>
    </html>
  );
}
