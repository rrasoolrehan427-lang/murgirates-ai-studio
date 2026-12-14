-- Platforms update: YouTube Shorts, TikTok and X join the list, and every platform
-- gets its own time limit (empty = no limit, for long YouTube videos).

alter table public.studio_platforms drop constraint if exists studio_platforms_platform_check;
alter table public.studio_platforms add constraint studio_platforms_platform_check
  check (platform in ('facebook','instagram','youtube','youtube_shorts','tiktok','x'));

alter table public.studio_platforms add column if not exists max_seconds integer
  check (max_seconds is null or max_seconds between 10 and 43200);

update public.studio_platforms set max_seconds = 90 where platform in ('facebook','instagram') and max_seconds is null;
update public.studio_platforms set label = 'YouTube (long video)' where platform = 'youtube' and label = 'YouTube';

-- Cautious defaults; check each platform's current rules before relying on them.
insert into public.studio_platforms (platform, label, enabled, max_hashtags, posting_ready, max_seconds) values
  ('youtube_shorts', 'YouTube Shorts', false, 3, false, 180),
  ('tiktok',         'TikTok',        false, 5, false, 600),
  ('x',              'X (Twitter)',   false, 3, false, 140)
on conflict (platform) do nothing;
