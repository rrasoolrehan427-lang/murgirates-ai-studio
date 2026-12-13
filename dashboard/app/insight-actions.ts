"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { queryStudio } from "@/lib/db";
import { getInsights } from "@/lib/insights";
import { AREA_LABEL, buildSuggestions } from "@/lib/insights-math";
import { parseKeywordList } from "@/lib/custom-math";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES = ["rates", "farming_tips", "market_news", "announcement", "education", "promotion", "other"];
const DIMENSIONS = ["country", "city", "device", "age_gender"];

function clean(formData: FormData, name: string, max: number): string {
  return String(formData.get(name) ?? "").trim().slice(0, max);
}

function whole(formData: FormData, name: string, max: number): number | null {
  const raw = String(formData.get(name) ?? "").trim();
  if (raw === "") return 0;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

async function logEvent(message: string) {
  await queryStudio("insert into public.studio_logs (level, message) values ('info', $1)", [message]);
}

export async function addVideoStats(formData: FormData) {
  await requireAuth();
  const title = clean(formData, "title", 150);
  const category = String(formData.get("category") ?? "");
  const views = whole(formData, "views", 1_000_000_000);
  const watchMinutes = Number(String(formData.get("watch_minutes") ?? "0").trim() || "0");
  const length = whole(formData, "length_seconds", 600);
  const likes = whole(formData, "likes", 100_000_000);
  const comments = whole(formData, "comments", 100_000_000);
  const shares = whole(formData, "shares", 100_000_000);
  const earnings = Number(String(formData.get("earnings_usd") ?? "0").trim() || "0");
  const postedRaw = clean(formData, "posted_on", 10);
  const ok =
    title.length >= 1 && CATEGORIES.includes(category) && views !== null && likes !== null &&
    comments !== null && shares !== null && length !== null &&
    Number.isFinite(watchMinutes) && watchMinutes >= 0 && watchMinutes <= 1e8 &&
    Number.isFinite(earnings) && earnings >= 0 && earnings <= 1e7 &&
    (postedRaw === "" || /^\d{4}-\d{2}-\d{2}$/.test(postedRaw));
  if (!ok) redirect("/insights?error=video");
  const keywords = parseKeywordList(clean(formData, "keywords", 400)).slice(0, 15);
  await queryStudio(
    `insert into public.studio_video_stats
       (title, category, posted_at, length_seconds, keywords, views, watch_seconds, likes, comments, shares, earnings_usd, source)
     values ($1,$2, coalesce(($3::date + time '12:00') at time zone 'Asia/Karachi', now()), $4, $5, $6, $7, $8, $9, $10, $11, 'manual')`,
    [title, category, postedRaw || null, length || null, keywords, views, Math.round(watchMinutes * 60), likes, comments, shares, earnings.toFixed(2)],
  );
  await logEvent(`Video numbers added: ${title}`);
  revalidatePath("/insights");
  redirect("/insights?saved=video");
}

export async function saveAudience(formData: FormData) {
  await requireAuth();
  const dimension = String(formData.get("dimension") ?? "");
  const label = clean(formData, "label", 60);
  const views = whole(formData, "views", 1_000_000_000);
  if (!DIMENSIONS.includes(dimension) || label.length < 1 || views === null) redirect("/insights?error=audience");
  await queryStudio(
    `insert into public.studio_audience_stats (dimension, label, views) values ($1,$2,$3)
     on conflict (dimension, label) do update set views = excluded.views, updated_at = now()`,
    [dimension, label, views],
  );
  revalidatePath("/insights");
  redirect("/insights?saved=audience");
}

async function insertProposal(p: { title: string; area: string; summary: string; reason: string }, by: "system" | "admin") {
  // Never ask twice about the same thing while it is still open or already approved.
  const dup = await queryStudio(
    "select 1 from public.studio_proposals where lower(title) = lower($1) and status in ('pending','approved')",
    [p.title],
  );
  if (dup.length) return false;
  await queryStudio(
    "insert into public.studio_proposals (title, area, summary, reason, proposed_by) values ($1,$2,$3,$4,$5)",
    [p.title, p.area, p.summary, p.reason, by],
  );
  return true;
}

export async function sendSuggestionsToApprovals() {
  await requireAuth();
  const { ready, videos, audience } = await getInsights();
  if (!ready) redirect("/insights");
  let added = 0;
  for (const s of buildSuggestions(videos, audience)) if (await insertProposal(s, "system")) added += 1;
  if (added) await logEvent(`${added} improvement request(s) sent to Approvals`);
  revalidatePath("/proposals");
  redirect(`/proposals?saved=suggested-${added}`);
}

export async function createProposal(formData: FormData) {
  await requireAuth();
  const title = clean(formData, "title", 150);
  const summary = clean(formData, "summary", 1500);
  const reason = clean(formData, "reason", 1500);
  const area = String(formData.get("area") ?? "");
  if (title.length < 3 || summary.length < 3 || !(area in AREA_LABEL)) redirect("/proposals?error=add");
  const added = await insertProposal({ title, area, summary, reason }, "admin");
  revalidatePath("/proposals");
  redirect(added ? "/proposals?saved=added" : "/proposals?error=duplicate");
}

export async function decideProposal(formData: FormData) {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const note = clean(formData, "note", 600);
  const next = ({ approve: "approved", reject: "rejected", done: "done", reopen: "pending" } as Record<string, string>)[decision];
  if (!UUID.test(id) || !next) redirect("/proposals?error=bad");
  const rows = await queryStudio<{ title: string }>(
    `update public.studio_proposals
        set status = $2, decision_note = $3, decided_at = case when $2 = 'pending' then null else now() end
      where id = $1 returning title`,
    [id, next, note],
  );
  if (rows[0]) await logEvent(`Change "${rows[0].title}" marked ${next}`);
  revalidatePath("/proposals");
  redirect(`/proposals?saved=${next}`);
}
