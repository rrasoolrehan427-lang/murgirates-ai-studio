"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { queryStudio } from "@/lib/db";
import { containsNumbers, parseKeywordList } from "@/lib/custom-math";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EDITABLE = ["requested", "needs_review", "changes_requested", "approved"];

async function logEvent(message: string) {
  await queryStudio("insert into public.studio_logs (level, message) values ('info', $1)", [
    message,
  ]);
}

function text(formData: FormData, name: string, max: number): string {
  return String(formData.get(name) ?? "").trim().slice(0, max);
}

// ---------- new request ----------
export async function createCustomVideo(formData: FormData) {
  await requireAuth();

  const title = text(formData, "title", 120);
  const prompt = text(formData, "prompt", 4000);
  const requestedBy = text(formData, "requested_by", 60) || "admin";
  const mode = String(formData.get("mode") ?? "");
  const language = String(formData.get("language") ?? "");
  const caption = text(formData, "caption", 2000);
  const secondsRaw = String(formData.get("target_seconds") ?? "").trim();
  const seconds = secondsRaw === "" ? null : Number(secondsRaw);

  const keywords = [
    ...formData.getAll("kw").map(String),
    ...parseKeywordList(String(formData.get("extra_keywords") ?? "")),
  ];
  const uniqueKeywords = parseKeywordList(keywords.join(",")).slice(0, 30);

  const enabled = await queryStudio<{ platform: string }>(
    "select platform from public.studio_platforms where enabled",
  );
  const allowed = new Set(enabled.map((p) => p.platform));
  const platforms = formData.getAll("platforms").map(String).filter((p) => allowed.has(p));

  const valid =
    title.length >= 1 &&
    prompt.length >= 1 &&
    (mode === "exact" || mode === "draft") &&
    (language === "ur" || language === "en") &&
    platforms.length >= 1 &&
    (seconds === null || (Number.isInteger(seconds) && seconds >= 5 && seconds <= 600));
  if (!valid) redirect("/custom?error=1");

  // "Say exactly this": the prompt is the script, so it goes straight to review.
  const exact = mode === "exact";
  const rows = await queryStudio<{ id: string }>(
    `insert into public.studio_custom_videos
       (title, prompt, mode, language, platforms, keywords, target_seconds, script, caption,
        status, requested_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     returning id::text`,
    [
      title, prompt, mode, language, platforms, uniqueKeywords, seconds,
      exact ? prompt : null, caption || null,
      exact ? "needs_review" : "requested", requestedBy,
    ],
  );
  await logEvent(`Custom video requested: "${title}" (${language}, ${mode})`);
  revalidatePath("/custom");
  redirect(`/custom/${rows[0].id}?created=1`);
}

// ---------- edit the draft ----------
export async function saveCustomDraft(formData: FormData) {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) redirect("/custom");

  const script = text(formData, "script", 6000);
  const caption = text(formData, "caption", 2000);
  const keywords = parseKeywordList(String(formData.get("keywords") ?? "")).slice(0, 30);

  // Any edit takes a video back to "needs review": an approval never covers changed words.
  const rows = await queryStudio<{ id: string }>(
    `update public.studio_custom_videos
        set script = nullif($2, ''), caption = $3, keywords = $4,
            status = case when nullif($2, '') is not null then 'needs_review' else status end,
            approved_at = null, updated_at = now()
      where id = $1 and status = any($5::text[])
      returning id::text`,
    [id, script, caption || null, keywords, EDITABLE],
  );
  if (rows.length === 0) redirect(`/custom/${id}?error=locked`);
  await logEvent("Custom video draft edited from the dashboard");
  revalidatePath("/custom");
  redirect(`/custom/${id}?saved=1`);
}

