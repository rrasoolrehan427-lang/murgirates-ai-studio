"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { queryStudio } from "@/lib/db";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const CAT = /^[a-z0-9_-]{1,30}$/;

function whole(value: FormDataEntryValue | null, min: number, max: number): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

function decimal(value: FormDataEntryValue | null, min: number, max: number): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 10) / 10;
}

export async function saveCategoryRule(formData: FormData) {
  await requireAuth();

  const cat = String(formData.get("cat") ?? "");
  if (!CAT.test(cat)) redirect("/rules?error=category");

  const label = String(formData.get("label") ?? "").trim();
  const planned = String(formData.get("planned_time") ?? "");
  const latest = String(formData.get("latest_time") ?? "");
  const minRates = whole(formData.get("min_rates"), 1, 500);
  const expected = whole(formData.get("expected_avg"), 1, 500);
  const recheck = whole(formData.get("recheck_minutes"), 5, 60);
  const intro = decimal(formData.get("intro_seconds"), 0, 30);
  const outro = decimal(formData.get("outro_seconds"), 0, 30);
  const perRate = decimal(formData.get("seconds_per_rate"), 0.5, 10);
  const maxSeconds = whole(formData.get("max_seconds"), 5, 600);
  const action = String(formData.get("over_max_action") ?? "");
  const voice = String(formData.get("voice_mode") ?? "");

  const valid =
    label.length >= 1 &&
    label.length <= 60 &&
    TIME.test(planned) &&
    TIME.test(latest) &&
    latest > planned && // HH:MM text compares correctly
    minRates !== null &&
    expected !== null &&
    recheck !== null &&
    intro !== null &&
    outro !== null &&
    perRate !== null &&
    maxSeconds !== null &&
    (action === "split" || action === "shorten") &&
    (voice === "all" || voice === "highlights");
  if (!valid) redirect(`/rules?error=${cat}#${cat}`);

  await queryStudio(
    `insert into public.studio_category_rules
       (cat, label, enabled, min_rates, expected_avg, planned_time, latest_time,
        recheck_minutes, intro_seconds, outro_seconds, seconds_per_rate, max_seconds,
        over_max_action, voice_mode)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     on conflict (cat) do update set
        label = excluded.label, enabled = excluded.enabled,
        min_rates = excluded.min_rates, expected_avg = excluded.expected_avg,
        planned_time = excluded.planned_time, latest_time = excluded.latest_time,
        recheck_minutes = excluded.recheck_minutes,
        intro_seconds = excluded.intro_seconds, outro_seconds = excluded.outro_seconds,
        seconds_per_rate = excluded.seconds_per_rate, max_seconds = excluded.max_seconds,
        over_max_action = excluded.over_max_action, voice_mode = excluded.voice_mode,
        updated_at = now()`,
    [
      cat, label, formData.get("enabled") === "on", minRates, expected, planned, latest,
      recheck, intro, outro, perRate, maxSeconds, action, voice,
    ],
  );
  await queryStudio(
    "insert into public.studio_logs (level, message) values ('info', $1)",
    [`Video rules saved for category "${cat}" from the dashboard`],
  );

  revalidatePath("/rules");
  redirect(`/rules?saved=${cat}#${cat}`);
}

export async function savePlatformLimit(formData: FormData) {
  await requireAuth();
  const seconds = whole(formData.get("platform_max_seconds"), 15, 600);
  if (seconds === null) redirect("/rules?error=platform");

  await queryStudio(
    `insert into public.studio_settings (key, value) values ('platform_max_seconds', $1::jsonb)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify(seconds)],
  );
  await queryStudio(
    "insert into public.studio_logs (level, message) values ('info', $1)",
    [`Facebook length limit set to ${seconds} seconds from the dashboard`],
  );
  revalidatePath("/rules");
  redirect("/rules?saved=platform");
}
