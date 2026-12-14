-- MurgiRates AI Studio: guest people who stand beside the chicken in videos.
-- A guest is only used after you confirm that the person gave permission.
-- Run once in the Supabase SQL Editor. Safe to run again.

create table if not exists public.studio_guests (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 60),
  name_ur       text not null default '' check (char_length(name_ur) <= 60),
  role_en       text not null default '' check (char_length(role_en) <= 90),
  role_ur       text not null default '' check (char_length(role_ur) <= 90),
  fame_en       text not null default '' check (char_length(fame_en) <= 200),
  fame_ur       text not null default '' check (char_length(fame_ur) <= 200),
  photo_url     text not null check (photo_url ~ '^https://[^ ]+$' and char_length(photo_url) <= 400),
  categories    text[] not null default '{}',
  side          text not null default 'right' check (side in ('left','right')),
  enabled       boolean not null default false,
  consent_given boolean not null default false,
  consent_note  text not null default '' check (char_length(consent_note) <= 300),
  consent_at    timestamptz,
  appearances   integer not null default 0 check (appearances >= 0),
  last_used_at  timestamptz,
  sort_order    integer not null default 10 check (sort_order between 0 and 999),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- A guest can never be switched on without the permission tick.
  constraint studio_guests_consent_before_enabled check (not enabled or consent_given),
  -- At least one reason of popularity, in Urdu or English.
  constraint studio_guests_has_reason check (char_length(fame_en) > 0 or char_length(fame_ur) > 0)
);

alter table public.studio_guests enable row level security;
drop policy if exists studio_guests_select on public.studio_guests;
drop policy if exists studio_guests_insert on public.studio_guests;
drop policy if exists studio_guests_update on public.studio_guests;
create policy studio_guests_select on public.studio_guests for select to studio_writer using (true);
create policy studio_guests_insert on public.studio_guests for insert to studio_writer with check (true);
create policy studio_guests_update on public.studio_guests for update to studio_writer using (true) with check (true);
grant select, insert, update on public.studio_guests to studio_writer;

-- Custom videos can also have a guest.
alter table public.studio_custom_videos add column if not exists guest_id uuid;

-- How many seconds the guest introduction takes in a video.
insert into public.studio_settings (key, value) values ('guest_intro_seconds', '6'::jsonb)
on conflict (key) do nothing;
