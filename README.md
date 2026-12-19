# Booktau

One link for a salon in Kazakhstan. Clients pick a service, specialist and time, then receive a private confirmation link. A single owner manages the team. Each specialist has a separate calendar.

**Status** — Local pilot build. The demo uses fictional data. Production hosting, privacy review, live email delivery and a real salon trial are still pending.

## Try it in a minute

Use Node.js 22, npm and a clean checkout without environment variables.

```sh
npm ci
npm run dev
```

Open [the demo](http://localhost:3000/demo/booking). Choose a haircut and a specialist, pick a time and make a test appointment. Switch to the owner view. Book the same time with the other specialist and compare the two appointments. Cancel one to reopen that time. Demo records stay in that browser's local storage and disappear when you clear site data.

The customer flow supports Russian, Kazakh and English. The dashboard, landing page and privacy notice use Russian. Prices are in tenge. Appointment times use Asia/Almaty, including for clients traveling abroad.

## What the salon can do

- Set public details, hours, lunch breaks, days off and prices. Each service has one price and duration for all specialists who offer it.
- Assign all or selected services, pause one specialist or suspend the whole salon.
- Hold time for walk-ins or phone appointments without collecting another person's data.
- See new appointments while the dashboard is open. It checks every 30 seconds. Owners can call or open a WhatsApp draft. No messages are sent automatically.
- Guests can save an event to a calendar and cancel through their private link. Anyone with that link can cancel a future appointment. Contact details stay out of the receipt.

## Prepare a connected pilot

Follow the [setup and launch checklist](docs/PILOT.md). An empty database uses [schema.sql](supabase/schema.sql) once. A database matching the previous main branch uses [migration 004](supabase/migrations/004_customer_booking.sql) once. The migration replaces the old booking API. Coordinate the database and app switch.

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

See [the test guide](supabase/tests/README.md) for PostgreSQL, the upgrade test and the browser tests with local HTTP fixtures. The browser runner launches a production build on loopback port 3422. Set `CHROMIUM_PATH` for an existing Chromium binary. The GitHub workflow covers JS, build and SQL. Run browser tests separately.

## Why I built it

Many small service businesses coordinate appointments manually. That can mean repeated availability questions, inconsistent working hours and conflicting reservations. I chose a problem that requires handling permissions, time and simultaneous requests.

## How I used AI

This is an AI-assisted project. Claude produced most of the original implementation and test-suite code. My role was to set product priorities, direct architectural decisions, review trade-offs, and personally run an end-to-end smoke test against a live Supabase project. I am continuing to build the technical understanding needed to explain, evaluate, and independently modify the system.

Codex assisted with the multi-specialist pilot, the dashboard, the customer flow and local tests. The earlier live smoke test predates this update.

## Project notes

- [Engineering decisions](docs/DECISIONS.md)
- [Validation roadmap](docs/ROADMAP.md)
- [Application portfolio notes](docs/PORTFOLIO.md)
