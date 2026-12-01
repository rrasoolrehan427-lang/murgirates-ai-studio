// Pure helpers (no database) for custom videos, keywords and hashtags.

export type Language = "ur" | "en";

export const LANGUAGE_LABEL: Record<Language, string> = {
  ur: "Urdu (اردو)",
  en: "English",
};

// Turns a keyword into a hashtag. Spaces become underscores for Urdu and are removed for English.
export function toHashtag(keyword: string, language: Language): string {
  const clean = keyword.trim().replace(/^#+/, "");
  if (!clean) return "";
  const joined = language === "ur" ? clean.replace(/\s+/g, "_") : clean.replace(/\s+/g, "");
  return `#${joined}`;
}

// The hashtags for one platform: keywords in the order given, up to that platform's limit.
export function buildHashtags(keywords: string[], language: Language, max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const k of keywords) {
    const tag = toHashtag(k, language);
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
    if (out.length >= max) break;
  }
  return out;
}

// True when the text contains digits (Latin, Arabic-Indic or Persian), which could be rates.
export function containsNumbers(text: string): boolean {
  return /[0-9٠-٩۰-۹]/.test(text);
}

// Splits a typed list of keywords (commas, new lines or the Urdu comma) into clean unique items.
export function parseKeywordList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n،;]+/)) {
    const k = part.trim().replace(/^#+/, "").slice(0, 60);
    if (!k || seen.has(k.toLowerCase())) continue;
    seen.add(k.toLowerCase());
    out.push(k);
  }
  return out;
}

export const STATUS_LABEL: Record<string, string> = {
  requested: "Waiting for a draft",
  needs_review: "Needs your review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
  rendering: "Being made",
  ready: "Ready to post",
  posted: "Posted",
  failed: "Failed",
};