// ---------- review: approve, ask for changes, reject ----------
export async function reviewCustomVideo(formData: FormData) {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) redirect("/custom");
  const decision = String(formData.get("decision") ?? "");
  const note = text(formData, "review_note", 1000);

  if (decision === "approve") {
    const current = await queryStudio<{ script: string | null }>(
      "select script from public.studio_custom_videos where id = $1 and status = 'needs_review'",
      [id],
    );
    const script = current[0]?.script?.trim() ?? "";
    if (!script) redirect(`/custom/${id}?error=noscript`);
    if (containsNumbers(script) && formData.get("confirm_numbers") !== "on") {
      redirect(`/custom/${id}?error=numbers`);
    }
    const rows = await queryStudio<{ id: string }>(
      `update public.studio_custom_videos
          set status = 'approved', approved_at = now(), review_note = null, updated_at = now()
        where id = $1 and status = 'needs_review' returning id::text`,
      [id],
    );
    if (rows.length === 0) redirect(`/custom/${id}?error=locked`);
    await logEvent("Custom video approved from the dashboard");
  } else if (decision === "changes") {
    if (!note) redirect(`/custom/${id}?error=note`);
    const rows = await queryStudio<{ id: string }>(
      `update public.studio_custom_videos
          set status = 'changes_requested', review_note = $2, approved_at = null, updated_at = now()
        where id = $1 and status = any($3::text[]) returning id::text`,
      [id, note, EDITABLE],
    );
    if (rows.length === 0) redirect(`/custom/${id}?error=locked`);
    await logEvent("Changes requested on a custom video");
  } else if (decision === "reject") {
    const rows = await queryStudio<{ id: string }>(
      `update public.studio_custom_videos
          set status = 'rejected', review_note = nullif($2, ''), approved_at = null, updated_at = now()
        where id = $1 and status = any($3::text[]) returning id::text`,
      [id, note, EDITABLE],
    );
    if (rows.length === 0) redirect(`/custom/${id}?error=locked`);
    await logEvent("Custom video rejected from the dashboard");
  } else {
    redirect(`/custom/${id}`);
  }
  revalidatePath("/custom");
  redirect(`/custom/${id}?reviewed=${decision}`);
}

// ---------- keyword library ----------
export async function addKeywords(formData: FormData) {
  await requireAuth();
  const language = String(formData.get("language") ?? "");
  const topic = text(formData, "topic", 40) || "general";
  const list = parseKeywordList(String(formData.get("keywords") ?? "")).slice(0, 50);
  if ((language !== "ur" && language !== "en") || list.length === 0) {
    redirect("/keywords?error=add");
  }
  for (const keyword of list) {
    // Adding a keyword that was switched off turns it back on.
    await queryStudio(
      `insert into public.studio_keywords (keyword, language, topic) values ($1, $2, $3)
       on conflict (keyword, language) do update set enabled = true, topic = excluded.topic`,
      [keyword, language, topic],
    );
  }
  await logEvent(`${list.length} keyword(s) added from the dashboard`);
  revalidatePath("/keywords");
  redirect(`/keywords?added=${list.length}`);
}

export async function toggleKeyword(formData: FormData) {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  await queryStudio(
    "update public.studio_keywords set enabled = not enabled where id = $1",
    [id],
  );
  revalidatePath("/keywords");
}

// ---------- platforms ----------
export async function savePlatform(formData: FormData) {
  await requireAuth();
  const platform = String(formData.get("platform") ?? "");
  const max = Number(formData.get("max_hashtags"));
  if (
    !["facebook", "instagram", "youtube"].includes(platform) ||
    !Number.isInteger(max) ||
    max < 0 ||
    max > 30
  ) {
    redirect("/keywords?error=platform");
  }
  await queryStudio(
    `update public.studio_platforms
        set enabled = $2, max_hashtags = $3, updated_at = now() where platform = $1`,
    [platform, formData.get("enabled") === "on", max],
  );
  await logEvent(`Platform settings saved for ${platform}`);
  revalidatePath("/keywords");
  revalidatePath("/custom");
  redirect(`/keywords?saved=${platform}`);
}
