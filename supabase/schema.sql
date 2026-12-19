-- Booktau database schema
-- Run this once in Supabase → SQL Editor

create extension if not exists "pgcrypto";

create table shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id),
  slug text unique not null,
  name text not null,
  category text not null default 'barbershop',
  created_at timestamptz default now()
);

create table shop_hours (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  day_key text not null check (day_key in ('mon','tue','wed','thu','fri','sat','sun')),
  closed boolean not null default false,
  open_time text,
  close_time text,
  lunch_start text,
  lunch_end text,
  unique(shop_id, day_key)
);

create table services (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  name text not null,
  price integer not null,
  duration_minutes integer not null,
  created_at timestamptz default now()
);

create table blocked_dates (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  date date not null,
  unique(shop_id, date)
);

create table bookings (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete cascade,
  service_id uuid references services(id),
  service_name text not null,
  price integer not null,
  duration_minutes integer not null,
  booking_date date not null,
  booking_time text not null,
  customer_name text not null,
  customer_phone text not null,
  created_at timestamptz default now()
);

create index idx_bookings_shop_date on bookings(shop_id, booking_date);
create index idx_bookings_phone on bookings(customer_phone);

-- Row Level Security
alter table shops enable row level security;
alter table shop_hours enable row level security;
alter table services enable row level security;
alter table blocked_dates enable row level security;
alter table bookings enable row level security;

-- Anyone can read shop info, hours, services, blocked dates — needed for the public booking page
create policy "Public read shops" on shops for select using (true);
create policy "Public read hours" on shop_hours for select using (true);
create policy "Public read services" on services for select using (true);
create policy "Public read blocked dates" on blocked_dates for select using (true);

-- Internal quota helpers used by reserve_appointment.
create or replace function public.recent_booking_count_for_shop(p_shop_id uuid, p_minutes int)
returns bigint
language sql
security definer
set search_path = public
as $$
  select count(*) from bookings
  where shop_id = p_shop_id
  and created_at > now() - (p_minutes || ' minutes')::interval;
$$;

create or replace function public.recent_booking_count_for_phone(p_phone text, p_minutes int)
returns bigint
language sql
security definer
set search_path = public
as $$
  select count(*) from bookings
  where customer_phone = p_phone
  and created_at > now() - (p_minutes || ' minutes')::interval;
$$;

-- Only the authenticated owner can create or edit their own shop
create policy "Owners can create own shop" on shops for insert with check (auth.uid() = owner_id);
create policy "Owners can update own shop" on shops for update using (auth.uid() = owner_id);

-- Only the authenticated owner can manage their own hours, services, and blocked dates
create policy "Owners can manage own hours" on shop_hours for all using (
  shop_id in (select id from shops where owner_id = auth.uid())
);
create policy "Owners can manage own services" on services for all using (
  shop_id in (select id from shops where owner_id = auth.uid())
);
create policy "Owners can manage own blocked dates" on blocked_dates for all using (
  shop_id in (select id from shops where owner_id = auth.uid())
);

-- Only the authenticated owner can read their own shop's bookings
create policy "Owners can view own bookings" on bookings for select using (
  shop_id in (select id from shops where owner_id = auth.uid())
);

-- Only the authenticated owner can cancel their own shop's bookings
create policy "Owners can cancel own bookings" on bookings for delete using (
  shop_id in (select id from shops where owner_id = auth.uid())
);

-- ---------------------------------------------------------------------------
-- Booking integrity functions (public slot reads + validated writes)
-- ---------------------------------------------------------------------------

create or replace function public.time_to_minutes(t text)
returns integer
language sql
immutable
as $$
  select (split_part(t, ':', 1)::integer * 60 + split_part(t, ':', 2)::integer);
$$;

create or replace function public.booking_intervals_overlap(
  p_start_a integer,
  p_duration_a integer,
  p_start_b integer,
  p_duration_b integer
)
returns boolean
language sql
immutable
as $$
  select p_start_a < (p_start_b + p_duration_b) and (p_start_a + p_duration_a) > p_start_b;
$$;

