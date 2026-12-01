// Pure helpers (no database): automatic category, keywords and description.
import type { Language } from "./custom-math";

export const CATEGORIES = [
  { key: "rates", label: "Rates update" },
  { key: "farming_tips", label: "Farming tips" },
  { key: "market_news", label: "Market news" },
  { key: "announcement", label: "Announcement or greeting" },
  { key: "education", label: "Education" },
  { key: "promotion", label: "Promotion" },
  { key: "other", label: "Other" },
] as const;

export type CategoryKey = (typeof CATEGORIES)[number]["key"];

export function categoryLabel(key: string | null): string {
  return CATEGORIES.find((c) => c.key === key)?.label ?? "Not chosen";
}

export function isCategory(value: string): value is CategoryKey {
  return CATEGORIES.some((c) => c.key === value);
}

const HINTS: [CategoryKey, RegExp][] = [
  ["promotion", /follow|download|install|website|app\b|subscribe|فالو|ڈاؤن لوڈ|ایپ|ویب سائٹ/i],
  ["announcement", /eid|mubarak|announce|holiday|عید|مبارک|اعلان|چھٹی/i],
  ["farming_tips", /tip|shed|vaccin|feed|disease|heat|cool|ٹپ|شیڈ|ویکسین|خوراک|بیماری|گرمی/i],
  ["market_news", /market|demand|supply|news|منڈی|طلب|رسد|خبر/i],
  ["rates", /rate|price|ریٹ|قیمت|بھاؤ/i],
  ["education", /learn|how to|guide|سیکھ|طریقہ|رہنمائی/i],
];

export function guessCategory(text: string): CategoryKey {
  for (const [key, pattern] of HINTS) if (pattern.test(text)) return key;
  return "other";
}

export type LibraryKeyword = { keyword: string; language: Language; topic: string; enabled: boolean };

// Picks keywords from the library: brand first, then words used in the script, then general ones.
export function suggestKeywords(
  text: string,
  language: Language,
  library: LibraryKeyword[],
  max: number,
): string[] {
  const lower = text.toLowerCase().replace(/\s+/g, "");
  const pool = library.filter((k) => k.enabled && k.language === language);
  const scored = pool
    .map((k) => {
      const inText = lower.includes(k.keyword.toLowerCase().replace(/\s+/g, ""));
      let score = 0;
      if (k.topic === "brand") score = 100;
      else if (inText) score = 50;
      else if (k.topic === "general") score = 10;
      return { keyword: k.keyword, score };
    })
    .filter((k) => k.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(0, max)).map((k) => k.keyword);
}

export type PromoLine = {
  name: string;
  url: string;
  tagline_ur: string;
  tagline_en: string;
};

function firstSentence(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  const match = clean.match(/^.*?[.!?۔]/);
  return (match ? match[0] : clean).slice(0, 200);
}

// The text under the video: a short summary, then a line for each promotion with its link.
export function buildDescription(input: {
  caption: string | null;
  script: string;
  language: Language;
  promos: PromoLine[];
}): string {
  const summary = (input.caption?.trim() || firstSentence(input.script)).trim();
  const lines = input.promos.map((p) => {
    const tagline =
      input.language === "ur" ? p.tagline_ur || p.tagline_en : p.tagline_en || p.tagline_ur;
    return `${tagline ? `${tagline}: ` : ""}${p.name} ${p.url}`;
  });
  return [summary, lines.join("\n")].filter(Boolean).join("\n\n");
}
