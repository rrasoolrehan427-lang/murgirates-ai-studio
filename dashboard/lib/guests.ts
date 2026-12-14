import "server-only";
import { requireAuth } from "./auth";
import { queryStudio } from "./db";
import type { Guest } from "./guests-math";
import { coversCategory, isUsable } from "./guests-math";

function isMissingTable(error: unknown): boolean {
  return (error as { code?: string }).code === "42P01";
}

const COLUMNS = `id::text, name, name_ur, role_en, role_ur, fame_en, fame_ur, photo_url,
  categories, side, enabled, consent_given, consent_note, consent_at::text,
  appearances, last_used_at::text, sort_order`;

export async function getGuests(): Promise<{ ready: boolean; guests: Guest[] }> {
  await requireAuth();
  try {
    const guests = await queryStudio<Guest>(
      `select ${COLUMNS} from public.studio_guests order by enabled desc, sort_order, name`,
    );
    return { ready: true, guests };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, guests: [] };
    throw error;
  }
}

export async function getGuestIntroSeconds(): Promise<number> {
  await requireAuth();
  const rows = await queryStudio<{ value: unknown }>(
    "select value from public.studio_settings where key = 'guest_intro_seconds'",
  );
  const n = Number(rows[0]?.value ?? 6);
  return Number.isFinite(n) && n >= 0 ? n : 6;
}

// How many seconds a guest adds to each category's video, for the length preview
// on the Video Rules page. 0 when no guest is ready for that category.
export async function getGuestSecondsByCategory(): Promise<Record<string, number>> {
  try {
    const [{ guests }, seconds] = await Promise.all([getGuests(), getGuestIntroSeconds()]);
    const out: Record<string, number> = {};
    for (const g of guests.filter(isUsable)) {
      for (const c of g.categories.length ? g.categories : ["farm", "mandi", "live", "egg", "chick", "meat", "supply"]) {
        if (coversCategory(g, c)) out[c] = seconds;
      }
    }
    return out;
  } catch {
    return {};
  }
}