-- Creates a shop and its default working hours in one transaction. Previously
-- these were two separate client-side inserts (shops, then shop_hours) with
-- no error check on the second -- if it failed, the shop existed with zero
-- hours rows and no way to add them from the dashboard (every day appeared
-- "closed" forever with no owner-facing fix). Bundling both into one
-- SECURITY DEFINER function makes that impossible: either the whole thing
-- succeeds, or nothing is created and the signup form's existing error
-- handling applies. owner_id comes from auth.uid(), never from the caller,
-- so this can't be used to create a shop under someone else's account.
create or replace function public.create_shop_with_defaults(p_name text, p_category text)
returns shops
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid := auth.uid();
  v_base_slug text;
  v_slug text;
  v_shop shops%rowtype;
begin
  if v_owner_id is null then
    raise exception using message = 'not_authenticated: You must be logged in to create a shop.';
  end if;

  if p_name is null or trim(p_name) = '' then
    raise exception using message = 'invalid_input: Shop name is required.';
  end if;

  v_base_slug := lower(regexp_replace(trim(p_name), '[^a-zA-Z0-9]+', '', 'g'));
  if v_base_slug = '' then
    v_base_slug := 'myshop';
  end if;

  v_slug := v_base_slug;
  for i in 2..51 loop
    exit when not exists (select 1 from shops where slug = v_slug);
    v_slug := v_base_slug || '-' || i;
  end loop;

  insert into shops (owner_id, name, category, slug)
  values (v_owner_id, trim(p_name), p_category, v_slug)
  returning * into v_shop;

  insert into shop_hours (shop_id, day_key, closed, open_time, close_time, lunch_start, lunch_end)
  values
    (v_shop.id, 'mon', false, '10:00', '19:00', '13:00', '14:00'),
    (v_shop.id, 'tue', false, '10:00', '19:00', '13:00', '14:00'),
    (v_shop.id, 'wed', false, '10:00', '19:00', '13:00', '14:00'),
    (v_shop.id, 'thu', false, '10:00', '19:00', '13:00', '14:00'),
    (v_shop.id, 'fri', false, '10:00', '19:00', '13:00', '14:00'),
    (v_shop.id, 'sat', false, '11:00', '17:00', null, null),
    (v_shop.id, 'sun', true, '10:00', '19:00', null, null);

  return v_shop;
end;
$$;

revoke all on function public.create_shop_with_defaults(text, text) from public;
grant execute on function public.create_shop_with_defaults(text, text) to authenticated;

-- Recovery path for any shop that's already in the broken state this fix
-- prevents going forward (a shop with zero shop_hours rows). Only inserts
-- if the caller owns the shop AND it genuinely has no hours yet -- calling
-- this on a shop that already has hours is a safe no-op, not a duplicate.
create or replace function public.add_default_hours_if_missing(p_shop_id uuid)
returns setof shop_hours
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from shops where id = p_shop_id and owner_id = auth.uid()) then
    raise exception using message = 'not_authorized: You do not own this shop.';
  end if;

  if exists (select 1 from shop_hours where shop_id = p_shop_id) then
    return query select * from shop_hours where shop_id = p_shop_id;
    return;
  end if;

  return query
    insert into shop_hours (shop_id, day_key, closed, open_time, close_time, lunch_start, lunch_end)
    values
      (p_shop_id, 'mon', false, '10:00', '19:00', '13:00', '14:00'),
      (p_shop_id, 'tue', false, '10:00', '19:00', '13:00', '14:00'),
      (p_shop_id, 'wed', false, '10:00', '19:00', '13:00', '14:00'),
      (p_shop_id, 'thu', false, '10:00', '19:00', '13:00', '14:00'),
      (p_shop_id, 'fri', false, '10:00', '19:00', '13:00', '14:00'),
      (p_shop_id, 'sat', false, '11:00', '17:00', null, null),
      (p_shop_id, 'sun', true, '10:00', '19:00', null, null)
    returning *;
end;
$$;

revoke all on function public.add_default_hours_if_missing(uuid) from public;
grant execute on function public.add_default_hours_if_missing(uuid) to authenticated;

-- 004_customer_booking.sql
-- Run once against Booktau main after migrations through 003, before deploying the UI.
begin;

alter table public.shops
  add column address text check (char_length(address) <= 180),
  add column contact_phone text check (contact_phone ~ '^\+7[67][0-9]{9}$'),
  add column taking_bookings boolean not null default true;

