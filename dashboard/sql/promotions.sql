-- MurgiRates AI Studio: promotions (your own apps and websites shown in videos and descriptions),
-- plus category and description for custom videos. Run once in the Supabase SQL Editor. Safe to run again.

create table if not exists public.studio_promotions (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 1 and 60),
  kind           text not null default 'website' check (kind in ('website','app','page')),
  url            text not null check (url ~ '^https://[^ ]+$' and char_length(url) <= 300),
  tagline_ur     text not null default '' check (char_length(tagline_ur) <= 120),
  tagline_en     text not null default '' check (char_length(tagline_en) <= 120),
  enabled        boolean not null default true,
  in_video       boolean not null default true,
  in_description boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table public.studio_promotions enable row level security;
drop policy if exists studio_promotions_select on public.studio_promotions;
drop policy if exists studio_promotions_insert on public.studio_promotions;
drop policy if exists studio_promotions_update on public.studio_promotions;
create policy studio_promotions_select on public.studio_promotions for select to studio_writer using (true);
create policy studio_promotions_insert on public.studio_promotions for insert to studio_writer with check (true);
create policy studio_promotions_update on public.studio_promotions for update to studio_writer using (true) with check (true);
grant select, insert, update on public.studio_promotions to studio_writer;

-- New fields on custom videos.
alter table public.studio_custom_videos
  add column if not exists category text
    check (category in ('rates','farming_tips','market_news','announcement','education','promotion','other')),
  add column if not exists description text check (char_length(description) <= 4000),
  add column if not exists promotion_ids uuid[] not null default '{}';

-- How long the advertisement end card lasts in every video (seconds).
insert into public.studio_settings (key, value) values ('promo_card_seconds', '4'::jsonb)
on conflict (key) do nothing;

-- Your own website as the first promotion. Add your apps on the Promotions page.
insert into public.studio_promotions (name, kind, url, tagline_ur, tagline_en, sort_order)
select 'MurgiRates', 'website', 'https://murgirate.pk',
       'روزانہ مصدقہ پولٹری ریٹس', 'Daily verified poultry rates', 1
where not exists (select 1 from public.studio_promotions);
