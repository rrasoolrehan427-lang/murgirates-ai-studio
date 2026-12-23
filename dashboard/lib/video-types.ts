import "server-only";
import { requireAuth } from "./auth";
import { queryStudio } from "./db";
import { readRules, type TypeRule } from "./video-types-math";

export type PlatformInfo = { platform: string; label: string; enabled: boolean; maxHashtags: number };

export async function getVideoTypes(): Promise<{
  rules: Record<string, TypeRule>;
  saved: boolean;
  platforms: Record<string, PlatformInfo>;
}> {
  await requireAuth();
  const setting = await queryStudio<{ value: unknown }>(
    "select value from public.studio_settings where key = 'video_types'",
  );
  let platformRows: { platform: string; label: string; enabled: boolean; max_hashtags: number }[] = [];
  try {
    platformRows = await queryStudio(
      "select platform, label, enabled, max_hashtags from public.studio_platforms",
    );
  } catch (error) {
    // 42P01 = the Platforms table has not been created yet.
    if ((error as { code?: string }).code !== "42P01") throw error;
  }
  const platforms: Record<string, PlatformInfo> = {};
  for (const p of platformRows) {
    platforms[p.platform] = {
      platform: p.platform,
      label: p.label,
      enabled: p.enabled,
      maxHashtags: p.max_hashtags,
    };
  }
  return { rules: readRules(setting[0]?.value), saved: setting.length > 0, platforms };
}
