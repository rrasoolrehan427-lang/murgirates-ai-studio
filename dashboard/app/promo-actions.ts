"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { queryStudio } from "@/lib/db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean(formData: FormData, name: string, max: number): string {
  return String(formData.get(name) ?? "").trim().slice(0, max);
}

function validUrl(value: string): boolean {
  if (!/^https:\/\/[^\s]+$/.test(value) || value.length > 300) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function readPromo(formData: FormData) {
  const name = clean(formData, "name", 60);
  const url = clean(formData, "url", 300);
  const kind = String(formData.get("kind") ?? "");
  const order = Number(formData.get("sort_order") ?? 0);
  const ok =
    name.length >= 1 &&
    validUrl(url) &&
    ["website", "app", "page"].includes(kind) &&
    Number.isInteger(order) &&
    order >= 0 &&
    order <= 999;
  if (!ok) return null;
  return {
    name,
    url,
    kind,
    order,
    taglineUr: clean(formData, "tagline_ur", 120),
    taglineEn: clean(formData, "tagline_en", 120),
    enabled: formData.get("enabled") === "on",
    inVideo: formData.get("in_video") === "on",
    inDescription: formData.get("in_description") === "on",
  };
}

async function logEvent(message: string) {
  await queryStudio("insert into public.studio_logs (level, message) values ('info', $1)", [message]);
}

export async function addPromotion(formData: FormData) {
  await requireAuth();
  const p = readPromo(formData);
  if (!p) redirect("/promotions?error=add");
  await queryStudio(
    `insert into public.studio_promotions
       (name, kind, url, tagline_ur, tagline_en, enabled, in_video, in_description, sort_order)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [p.name, p.kind, p.url, p.taglineUr, p.taglineEn, p.enabled, p.inVideo, p.inDescription, p.order],
  );
  await logEvent(`Promotion added: ${p.name}`);
  revalidatePath("/promotions");
  redirect("/promotions?saved=added");
}

export async function savePromotion(formData: FormData) {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const p = readPromo(formData);
  if (!UUID.test(id) || !p) redirect(`/promotions?error=${UUID.test(id) ? id : "bad"}`);
  await queryStudio(
    `update public.studio_promotions
        set name=$2, kind=$3, url=$4, tagline_ur=$5, tagline_en=$6, enabled=$7,
            in_video=$8, in_description=$9, sort_order=$10, updated_at=now()
      where id = $1`,
    [id, p.name, p.kind, p.url, p.taglineUr, p.taglineEn, p.enabled, p.inVideo, p.inDescription, p.order],
  );
  await logEvent(`Promotion saved: ${p.name}`);
  revalidatePath("/promotions");
  redirect(`/promotions?saved=${id}`);
}

export async function savePromoSettings(formData: FormData) {
  await requireAuth();
  const seconds = Number(formData.get("promo_card_seconds"));
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 15) redirect("/promotions?error=seconds");
  await queryStudio(
    `insert into public.studio_settings (key, value) values ('promo_card_seconds', $1::jsonb)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify(seconds)],
  );
  await logEvent(`Ad end card length set to ${seconds} seconds`);
  revalidatePath("/promotions");
  redirect("/promotions?saved=settings");
}
