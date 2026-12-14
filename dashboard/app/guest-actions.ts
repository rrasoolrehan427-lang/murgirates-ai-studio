"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { queryStudio } from "@/lib/db";
import { GUEST_CATEGORIES } from "@/lib/guests-math";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORY_KEYS = GUEST_CATEGORIES.map((c) => c.key as string);

function clean(formData: FormData, name: string, max: number): string {
  return String(formData.get(name) ?? "").trim().slice(0, max);
}

async function logEvent(message: string) {
  await queryStudio("insert into public.studio_logs (level, message) values ('info', $1)", [message]);
}

type GuestInput = {
  name: string; nameUr: string; roleEn: string; roleUr: string; fameEn: string; fameUr: string;
  photo: string; categories: string[]; side: string; order: number;
  consent: boolean; consentNote: string; enabled: boolean;
};

function readGuest(formData: FormData): { value: GuestInput } | { error: string } {
  const name = clean(formData, "name", 60);
  const photo = clean(formData, "photo_url", 400);
  const fameEn = clean(formData, "fame_en", 200);
  const fameUr = clean(formData, "fame_ur", 200);
  const side = String(formData.get("side") ?? "right");
  const order = Number(formData.get("sort_order") ?? 10);
  const consent = formData.get("consent_given") === "on";
  const enabled = formData.get("enabled") === "on";
  const categories = formData.getAll("categories").map(String).filter((c) => CATEGORY_KEYS.includes(c));

  if (name.length < 2) return { error: "name" };
  if (!/^https:\/\/[^\s]+$/.test(photo)) return { error: "photo" };
  if (!fameEn && !fameUr) return { error: "fame" };
  if (!["left", "right"].includes(side)) return { error: "side" };
  if (!Number.isInteger(order) || order < 0 || order > 999) return { error: "order" };
  if (enabled && !consent) return { error: "consent" };
  return {
    value: {
      name, nameUr: clean(formData, "name_ur", 60),
      roleEn: clean(formData, "role_en", 90), roleUr: clean(formData, "role_ur", 90),
      fameEn, fameUr, photo, categories: [...new Set(categories)], side, order,
      consent, consentNote: clean(formData, "consent_note", 300), enabled,
    },
  };
}

export async function addGuest(formData: FormData) {
  await requireAuth();
  const read = readGuest(formData);
  if ("error" in read) redirect(`/guests?error=${read.error}`);
  const g = read.value;
  await queryStudio(
    `insert into public.studio_guests
       (name, name_ur, role_en, role_ur, fame_en, fame_ur, photo_url, categories, side,
        enabled, consent_given, consent_note, consent_at, sort_order)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, case when $11 then now() else null end, $13)`,
    [g.name, g.nameUr, g.roleEn, g.roleUr, g.fameEn, g.fameUr, g.photo, g.categories, g.side,
     g.enabled, g.consent, g.consentNote, g.order],
  );
  await logEvent(`Guest added: ${g.name}`);
  revalidatePath("/guests");
  redirect("/guests?saved=added");
}

export async function saveGuest(formData: FormData) {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const read = readGuest(formData);
  if (!UUID.test(id)) redirect("/guests?error=bad");
  if ("error" in read) redirect(`/guests?error=${read.error}`);
  const g = read.value;
  await queryStudio(
    `update public.studio_guests
        set name=$2, name_ur=$3, role_en=$4, role_ur=$5, fame_en=$6, fame_ur=$7, photo_url=$8,
            categories=$9, side=$10, enabled=$11, consent_given=$12, consent_note=$13,
            consent_at = case when $12 then coalesce(consent_at, now()) else null end,
            updated_at = now()
      where id = $1`,
    [id, g.name, g.nameUr, g.roleEn, g.roleUr, g.fameEn, g.fameUr, g.photo, g.categories, g.side,
     g.enabled, g.consent, g.consentNote],
  );
  await logEvent(`Guest saved: ${g.name}`);
  revalidatePath("/guests");
  redirect(`/guests?saved=${id}`);
}

export async function saveGuestSettings(formData: FormData) {
  await requireAuth();
  const seconds = Number(formData.get("guest_intro_seconds"));
  if (!Number.isInteger(seconds) || seconds < 2 || seconds > 20) redirect("/guests?error=seconds");
  await queryStudio(
    `insert into public.studio_settings (key, value) values ('guest_intro_seconds', $1::jsonb)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify(seconds)],
  );
  await logEvent(`Guest introduction length set to ${seconds} seconds`);
  revalidatePath("/guests");
  redirect("/guests?saved=settings");
}