alter table public.services add constraint valid_service check (
  char_length(trim(name)) between 1 and 80 and price between 0 and 100000000
  and duration_minutes between 1 and 720
) not valid;
alter table public.shop_hours add constraint valid_schedule check (closed or (
  open_time is not null and close_time is not null
  and open_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  and close_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and open_time < close_time
  and ((lunch_start is null and lunch_end is null) or
    (lunch_start is not null and lunch_end is not null
      and lunch_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and lunch_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      and open_time <= lunch_start and lunch_start < lunch_end and lunch_end <= close_time))
)) not valid;

-- A service can be removed without deleting existing appointment snapshots.
alter table public.bookings
  drop constraint bookings_service_id_fkey,
  add constraint bookings_service_id_fkey foreign key(service_id) references public.services(id) on delete set null,
  add column cancelled_at timestamptz,
  add column consent_at timestamptz,
  add column manage_key uuid unique;

-- A salon has one owner. Each specialist has independent appointments, shifts
-- and time off. NULL service_ids includes future services, [] offers none.
create table public.staff (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  active boolean not null default true,
  service_ids uuid[],
  created_at timestamptz not null default now(),
  unique (shop_id,id)
);
create unique index staff_name_per_shop on public.staff(shop_id,lower(trim(name)));
alter table public.staff enable row level security;
revoke all on public.staff from public,anon,authenticated;
grant select on public.staff to anon,authenticated;
grant insert (shop_id,name,active,service_ids),update (name,active,service_ids) on public.staff to authenticated;
create policy "Public team" on public.staff for select using (active);
create policy "Manage own team" on public.staff for all to authenticated
  using (shop_id in (select id from public.shops where owner_id=auth.uid()))
  with check (shop_id in (select id from public.shops where owner_id=auth.uid()));

-- Map all historical records to one initial specialist per shop. An unowned
-- calendar record must be reconciled first, so NOT NULL never hides orphan data.
insert into public.staff(shop_id,name) select id,'Мастер 1' from public.shops;
alter table public.shop_hours add column staff_id uuid;
alter table public.blocked_dates add column staff_id uuid;
alter table public.bookings add column staff_id uuid, add column staff_name text;
update public.shop_hours h set staff_id=s.id from public.staff s where h.shop_id=s.shop_id;
update public.blocked_dates b set staff_id=s.id from public.staff s where b.shop_id=s.shop_id;
update public.bookings b set staff_id=s.id,staff_name=s.name from public.staff s where b.shop_id=s.shop_id;
alter table public.shop_hours drop constraint shop_hours_shop_id_day_key_key,
  alter column staff_id set not null, alter column shop_id set not null,
  add foreign key(shop_id,staff_id) references public.staff(shop_id,id),
  add unique(staff_id,day_key);
alter table public.blocked_dates drop constraint blocked_dates_shop_id_date_key,
  alter column staff_id set not null, alter column shop_id set not null,
  add foreign key(shop_id,staff_id) references public.staff(shop_id,id),
  add unique(staff_id,date);
alter table public.bookings alter column staff_id set not null, alter column staff_name set not null,
  alter column shop_id set not null,
  add foreign key(shop_id,staff_id) references public.staff(shop_id,id);
create index active_staff_visits on public.bookings(staff_id,booking_date) where cancelled_at is null;

create function public.first_specialist() returns trigger language plpgsql
security definer set search_path = pg_catalog,public as $$
begin
  insert into public.staff(shop_id,name) values(new.id,'Мастер 1');
  return new;
end;
$$;
create trigger init_team after insert on public.shops for each row execute function public.first_specialist();

-- Each added staff member starts with an independent copy of the first weekly
-- schedule. Time off, appointments and subsequent edits are never copied.
create function public.copy_staff_hours() returns trigger language plpgsql
security definer set search_path = pg_catalog,public as $$
begin
  insert into public.shop_hours(shop_id,staff_id,day_key,closed,open_time,close_time,lunch_start,lunch_end)
    select new.shop_id,new.id,h.day_key,h.closed,h.open_time,h.close_time,h.lunch_start,h.lunch_end
    from public.shop_hours h where h.staff_id=(
      select id from public.staff where shop_id=new.shop_id and id<>new.id order by created_at,id limit 1);
  return new;
end;
$$;
create trigger init_shifts after insert on public.staff for each row execute function public.copy_staff_hours();

