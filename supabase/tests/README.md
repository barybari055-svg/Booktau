# Booktau integration tests

## PostgreSQL

Use a disposable local PostgreSQL 16 cluster on loopback. Install dependencies with `npm ci`. The test login needs privileges to create test databases, extensions and the two test roles. The runner creates a randomly named database, installs an Auth shim, runs tests and drops only that new database. Roles are cluster-wide and may remain. Never target a tunnel to a hosted database, an existing Supabase deployment or a shared cluster.

```sh
PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres npm run test:sql
```

Use standard PostgreSQL credentials for your local server. To test a populated upgrade as well, supply the previous trusted schema from this repository.

```sh
baseline=$(mktemp)
git show c3df31a:supabase/schema.sql > "$baseline" &&
  BOOKTAU_BASELINE="$baseline" npm run test:sql
rm -f "$baseline"
```

The default run verifies that the full schema includes the exact text of migration 004. The upgrade path seeds the older schema and tests legacy assignment. Calendar tests use tomorrow in Asia/Almaty.

- Two owners and anonymous users exercise row visibility, direct-write restrictions, price and service validation, booking consent, blocked days and breaks.
- Two specialists can book the same time. A single specialist has independent shifts, service assignments, manual holds, pauses and date closures. Five simultaneous pairs compete for the same slot.
- Retries with the same key return the same result. A changed payload fails. Cancellation works for the owner and a guest with the key. Wrong keys and unrelated owners cannot cancel.
- A separate race exercises the per-phone limit. Service deletion preserves the appointment snapshot. Signup creates default shifts and guards reserved routes.

## Browser

Run `npx playwright install chromium` once, or point `CHROMIUM_PATH` at Chromium. A clean build followed by `npm run test:browser` uses only the demo and checks the unauthenticated dashboard redirect.

For the connected UI with synthetic data, use a clean local checkout with ports 3422 and 54321 free. Keep these environment variables inside the subshell. Never deploy this build.

```sh
(
  export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
  export NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fake
  export NEXT_PUBLIC_OPERATOR_NAME=Test
  export NEXT_PUBLIC_PRIVACY_EMAIL=test@example.test
  export NEXT_PUBLIC_STORAGE_NOTICE=Test
  export NEXT_PUBLIC_RETENTION_NOTICE=Test
  export FIXTURE=local
  npm run build && npm run test:browser
)
npm run build
```

The fixture simulates API responses, including two deliberate 400 responses and a 502. It exercises a failed schedule lookup, phone validation, a slot conflict, an ambiguous confirmation, a retry, a calendar download and a private link. Owner checks include staff creation, service assignment, shifts, filters and holds. The test browser uses a different time zone from the salon.

These checks do not test real email delivery, hosted authentication, deployed grants or a production PostgREST instance. See the [pilot checklist](../../docs/PILOT.md).
