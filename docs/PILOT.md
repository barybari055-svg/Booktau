# Salon pilot checklist

## Use fictional data until the launch review

For a product walkthrough, run the demo from the [README](../README.md). For a private integration test, use an isolated Supabase environment and test accounts you control. Real customer details and real contact numbers should stay out of test systems and screenshots.

## Install or upgrade

1. Back up the database and test a restore before upgrading. Check for duplicate shops per owner, orphaned calendar rows, invalid services and shifts, and existing slugs that match app routes. Reconcile any issues with the owner. The upgrade fails on duplicates or orphans to avoid dropping records.
2. For a fresh Supabase project, run `supabase/schema.sql` once in the SQL Editor. It already includes 004. For an existing project matching main at `c3df31a`, pause traffic and run only `supabase/migrations/004_customer_booking.sql`. Check custom migrations and grants before applying. In particular, the booking foreign key and the unique constraints on hours and dates must have their original names.
3. Deploy matching code and database together. The old booking RPCs are removed. Existing hours, days off and appointments belong to **Мастер 1**. Rename that first specialist. Existing appointments retain their original details and have no guest cancellation key. The owner can cancel them. If rollback is needed, keep traffic paused, reconcile any new bookings, and restore the matching backup and previous code together.
4. Copy `.env.local.example` to `.env.local`. Set the project URL and anonymous or publishable key. Keep privileged keys out of the browser and Git. Fill the four public notice fields accurately. Use clearly labeled test details in an isolated test system. Rebuild after changes. The UI checks for the notice before showing signup or new booking forms. It does not close the database API. Restrict staging access independently.
5. Set the Supabase Auth site URL and allow the exact `/login` and `/reset-password` redirects on your own origin. Use HTTPS outside localhost. Configure email delivery and test confirmation and recovery in the browser that started each request. Verify expiry, logout and returning to a protected URL.

## Test with a salon manager

- Create an owner account and salon. In **Профиль**, keep online booking off during setup. Add a public phone number and meeting address. Use **Услуги** to create two services at different prices and durations.
- In **Команда**, rename the first specialist. Add a second specialist and assign only one service. Check their copied shifts in **График**, adjust one person's hours, save each day and enable that specialist. Verify public display names with the staff.
- Add a lunch break, a day off and a 45-minute hold for a walk-in. Check existing appointments before changing shifts. The change affects future availability and keeps existing reservations.
- Enable booking, open the public link in two separate browsers and race for the same specialist and time. One should succeed. The other specialist should still be available for that time if their service and shift allow it.
- Save the guest link and calendar file. Check the appointment in **Записи**. Cancel from the guest view and verify the slot reopens. Repeat with an owner cancellation. Check that a second salon sees none of these customers.
- Keep the dashboard open during a staffed pilot. Agree who watches it, checks new bookings, contacts clients about changes and handles lost links. Cancellation does not update a downloaded calendar file. A matching phone format does not verify phone ownership.
- Record time to first successful booking, mistakes, missed notifications and what help the owner needed. Keep feedback anonymous. No automated reminders, separate staff logins or payments are included.

## Before collecting real data

- Review [Kazakhstan's personal data law](https://adilet.zan.kz/rus/docs/Z1300000094), including Articles 8, 10-1, 12 and 16, with a qualified local adviser. Confirm in-country storage, operators and processors, transfers, notices, consent records, retention, deletion and any notification duties. Check backups, logs and authentication data. Environment variables alone do not establish compliance.
- Implement and test the stated retention and deletion process. Cancellation keeps the appointment record. Exclude personal details and private links from monitoring and analytics. Test backup restoration and an incident response contact.
- Run a clean-account test with the actual Auth, email and PostgREST deployment. Confirm table grants, RLS, no public customer lists and no access across salons. Check actual mobile devices, the calendar import and WhatsApp drafts before taking real bookings.
- Pilot one salon with a manual fallback and check the calendar daily. Disable intake in **Профиль** if appointments cannot be monitored.
