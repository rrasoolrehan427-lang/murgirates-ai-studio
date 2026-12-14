import "server-only";
import { requireAuth } from "./auth";
import { queryStudio } from "./db";
import type { Language } from "./custom-math";

export type CustomVideo = {
  id: string;
  title: string;
  prompt: string;
  mode: "exact" | "draft";
  language: Language;
  platforms: string[];
  keywords: string[];
  target_seconds: number | null;
  script: string | null;
  caption: string | null;
  category: string | null;
  description: string | null;
  promotion_ids: string[];
  status: string;
  review_note: string | null;
  requested_by: string;
  created_at: string;
  updated_at: string;
  approved_at: string | null;
};

export type Keyword = {
  id: string;
  keyword: string;
  language: Language;
  topic: string;
  enabled: boolean;
};

export type Platform = {
  platform: string;
  label: string;
  enabled: boolean;
  max_hashtags: number;
  posting_ready: boolean;
  max_seconds: number | null; // empty = no limit (long YouTube videos)
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CUSTOM_COLUMNS = `id::text, title, prompt, mode, language, platforms, keywords,
  target_seconds, script, caption, category, description, promotion_ids::text[] as promotion_ids,
  status, review_note, requested_by,
  created_at::text, updated_at::text, approved_at::text`;

// 42P01 = the table does not exist yet (the SQL has not been run).
function isMissingTable(error: unknown): boolean {
  return (error as { code?: string }).code === "42P01";
}

export async function getPlatforms(): Promise<{ ready: boolean; platforms: Platform[] }> {
  await requireAuth();
  try {
    const platforms = await queryStudio<Platform>(
      `select platform, label, enabled, max_hashtags, posting_ready, max_seconds
       from public.studio_platforms order by platform = 'facebook' desc, platform`,
    );
    return { ready: true, platforms };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, platforms: [] };
    throw error;
  }
}

export async function getKeywords(): Promise<{ ready: boolean; keywords: Keyword[] }> {
  await requireAuth();
  try {
    const keywords = await queryStudio<Keyword>(
      `select id::text, keyword, language, topic, enabled
       from public.studio_keywords order by language, enabled desc, topic, keyword`,
    );
    return { ready: true, keywords };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, keywords: [] };
    throw error;
  }
}

export async function getCustomVideos(): Promise<{ ready: boolean; videos: CustomVideo[] }> {
  await requireAuth();
  try {
    const videos = await queryStudio<CustomVideo>(
      `select ${CUSTOM_COLUMNS} from public.studio_custom_videos
       order by (status = 'needs_review') desc, created_at desc limit 100`,
    );
    return { ready: true, videos };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, videos: [] };
    throw error;
  }
}

export async function getCustomVideo(id: string): Promise<CustomVideo | null> {
  await requireAuth();
  if (!UUID.test(id)) return null;
  const rows = await queryStudio<CustomVideo>(
    `select ${CUSTOM_COLUMNS} from public.studio_custom_videos where id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

// Facebook's limit for API Reels, set on the Video Rules page (default 90 seconds).
export async function getPlatformMaxSeconds(): Promise<number> {
  await requireAuth();
  const rows = await queryStudio<{ value: unknown }>(
    "select value from public.studio_settings where key = 'platform_max_seconds'",
  );
  const n = Number(rows[0]?.value ?? 90);
  return Number.isFinite(n) && n > 0 ? n : 90;
}

export type Promotion = {
  id: string;
  name: string;
  kind: "website" | "app" | "page";
  url: string;
  tagline_ur: string;
  tagline_en: string;
  enabled: boolean;
  in_video: boolean;
  in_description: boolean;
  sort_order: number;
};

export async function getPromotions(): Promise<{ ready: boolean; promotions: Promotion[] }> {
  await requireAuth();
  try {
    const promotions = await queryStudio<Promotion>(
      `select id::text, name, kind, url, tagline_ur, tagline_en, enabled, in_video,
              in_description, sort_order
       from public.studio_promotions order by enabled desc, sort_order, name`,
    );
    return { ready: true, promotions };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, promotions: [] };
    throw error;
  }
}

export async function getPromoCardSeconds(): Promise<number> {
  await requireAuth();
  const rows = await queryStudio<{ value: unknown }>(
    "select value from public.studio_settings where key = 'promo_card_seconds'",
  );
  const n = Number(rows[0]?.value ?? 4);
  return Number.isFinite(n) && n >= 0 ? n : 4;
}
