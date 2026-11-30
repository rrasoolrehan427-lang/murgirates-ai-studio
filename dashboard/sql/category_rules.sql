-- MurgiRates AI Studio: per-category video rules.
-- Run once in the Supabase SQL Editor (project "poultry hub"). Safe to run again.

create table if not exists public.studio_category_rules (
  cat               text primary key,
  label             text not null,
  enabled           boolean not null default false,
  min_rates         integer not null default 5   check (min_rates between 1 and 500),
  expected_avg      integer not null default 10  check (expected_avg between 1 and 500),
  planned_time      text not null default '13:00' check (planned_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  latest_time       text not null default '20:00' check (latest_time  ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  recheck_minutes   integer not null default 10  check (recheck_minutes between 5 and 60),
  intro_seconds     numeric(4,1) not null default 5   check (intro_seconds between 0 and 30),
  outro_seconds     numeric(4,1) not null default 5   check (outro_seconds between 0 and 30),
  seconds_per_rate  numeric(3,1) not null default 1.4 check (seconds_per_rate between 0.5 and 10),
  max_seconds       integer not null default 30  check (max_seconds between 5 and 600),
  over_max_action   text not null default 'split' check (over_max_action in ('split','shorten')),
  voice_mode        text not null default 'highlights' check (voice_mode in ('all','highlights')),
  updated_at        timestamptz not null default now()
);

alter table public.studio_category_rules enable row level security;

drop policy if exists studio_rules_select on public.studio_category_rules;
drop policy if exists studio_rules_insert on public.studio_category_rules;
drop policy if exists studio_rules_update on public.studio_category_rules;
create policy studio_rules_select on public.studio_category_rules for select to studio_writer using (true);
create policy studio_rules_insert on public.studio_category_rules for insert to studio_writer with check (true);
create policy studio_rules_update on public.studio_category_rules for update to studio_writer using (true) with check (true);

-- The studio login may read, add and change rules, but never delete them.
grant select, insert, update on public.studio_category_rules to studio_writer;

-- Starting values, based on the last 30 days of real rates.
-- Farm and auction (mandi) videos are ON; the other categories start OFF until you turn them on.
insert into public.studio_category_rules
  (cat, label, enabled, min_rates, expected_avg, planned_time, latest_time, seconds_per_rate, max_seconds)
values
  ('farm',   'Farm rates',            true,  50, 80, '21:00', '23:45', 1.4, 150),
  ('mandi',  'Auction (mandi) rates', true,   8, 10, '12:00', '18:00', 1.5,  30),
  ('live',   'Live bird rates',       false,  8, 12, '13:00', '20:00', 1.5,  45),
  ('egg',    'Egg rates',             false,  6, 10, '13:00', '20:00', 1.5,  30),
  ('chick',  'Chick rates',           false,  6,  9, '13:00', '20:00', 1.5,  30),
  ('meat',   'Meat rates',            false,  5,  7, '13:00', '20:00', 1.5,  30),
  ('supply', 'Supply rates',          false,  5,  7, '13:00', '20:00', 1.5,  30)
on conflict (cat) do nothing;

-- Facebook's length limit for Reels posted through the API (seconds).
-- Raise it only after your test Reel proves that longer videos are accepted.
insert into public.studio_settings (key, value) values ('platform_max_seconds', '90'::jsonb)
on conflict (key) do nothing;

-- The old quiet hours (9 pm to 6 am) would block the evening farm video.
update public.studio_settings
   set value = '{"start":"00:00","end":"05:00"}'::jsonb, updated_at = now()
 where key = 'quiet_hours' and value = '{"start":"21:00","end":"06:00"}'::jsonb;
