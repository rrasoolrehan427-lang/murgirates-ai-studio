// Pure helpers (no database) for "Where each video type is posted" on the Video Rules page.
// The engine reads the same data from studio_settings, key "video_types":
//   { "farm": { "facebook": true, "instagram": false, "youtube_shorts": true, "youtube": true,
//               "tags": ["#FarmRate", "#MurgiRates"] }, ... }

export const VIDEO_TYPES = [
  { type: "farm", label: "Farm rates", longVideo: true, example: "#FarmRate #MurgiRates" },
  { type: "mandi", label: "Mandi rates", longVideo: false, example: "#MandiRate #MurgiRates" },
  { type: "meat", label: "Chicken shop (1 kg)", longVideo: false, example: "#ChickenRate #MurgiRates" },
  { type: "live", label: "Live chicken (1 kg)", longVideo: false, example: "#LiveChickenRate" },
  { type: "egg", label: "Eggs (1 dozen)", longVideo: false, example: "#EggRate #AndayRate" },
  { type: "supply", label: "Supply rates", longVideo: false, example: "#PoultrySupply" },
] as const;

export const TYPE_PLATFORMS = [
  { platform: "facebook", label: "Facebook" },
  { platform: "instagram", label: "Instagram" },
  { platform: "youtube_shorts", label: "YouTube Shorts" },
  { platform: "youtube", label: "YouTube (long video)" },
  { platform: "tiktok", label: "TikTok" },
] as const;

export type TypePlatform = (typeof TYPE_PLATFORMS)[number]["platform"];

export type TypeRule = Record<TypePlatform, boolean> & { tags: string[] };

// Platforms' own hashtag rules, whatever the dashboard says (Instagram: 5 since December 2025).
export const HARD_MAX_HASHTAGS: Partial<Record<TypePlatform, number>> = { instagram: 5 };

export const MAX_TAGS_PER_TYPE = 30;
export const MAX_TAG_LENGTH = 50;

// A type that was never saved goes everywhere and has no tags of its own (how it worked before).
export function defaultRule(): TypeRule {
  return { facebook: true, instagram: true, youtube_shorts: true, youtube: true, tiktok: true, tags: [] };
}

// Turns a saved value (any shape) into a full rule for every video type.
export function readRules(saved: unknown): Record<string, TypeRule> {
  const all = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const out: Record<string, TypeRule> = {};
  for (const { type } of VIDEO_TYPES) {
    const rule = defaultRule();
    const raw = all[type];
    if (raw && typeof raw === "object") {
      const r = raw as Record<string, unknown>;
      for (const { platform } of TYPE_PLATFORMS) {
        if (typeof r[platform] === "boolean") rule[platform] = r[platform] as boolean;
      }
      if (Array.isArray(r.tags)) rule.tags = r.tags.filter((t): t is string => typeof t === "string");
    }
    out[type] = rule;
  }
  return out;
}

// Splits what was typed in a Tags box into clean hashtags.
// "#FarmRate, murgi_rates #مرغی_ریٹ" -> ["#FarmRate", "#murgi_rates", "#مرغی_ریٹ"]
// Spaces and commas separate tags; join the words of one tag with _ .
export function parseTags(raw: string): { tags: string[]; tooLong: string | null } {
  const seen = new Set<string>();
  const tags: string[] = [];
  let tooLong: string | null = null;
  for (const part of raw.split(/[\s,،;]+/u)) {
    const word = part.replace(/^#+/u, "").replace(/[^\p{L}\p{M}\p{N}_]/gu, "");
    if (!word) continue;
    if (word.length > MAX_TAG_LENGTH) {
      tooLong ??= word;
      continue;
    }
    const tag = `#${word}`;
    if (seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
  }
  return { tags, tooLong };
}

// How many hashtags a post on this platform can carry: the Platforms page's "Most hashtags",
// never above what the platform itself accepts.
export function tagLimit(platform: TypePlatform, maxHashtags: number): number {
  const hard = HARD_MAX_HASHTAGS[platform];
  return hard === undefined ? maxHashtags : Math.min(hard, maxHashtags);
}
