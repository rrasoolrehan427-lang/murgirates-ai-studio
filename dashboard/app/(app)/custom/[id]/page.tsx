import Link from "next/link";
import { notFound } from "next/navigation";
import { reviewCustomVideo, saveCustomDraft } from "@/app/custom-actions";
import { Card, PageTitle, formatDateTime } from "@/components/ui";
import { StatusChip } from "@/components/status-chip";
import { getCustomVideo, getPlatformMaxSeconds, getPlatforms } from "@/lib/custom";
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
  const [video, { platforms }, platformMax] = await Promise.all([
    getCustomVideo(id),
    getPlatforms(),
    getPlatformMaxSeconds(),
  ]);
  if (!video) notFound();

  const editable = ["requested", "needs_review", "changes_requested", "approved"].includes(video.status);
  const script = video.script ?? "";
  const hasNumbers = containsNumbers(script);
  const seconds = script ? spokenSeconds(script) : 0;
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

        <form action={saveCustomDraft}>
          <input type="hidden" name="id" value={video.id} />
          <Card title="Script, caption and keywords">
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
                About {seconds} seconds when spoken (rough estimate).
                {chosen.some((p) => p.platform === "facebook") && seconds > platformMax
                  ? ` This is longer than the ${platformMax} second limit set on Video Rules, so it will be split into parts.`
                  : ""}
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
              <span className="mb-1 block text-sm font-medium">Caption</span>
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
                    {[video.caption, tags.join(" ")].filter(Boolean).join("\n\n") || "(empty)"}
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