-- Existing shop creation and recovery functions insert the seven default
-- shifts without a staff_id. Assign them to the first specialist.
create function public.staff_calendar_guard() returns trigger language plpgsql
security definer set search_path = pg_catalog,public as $$
begin
  if new.staff_id is null then
    select id into new.staff_id from public.staff where shop_id=new.shop_id order by created_at,id limit 1;
  end if;
  if tg_table_name='blocked_dates' then
    if auth.uid() is not null and not exists(select from public.shops where id=new.shop_id and owner_id=auth.uid())
      then raise exception 'not_authorized'; end if;
    perform pg_advisory_xact_lock(1,hashtext(new.shop_id::text));
    if exists(select from public.bookings where shop_id=new.shop_id and staff_id=new.staff_id
        and booking_date=new.date and cancelled_at is null
        and booking_date+booking_time::time > (clock_timestamp() at time zone 'Asia/Almaty')) then
      raise exception 'appointments_exist';
    end if;
  end if;
  return new;
end;
$$;
create trigger initial_staff_hours before insert on public.shop_hours for each row execute function public.staff_calendar_guard();
create trigger check_time_off before insert or update on public.blocked_dates for each row execute function public.staff_calendar_guard();


-- Keep the old API closed. In particular, clients must not be able to skip
-- consent or use a public helper to look up recent activity for arbitrary phones.
drop function if exists public.create_booking(uuid,uuid,date,text,text,text);
drop function if exists public.get_shop_booking_slots(uuid);
drop policy if exists "Rate limit bookings per shop" on bookings;
drop policy if exists "Rate limit bookings per phone" on bookings;
drop policy if exists "Owners can cancel own bookings" on bookings;
revoke all on function public.recent_booking_count_for_shop(uuid,int) from public,anon,authenticated;
revoke all on function public.recent_booking_count_for_phone(text,int) from public,anon,authenticated;
revoke all on public.bookings from anon,authenticated;
grant select on public.bookings to authenticated;
grant select on public.shops, public.services, public.shop_hours, public.blocked_dates to anon,authenticated;
revoke update,insert on public.shops from anon,authenticated;
grant update (name, category, address, contact_phone, taking_bookings) on public.shops to authenticated;
grant insert,update,delete on public.services, public.shop_hours, public.blocked_dates to authenticated;
-- Only expose shops to their owners through the table. Public details go through shop_profile.
drop policy "Public read shops" on public.shops;
create policy "Read own shop" on public.shops for select to authenticated using (owner_id = auth.uid());

create function public.shop_profile(p_slug text)
returns table(id uuid, slug text, name text, category text, address text, contact_phone text, taking_bookings boolean)
language sql stable security definer set search_path = pg_catalog, public as $$
  select s.id,s.slug,s.name,s.category,s.address,s.contact_phone,s.taking_bookings
  from public.shops s where s.slug = p_slug;
$$;

