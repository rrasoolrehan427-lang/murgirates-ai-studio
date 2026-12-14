import Link from "next/link";
import { notFound } from "next/navigation";
import { autoFillCustomVideo, reviewCustomVideo, saveCustomDraft } from "@/app/custom-actions";
import { Card, PageTitle, formatDateTime } from "@/components/ui";
import { StatusChip } from "@/components/status-chip";
import {
  getCustomVideo,
  getPlatformMaxSeconds,
  getPlatforms,
  getPromoCardSeconds,
  getPromotions,
} from "@/lib/custom";
import { CATEGORIES, categoryLabel } from "@/lib/auto-fill";
import { LANGUAGE_LABEL, buildHashtags, containsNumbers } from "@/lib/custom-math";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";

const ERRORS: Record<string, string> = {
  locked: "This video can no longer be changed because it is already being made or posted.",
  noscript: "There is no script yet. Write or paste the script first, then approve.",
  numbers: "The script contains numbers. Tick the box to confirm they are correct, then approve.",
  note: "Please write what should change in the box, then press Request changes.",
};

// Roughly 2.3 spoken words per second.
function spokenSeconds(script: string): number {
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  return Math.round(words / 2.3);
}

export default async function CustomVideoPage({ params, searchParams }: PageProps<"/custom/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const [video, { platforms }, platformMax, { promotions }, cardSeconds] = await Promise.all([
    getCustomVideo(id),
    getPlatforms(),
    getPlatformMaxSeconds(),
    getPromotions(),
    getPromoCardSeconds(),
  ]);
  if (!video) notFound();

  const editable = ["requested", "needs_review", "changes_requested", "approved"].includes(video.status);
  const script = video.script ?? "";
  const hasNumbers = containsNumbers(script);
  const selectedPromos = promotions.filter((p) => video.promotion_ids.includes(p.id));
  const cardPromos = selectedPromos.filter((p) => p.enabled && p.in_video);
  const cardTime = cardPromos.length > 0 ? cardSeconds : 0;
  const seconds = (script ? spokenSeconds(script) : 0) + cardTime;
  const error = typeof query.error === "string" ? ERRORS[query.error] : null;
  const chosen = platforms.filter((p) => video.platforms.includes(p.platform));

  return (
    <>
      <div className="mb-2 text-sm">
        <Link href="/custom" className="text-emerald-800 underline">
          ← All custom videos
        </Link>
      </div>
      <PageTitle title={video.title} />

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-zinc-600">
        <StatusChip status={video.status} />
        <span>{LANGUAGE_LABEL[video.language]}</span>
        <span>{video.mode === "exact" ? "Say exactly this" : "Draft it for me"}</span>
        <span>Requested by {video.requested_by}</span>
        <span>{formatDateTime(video.created_at)}</span>
      </div>

      {query.created ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          Created.{" "}
          {video.status === "needs_review"
            ? "Check the script below, then approve it."
            : "The script is not written yet. Write or paste it below, then review."}
        </p>
      ) : null}
      {query.filled ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          Category, keywords and description filled in. Please read them before approving.
        </p>
      ) : null}
      {query.saved ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          Saved. Because the words changed, the video needs your approval again.
        </p>
      ) : null}
      {query.reviewed ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          {query.reviewed === "approve"
            ? "Approved."
            : query.reviewed === "changes"
              ? "Changes requested."
              : "Rejected."}
        </p>
      ) : null}
      {error ? <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">{error}</p> : null}

      {video.status === "approved" ? (
        <p className="mb-4 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Approved. The studio will make and post this video only while automation is running. The video
          maker is built in a later phase, so for now the approval is just saved. Editing the script
          withdraws the approval.
        </p>
      ) : null}

      <div className="max-w-3xl space-y-6">
        <Card title="What was asked">
          <p className="whitespace-pre-wrap text-sm" dir="auto">
            {video.prompt}
          </p>
          {video.review_note ? (
            <p className="mt-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Your note: {video.review_note}
            </p>
          ) : null}
        </Card>

        {editable ? (
          <form action={autoFillCustomVideo}>
            <input type="hidden" name="id" value={video.id} />
            <Card title="Automatic suggestions">
              <p className="text-sm text-zinc-600">
                The studio can pick the category, keywords and description (with your promotion links) from
                the script. It fills only what is empty, unless you tick the box.
              </p>
              <label className="mt-3 flex items-center gap-2 text-sm">
                <input type="checkbox" name="overwrite" /> Replace what is already filled in
              </label>
              <button className="mt-3 rounded-lg border border-emerald-700 bg-white px-5 py-2 font-medium text-emerald-800 hover:bg-emerald-50">
                Auto-fill category, keywords and description
              </button>
            </Card>
          </form>
        ) : null}

        <form action={saveCustomDraft}>
          <input type="hidden" name="id" value={video.id} />
          <Card title="Script, category, description and keywords">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">
                Script (the words that will be spoken and shown)
              </span>
              <textarea
                name="script"
                rows={10}
                maxLength={6000}
                dir="auto"
                defaultValue={script}
                disabled={!editable}
                className={input}
              />
            </label>
            {script ? (
              <p className="mt-1 text-xs text-zinc-500">
                About {seconds} seconds in total (rough estimate{cardTime ? `, including a ${cardTime} second advertisement end card` : ""}).
                {(() => {
                  const tooLong = chosen.filter((p) => {
                    const limit = p.max_seconds ?? (p.platform === "facebook" ? platformMax : null);
                    return limit !== null && seconds > limit;
                  });
                  return tooLong.length > 0
                    ? ` This is longer than the limit of ${tooLong
                        .map((p) => `${p.label} (${p.max_seconds ?? platformMax} s)`)
                        .join(", ")}, so it will be split into parts there.`
                    : "";
                })()}
                {video.target_seconds ? ` You asked for about ${video.target_seconds} seconds.` : ""}
              </p>
            ) : null}
            {hasNumbers ? (
              <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
                This script contains numbers. Rates written in a custom video are not checked against your
                verified rates, so check each number yourself.
              </p>
            ) : null}

            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-medium">Short caption (first line of the description)</span>
              <input
                name="caption"
                maxLength={2000}
                dir="auto"
                defaultValue={video.caption ?? ""}
                disabled={!editable}
                className={input}
              />
            </label>
            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-medium">
                Category (now: {categoryLabel(video.category)})
              </span>
              <select name="category" defaultValue={video.category ?? ""} disabled={!editable} className={input}>
                <option value="">Not chosen</option>
                {CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-medium">
                Description (the text under the video, with links)
              </span>
              <textarea
                name="description"
                rows={6}
                maxLength={4000}
                dir="auto"
                defaultValue={video.description ?? ""}
                disabled={!editable}
                className={input}
              />
            </label>
            <fieldset className="mt-4" disabled={!editable}>
              <legend className="mb-1 text-sm font-medium">Advertisements on this video</legend>
              {promotions.filter((p) => p.enabled || video.promotion_ids.includes(p.id)).length === 0 ? (
                <p className="text-sm text-zinc-500">No promotions yet. Add them on the Promotions page.</p>
              ) : (
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  {promotions
                    .filter((p) => p.enabled || video.promotion_ids.includes(p.id))
                    .map((p) => (
                      <label key={p.id} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="promo"
                          value={p.id}
                          defaultChecked={video.promotion_ids.includes(p.id)}
                        />
                        {p.name}
                      </label>
                    ))}
                </div>
              )}
              <p className="mt-1 text-xs text-zinc-500">
                Ticked promotions appear on the end card. Their links go into the description when you
                use Auto-fill or edit the description yourself.
              </p>
            </fieldset>
            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-medium">
                Keywords (separate with commas, most important first)
              </span>
              <input
                name="keywords"
                dir="auto"
                defaultValue={video.keywords.join(", ")}
                disabled={!editable}
                className={input}
              />
            </label>
            {editable ? (
              <button className="mt-4 rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                Save changes
              </button>
            ) : null}
          </Card>
        </form>

        <Card title="How the post will look">
          {cardPromos.length > 0 ? (
            <p className="mb-3 text-sm text-zinc-600">
              End card ({cardSeconds} s): {cardPromos.map((p) => p.name).join(", ")}
            </p>
          ) : (
            <p className="mb-3 text-sm text-zinc-500">No advertisement end card on this video.</p>
          )}
          {chosen.length === 0 ? (
            <p className="text-sm text-zinc-600">No platform selected.</p>
          ) : (
            chosen.map((p) => {
              const tags = buildHashtags(video.keywords, video.language, p.max_hashtags);
              return (
                <div key={p.platform} className="mb-3 last:mb-0">
                  <div className="text-sm font-medium">
                    {p.label}{" "}
                    <span className="font-normal text-zinc-500">
                      (up to {p.max_hashtags} hashtags{p.posting_ready ? "" : "; posting not built yet"})
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap rounded bg-zinc-50 px-3 py-2 text-sm" dir="auto">
                    {[video.description || video.caption, tags.join(" ")].filter(Boolean).join("\n\n") || "(empty)"}
                  </p>
                </div>
              );
            })
          )}
        </Card>

        {editable ? (
          <form action={reviewCustomVideo}>
            <input type="hidden" name="id" value={video.id} />
            <Card title="Your decision">
              {hasNumbers && video.status === "needs_review" ? (
                <label className="mb-3 flex items-start gap-2 text-sm">
                  <input type="checkbox" name="confirm_numbers" className="mt-1" />
                  <span>I have checked every number in the script and they are correct.</span>
                </label>
              ) : null}
              <label className="block">
                <span className="mb-1 block text-sm font-medium">
                  Note (needed only if you ask for changes)
                </span>
                <textarea name="review_note" rows={2} maxLength={1000} dir="auto" className={input} />
              </label>
              <div className="mt-4 flex flex-wrap gap-3">
                {video.status === "needs_review" ? (
                  <button
                    name="decision"
                    value="approve"
                    className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800"
                  >
                    Approve
                  </button>
                ) : null}
                <button
                  name="decision"
                  value="changes"
                  className="rounded-lg border border-zinc-300 bg-white px-5 py-2 font-medium hover:bg-zinc-50"
                >
                  Request changes
                </button>
                <button
                  name="decision"
                  value="reject"
                  className="rounded-lg border border-red-300 bg-white px-5 py-2 font-medium text-red-800 hover:bg-red-50"
                >
                  Reject
                </button>
              </div>
              {video.status !== "needs_review" && video.status !== "approved" ? (
                <p className="mt-3 text-xs text-zinc-500">
                  Approve appears when a script is ready for review.
                </p>
              ) : null}
            </Card>
          </form>
        ) : null}
      </div>
    </>
  );
}
