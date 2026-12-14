"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { queryStudio } from "@/lib/db";
import { containsNumbers, parseKeywordList, type Language } from "@/lib/custom-math";
import {
  buildDescription,
  guessCategory,
  isCategory,
  suggestKeywords,
  type LibraryKeyword,
} from "@/lib/auto-fill";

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


function promoIds(formData: FormData): string[] {
  return [...new Set(formData.getAll("promo").map(String).filter((v) => UUID.test(v)))];
}

type AutoRow = {
  language: Language;
  platforms: string[];
  keywords: string[];
  script: string | null;
  prompt: string;
  caption: string | null;
  category: string | null;
  description: string | null;
  promotion_ids: string[];
};

// Fills the category, keywords, promotions and description that are still empty.
// With overwrite, everything is rebuilt from the script.
async function autoFill(id: string, opts: { overwrite: boolean; fillPromos: boolean }) {
  const rows = await queryStudio<AutoRow>(
    `select language, platforms, keywords, script, prompt, caption, category, description,
            promotion_ids::text[] as promotion_ids
     from public.studio_custom_videos where id = $1 and status = any($2::text[])`,
    [id, EDITABLE],
  );
  const v = rows[0];
  if (!v) return;

  const [library, platforms, promos] = await Promise.all([
    queryStudio<LibraryKeyword>(
      "select keyword, language, topic, enabled from public.studio_keywords where enabled",
    ),
    queryStudio<{ platform: string; max_hashtags: number }>(
      "select platform, max_hashtags from public.studio_platforms where platform = any($1::text[])",
      [v.platforms],
    ),
    queryStudio<{
      id: string; name: string; url: string; tagline_ur: string; tagline_en: string;
      in_description: boolean;
    }>(
      `select id::text, name, url, tagline_ur, tagline_en, in_description
       from public.studio_promotions where enabled order by sort_order, name`,
    ),
  ]);

  const text = v.script?.trim() || v.prompt;
  const maxTags = Math.max(1, ...platforms.map((p) => p.max_hashtags));

  const category =
    !opts.overwrite && v.category ? v.category : guessCategory(text);
  const keywords =
    !opts.overwrite && v.keywords.length > 0
      ? v.keywords
      : suggestKeywords(text, v.language, library, maxTags);
  const chosenPromoIds =
    opts.fillPromos && (opts.overwrite || v.promotion_ids.length === 0)
      ? promos.map((p) => p.id)
      : v.promotion_ids;
  const description =
    v.script?.trim() && (opts.overwrite || !v.description)
      ? buildDescription({
          caption: v.caption,
          script: v.script,
          language: v.language,
          promos: promos.filter((p) => chosenPromoIds.includes(p.id) && p.in_description),
        })
      : v.description;

  await queryStudio(
    `update public.studio_custom_videos
        set category = $2, keywords = $3, promotion_ids = $4::uuid[], description = $5,
            updated_at = now()
      where id = $1 and status = any($6::text[])`,
    [id, category, keywords, chosenPromoIds, description, EDITABLE],
  );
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
  const categoryRaw = String(formData.get("category") ?? "");
  const category = isCategory(categoryRaw) ? categoryRaw : null;
  const promos = promoIds(formData);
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
        status, requested_by, category, promotion_ids)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::uuid[])
     returning id::text`,
    [
      title, prompt, mode, language, platforms, uniqueKeywords, seconds,
      exact ? prompt : null, caption || null,
      exact ? "needs_review" : "requested", requestedBy, category, promos,
    ],
  );
  await autoFill(rows[0].id, { overwrite: false, fillPromos: false });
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
  const categoryRaw = String(formData.get("category") ?? "");
  const category = isCategory(categoryRaw) ? categoryRaw : null;
  const description = text(formData, "description", 4000);
  const promos = promoIds(formData);

  // Any edit takes a video back to "needs review": an approval never covers changed words.
  const rows = await queryStudio<{ id: string }>(
    `update public.studio_custom_videos
        set script = nullif($2, ''), caption = $3, keywords = $4,
            category = $6, description = nullif($7, ''), promotion_ids = $8::uuid[],
            status = case when nullif($2, '') is not null then 'needs_review' else status end,
            approved_at = null, updated_at = now()
      where id = $1 and status = any($5::text[])
      returning id::text`,
    [id, script, caption || null, keywords, EDITABLE, category, description, promos],
  );
  if (rows.length === 0) redirect(`/custom/${id}?error=locked`);
  await autoFill(id, { overwrite: false, fillPromos: false });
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

// ---------- automatic category, keywords, promotions and description ----------
export async function autoFillCustomVideo(formData: FormData) {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) redirect("/custom");
  const overwrite = formData.get("overwrite") === "on";

  await autoFill(id, { overwrite, fillPromos: true });
  // Changed words need a fresh approval.
  await queryStudio(
    `update public.studio_custom_videos
        set status = case when status = 'approved' then 'needs_review' else status end,
            approved_at = null, updated_at = now()
      where id = $1`,
    [id],
  );
  await logEvent("Auto-fill used on a custom video");
  revalidatePath("/custom");
  redirect(`/custom/${id}?filled=1`);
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
    !["facebook", "instagram", "youtube", "youtube_shorts", "tiktok", "x"].includes(platform) ||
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
