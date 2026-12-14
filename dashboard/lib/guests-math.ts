// Pure helpers for guest people. No database access here.

export type Guest = {
  id: string;
  name: string;
  name_ur: string;
  role_en: string;
  role_ur: string;
  fame_en: string;
  fame_ur: string;
  photo_url: string;
  categories: string[];
  side: "left" | "right";
  enabled: boolean;
  consent_given: boolean;
  consent_note: string;
  consent_at: string | null;
  appearances: number;
  last_used_at: string | null;
  sort_order: number;
};

export const GUEST_CATEGORIES = [
  { key: "farm", label: "Farm rates" },
  { key: "mandi", label: "Auction (mandi) rates" },
  { key: "live", label: "Live bird rates" },
  { key: "egg", label: "Egg rates" },
  { key: "chick", label: "Chick rates" },
  { key: "meat", label: "Meat rates" },
  { key: "supply", label: "Supply rates" },
] as const;

export const SIDE_LABEL: Record<string, string> = { left: "Left of the chicken", right: "Right of the chicken" };

// Empty list means the guest can appear in every kind of rate video.
export function coversCategory(guest: Guest, category: string): boolean {
  return guest.categories.length === 0 || guest.categories.includes(category);
}

export function isUsable(guest: Guest): boolean {
  return guest.enabled && guest.consent_given && guest.photo_url.startsWith("https://");
}

// The spoken introduction. Nothing is invented: only what you typed in.
export function buildIntro(guest: Guest, language: "ur" | "en"): string {
  if (language === "ur") {
    const name = guest.name_ur || guest.name;
    const parts = [`آج ہمارے مہمان ہیں ${name}`];
    if (guest.role_ur || guest.role_en) parts.push(guest.role_ur || guest.role_en);
    if (guest.fame_ur || guest.fame_en) parts.push(`${guest.fame_ur || guest.fame_en} کی وجہ سے مشہور ہیں`);
    return parts.join("۔ ") + "۔";
  }
  const parts = [`Today our guest is ${guest.name}`];
  if (guest.role_en || guest.role_ur) parts.push(guest.role_en || guest.role_ur);
  if (guest.fame_en || guest.fame_ur) parts.push(`Known for ${guest.fame_en || guest.fame_ur}`);
  return parts.join(". ") + ".";
}

// Whose turn it is: the one who has waited longest, so the same face is not in every video.
export function pickGuest(guests: Guest[], category: string): Guest | null {
  const ready = guests.filter((g) => isUsable(g) && coversCategory(g, category));
  if (ready.length === 0) return null;
  const time = (g: Guest) => (g.last_used_at ? new Date(g.last_used_at).getTime() : 0);
  return [...ready].sort(
    (a, b) => time(a) - time(b) || a.sort_order - b.sort_order || a.name.localeCompare(b.name),
  )[0];
}

// Roughly how long the introduction will take when it is spoken, so the
// typed-in seconds can be checked against the words.
export function spokenSeconds(text: string, wordsPerMinute = 130): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return words === 0 ? 0 : (words / wordsPerMinute) * 60;
}
