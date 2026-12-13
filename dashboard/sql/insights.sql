-- MurgiRates AI Studio: Insights (views, watch time, keywords, earnings, audience)
-- and Approvals (changes the system asks you to approve).
-- Run once in the Supabase SQL Editor. Safe to run again.

create table if not exists public.studio_video_stats (
  id                 uuid primary key default gen_random_uuid(),
  title              text not null check (char_length(title) between 1 and 150),
  category           text not null default 'rates'
                       check (category in ('rates','farming_tips','market_news','announcement','education','promotion','other')),
  rate_category      text check (char_length(rate_category) <= 30),
  fb_video_id        text unique check (char_length(fb_video_id) <= 80),
  custom_video_id    uuid,
  posted_at          timestamptz not null default now(),
  length_seconds     integer check (length_seconds between 1 and 600),
  keywords           text[] not null default '{}',
  views              integer not null default 0 check (views >= 0),
  watch_seconds      bigint  not null default 0 check (watch_seconds >= 0),
  likes              integer not null default 0 check (likes >= 0),
  comments           integer not null default 0 check (comments >= 0),
  shares             integer not null default 0 check (shares >= 0),
  earnings_usd       numeric(10,2) not null default 0 check (earnings_usd >= 0),
  source             text not null default 'manual' check (source in ('manual','facebook')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.studio_audience_stats (
  id          uuid primary key default gen_random_uuid(),
  dimension   text not null check (dimension in ('country','city','device','age_gender')),
  label       text not null check (char_length(label) between 1 and 60),
  views       integer not null default 0 check (views >= 0),
  updated_at  timestamptz not null default now(),
  unique (dimension, label)
);

create table if not exists public.studio_proposals (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(title) between 3 and 150),
  area           text not null default 'features'
                   check (area in ('voice','environment','character','features','schedule','growth','other')),
  summary        text not null check (char_length(summary) between 3 and 1500),
  reason         text not null default '' check (char_length(reason) <= 1500),
  proposed_by    text not null default 'system' check (proposed_by in ('system','admin')),
  status         text not null default 'pending' check (status in ('pending','approved','rejected','done')),
  decision_note  text not null default '' check (char_length(decision_note) <= 600),
  decided_at     timestamptz,
  created_at     timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['studio_video_stats','studio_audience_stats','studio_proposals'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for select to studio_writer using (true)', t || '_select', t);
    execute format('create policy %I on public.%I for insert to studio_writer with check (true)', t || '_insert', t);
    execute format('create policy %I on public.%I for update to studio_writer using (true) with check (true)', t || '_update', t);
    execute format('grant select, insert, update on public.%I to studio_writer', t);
  end loop;
end $$;
