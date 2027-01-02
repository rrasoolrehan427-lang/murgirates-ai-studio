import { addKeywords, savePlatform, toggleKeyword } from "@/app/custom-actions";
import { Card, PageTitle } from "@/components/ui";
import { getKeywords, getPlatforms, type Keyword } from "@/lib/custom";
import { LANGUAGE_LABEL, toHashtag } from "@/lib/custom-math";

export const dynamic = "force-dynamic";

const POSTING_WORKS = new Set(["facebook", "instagram", "youtube_shorts", "youtube", "tiktok"]);

const input =
  "rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";

function KeywordList({ title, items, language }: { title: string; items: Keyword[]; language: "ur" | "en" }) {
  return (
    <Card title={title}>
      {items.length === 0 ? (
        <p className="text-sm text-zinc-500">No keywords yet.</p>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {items.map((k) => (
            <li key={k.id} className="flex items-center justify-between gap-3 py-2">
              <div className={k.enabled ? "" : "text-zinc-400 line-through"}>
                <span dir="auto" className="font-medium">
                  {k.keyword}
                </span>
                <span className="ml-3 text-xs text-zinc-500" dir="auto">
                  {toHashtag(k.keyword, language)} · {k.topic}
                </span>
              </div>
              <form action={toggleKeyword}>
                <input type="hidden" name="id" value={k.id} />
                <button className="text-sm text-emerald-800 underline">
                  {k.enabled ? "Switch off" : "Switch on"}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default async function KeywordsPage({ searchParams }: PageProps<"/keywords">) {
  const params = await searchParams;
  const [{ ready, keywords }, { platforms }] = await Promise.all([getKeywords(), getPlatforms()]);

  return (
    <>
      <PageTitle
        title="Keywords & Platforms"
        hint="Keywords become hashtags on every post. Platforms decide how many are used."
      />

      {params.added ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          Added {String(params.added)} keyword(s).
        </p>
      ) : null}
      {params.saved ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          Saved {String(params.saved)}.
        </p>
      ) : null}
      {params.error ? (
        <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">
          Those values are not valid. Nothing was saved.
        </p>
      ) : null}

      {!ready ? (
        <Card title="One setup step is missing">
          <p className="text-sm text-zinc-700">
            Run the file <code className="rounded bg-zinc-100 px-1">sql/custom_videos.sql</code> in the
            Supabase SQL Editor, then refresh this page.
          </p>
        </Card>
      ) : (
        <div className="max-w-3xl space-y-6">
          <Card title="Platforms">
            <p className="mb-3 text-sm text-zinc-600">
              Posting works for Facebook, Instagram, YouTube Shorts, YouTube long videos and TikTok
              (TikTok posts stay private until TikTok reviews the app). X is not built yet. Instagram allows only 5 hashtags on a reel, so the studio never
              puts more there. Which video types go to which platform is chosen on the Video Rules page.
            </p>
            <div className="space-y-3">
              {platforms.map((p) => (
                <form
                  key={p.platform}
                  action={savePlatform}
                  className="flex flex-wrap items-end gap-4 rounded-lg bg-zinc-50 p-3"
                >
                  <input type="hidden" name="platform" value={p.platform} />
                  <div className="w-28 font-medium">
                    {p.label}
                    <div className="text-xs font-normal text-zinc-500">
                      {p.posting_ready || POSTING_WORKS.has(p.platform) ? "posting works" : "posting not built yet"}
                    </div>
                    <div className="text-xs font-normal text-zinc-500">
                      {p.max_seconds ? `videos up to ${p.max_seconds} s` : "no time limit"}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="enabled" defaultChecked={p.enabled} /> Use this platform
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block">Most hashtags</span>
                    <input
                      name="max_hashtags"
                      type="number"
                      min={0}
                      max={30}
                      defaultValue={p.max_hashtags}
                      className={`${input} w-24`}
                    />
                  </label>
                  <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
                    Save
                  </button>
                </form>
              ))}
            </div>
          </Card>

          <form action={addKeywords}>
            <Card title="Add keywords">
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block sm:col-span-3">
                  <span className="mb-1 block text-sm font-medium">
                    Keywords (separate with commas or new lines)
                  </span>
                  <textarea
                    name="keywords"
                    rows={3}
                    dir="auto"
                    className={`${input} w-full`}
                    placeholder="FarmRates, Rawalpindi"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Language</span>
                  <select name="language" className={`${input} w-full`}>
                    <option value="ur">{LANGUAGE_LABEL.ur}</option>
                    <option value="en">{LANGUAGE_LABEL.en}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Topic</span>
                  <input name="topic" defaultValue="general" maxLength={40} className={`${input} w-full`} />
                </label>
                <div className="flex items-end">
                  <button className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                    Add
                  </button>
                </div>
              </div>
            </Card>
          </form>

          <KeywordList title={LANGUAGE_LABEL.ur} language="ur" items={keywords.filter((k) => k.language === "ur")} />
          <KeywordList title={LANGUAGE_LABEL.en} language="en" items={keywords.filter((k) => k.language === "en")} />
        </div>
      )}
    </>
  );
}