-- Hold a portion of a shift for a walk-in or a booking taken elsewhere.
-- No customer details are collected for a hold. Only busy time is public.
create table public.staff_holds (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  staff_id uuid not null,
  foreign key (shop_id,staff_id) references public.staff(shop_id,id) on delete cascade,
  booking_date date not null,
  booking_time text not null check (booking_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  duration_minutes integer not null check (duration_minutes between 1 and 1440
    and public.time_to_minutes(booking_time)+duration_minutes<=1440)
);
create index holds_staff_date on public.staff_holds(staff_id,booking_date);
alter table public.staff_holds enable row level security;
revoke all on public.staff_holds from public,anon,authenticated;
grant select,insert,delete on public.staff_holds to authenticated;
create policy "Own holds" on public.staff_holds for all to authenticated
  using (shop_id in (select id from public.shops where owner_id=auth.uid()))
  with check (shop_id in (select id from public.shops where owner_id=auth.uid()));

create function public.check_hold() returns trigger language plpgsql
security definer set search_path = pg_catalog,public as $$
declare
  local_today date := (clock_timestamp() at time zone 'Asia/Almaty')::date;
begin
  if not exists(select from public.shops where id=new.shop_id and owner_id=auth.uid())
    then raise exception 'not_authorized'; end if;
  if new.booking_date not between local_today and local_today+60 then raise exception 'outside_window'; end if;
  perform pg_advisory_xact_lock(1,hashtext(new.shop_id::text));
  if exists(select from public.booked_on(new.shop_id,new.booking_date,new.staff_id) b
      where public.booking_intervals_overlap(public.time_to_minutes(new.booking_time),new.duration_minutes,
        public.time_to_minutes(b.booking_time),b.duration_minutes)) then
    raise exception 'slot_taken';
  end if;
  return new;
end;
$$;
create trigger protect_hold before insert on public.staff_holds for each row execute function public.check_hold();


-- Return one day's busy intervals. No names, IDs, phones, or cancellation links.
create function public.booked_on(p_shop_id uuid,p_date date,p_staff_id uuid)
returns table(booking_date date,booking_time text,duration_minutes integer)
language sql stable security definer set search_path = pg_catalog, public as $$
  select b.booking_date,b.booking_time,b.duration_minutes from public.bookings b
  where b.shop_id = p_shop_id and b.staff_id=p_staff_id and b.booking_date = p_date and b.cancelled_at is null
    and p_date between (now() at time zone 'Asia/Almaty')::date
      and (now() at time zone 'Asia/Almaty')::date + 60
  union all
  select h.booking_date,h.booking_time,h.duration_minutes from public.staff_holds h
  where h.shop_id=p_shop_id and h.staff_id=p_staff_id and h.booking_date=p_date
    and p_date between (now() at time zone 'Asia/Almaty')::date
      and (now() at time zone 'Asia/Almaty')::date + 60;
$$;

-- A private link is a bearer capability. Only return what the guest needs.
create function public.booking_receipt(p_shop_id uuid,p_key uuid)
returns jsonb language sql stable security definer set search_path = pg_catalog, public as $$
  select jsonb_build_object('staff_name',b.staff_name,'service_name',b.service_name,'price',b.price,
    'duration_minutes',b.duration_minutes,'booking_date',b.booking_date,
    'booking_time',b.booking_time,'cancelled',b.cancelled_at is not null)
  from public.bookings b where b.shop_id=p_shop_id and b.manage_key=p_key;
$$;

create function public.reserve_appointment(
  p_shop_id uuid,p_service_id uuid,p_date date,p_time text,p_name text,p_phone text,
  p_consent boolean,p_key uuid,p_price int,p_duration int,p_service_name text,p_staff_id uuid,p_staff_name text
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  svc public.services%rowtype;
  specialist public.staff%rowtype;
  hours public.shop_hours%rowtype;
  prior public.bookings%rowtype;
  start_min int;
  local_now timestamp;
begin
  p_name := btrim(p_name);
  if p_key is null or p_consent is not true or p_date is null or p_time is null
     or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     or p_phone is null or p_phone !~ '^\+7[67][0-9]{9}$'
     or p_name is null or char_length(p_name) not between 1 and 80
     or p_name ~ '[[:cntrl:]]' or p_name !~ '[^[:space:]]' then
    raise exception 'invalid_input';
  end if;
  -- Per-shop and per-phone locks in a fixed order serialize both quotas and overlap checks.
  perform pg_advisory_xact_lock(1,hashtext(p_shop_id::text));
  perform pg_advisory_xact_lock(2,hashtext(p_phone));
  select * into prior from public.bookings where manage_key = p_key;
  if found then
    if prior.staff_id=p_staff_id and prior.staff_name=p_staff_name and prior.shop_id=p_shop_id and prior.booking_date=p_date and prior.booking_time=p_time
       and prior.customer_phone=p_phone and prior.customer_name=p_name
       and prior.service_name=p_service_name and prior.price=p_price
       and prior.duration_minutes=p_duration and (prior.service_id=p_service_id or prior.service_id is null) then
      return public.booking_receipt(p_shop_id,p_key);
    end if;
    raise exception 'request_changed';
  end if;
  local_now := clock_timestamp() at time zone 'Asia/Almaty';
  if p_date < local_now::date then raise exception 'past_date'; end if;
  if p_date > local_now::date + 60 then raise exception 'outside_window'; end if;
  if p_date + p_time::time <= local_now then raise exception 'past_time'; end if;
  perform 1 from public.shops where id=p_shop_id and taking_bookings for share;
  if not found then raise exception 'shop_closed'; end if;
  select * into specialist from public.staff where id=p_staff_id and shop_id=p_shop_id and active for share;
  if not found or specialist.name is distinct from p_staff_name
      or (specialist.service_ids is not null and array_position(specialist.service_ids,p_service_id) is null)
     then raise exception 'invalid_staff'; end if;
  select * into svc from public.services where id=p_service_id and shop_id=p_shop_id for share;
  if not found or svc.duration_minutes not between 1 and 720 or svc.price < 0
     or svc.price is distinct from p_price or svc.duration_minutes is distinct from p_duration
     or svc.name is distinct from p_service_name then raise exception 'invalid_service'; end if;
  if exists(select from public.blocked_dates where shop_id=p_shop_id and staff_id=p_staff_id and date=p_date) then
    raise exception 'blocked_date';
  end if;
  select * into hours from public.shop_hours where shop_id=p_shop_id and staff_id=p_staff_id and day_key=
    (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from p_date)::int+1] for share;
  if not found or hours.closed or hours.open_time is null or hours.close_time is null then
    raise exception 'shop_closed';
  end if;
  start_min := public.time_to_minutes(p_time);
  if start_min < public.time_to_minutes(hours.open_time)
     or mod(start_min-public.time_to_minutes(hours.open_time),30) <> 0
     or start_min + svc.duration_minutes > public.time_to_minutes(hours.close_time) then
    raise exception 'outside_hours';
  end if;
  if hours.lunch_start is not null and start_min < public.time_to_minutes(hours.lunch_end)
    and start_min+svc.duration_minutes > public.time_to_minutes(hours.lunch_start) then
    raise exception 'lunch_break';
  end if;
  if public.recent_booking_count_for_shop(p_shop_id,10)>=20 or
     public.recent_booking_count_for_phone(p_phone,10)>=5 then raise exception 'rate_limited'; end if;
  if exists(select from public.booked_on(p_shop_id,p_date,p_staff_id) b
    where public.booking_intervals_overlap(start_min,svc.duration_minutes,
      public.time_to_minutes(b.booking_time),b.duration_minutes)) then raise exception 'slot_taken'; end if;
  insert into public.bookings(shop_id,staff_id,staff_name,service_id,service_name,price,duration_minutes,
    booking_date,booking_time,customer_name,customer_phone,consent_at,manage_key)
  values(p_shop_id,specialist.id,specialist.name,svc.id,svc.name,svc.price,svc.duration_minutes,p_date,p_time,p_name,p_phone,now(),p_key);
  return public.booking_receipt(p_shop_id,p_key);
end;
$$;

create function public.cancel_appointment(p_shop_id uuid,p_key uuid default null,p_booking_id uuid default null)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.bookings b set cancelled_at=coalesce(b.cancelled_at,now())
  where b.shop_id=p_shop_id
    and (b.manage_key=p_key or (b.id=p_booking_id and exists(
      select from public.shops s where s.id=p_shop_id and s.owner_id=auth.uid())))
    and b.booking_date + b.booking_time::time > (clock_timestamp() at time zone 'Asia/Almaty');
  return found;
end;
$$;

revoke all on function public.shop_profile(text), public.booked_on(uuid,date,uuid),
  public.booking_receipt(uuid,uuid),public.cancel_appointment(uuid,uuid,uuid),
  public.reserve_appointment(uuid,uuid,date,text,text,text,boolean,uuid,int,int,text,uuid,text) from public;
grant execute on function public.shop_profile(text),public.booked_on(uuid,date,uuid),
  public.booking_receipt(uuid,uuid),public.cancel_appointment(uuid,uuid,uuid),
  public.reserve_appointment(uuid,uuid,date,text,text,text,boolean,uuid,int,int,text,uuid,text) to anon,authenticated;

-- Keep one schedule per owner. Do not silently discard any pre-existing duplicate shops.
create unique index booktau_owner_shop on public.shops(owner_id) where owner_id is not null;
create function public.init_shop_slug() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if new.slug in ('signup','login','privacy','dashboard','forgot-password','reset-password','demo','api')
     or new.slug='myshop' then
    new.slug := new.slug || '-' || left(new.id::text,8);
  end if;
  return new;
end;
$$;
create trigger protect_shop_slug before insert on public.shops for each row execute function public.init_shop_slug();

notify pgrst, 'reload schema';
commit;
