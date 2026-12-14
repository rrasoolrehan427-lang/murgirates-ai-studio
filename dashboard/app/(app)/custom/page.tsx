import Link from "next/link";
import { createCustomVideo } from "@/app/custom-actions";
import { Card, Empty, PageTitle, formatDateTime } from "@/components/ui";
import { getCustomVideos, getKeywords, getPlatforms, getPromotions } from "@/lib/custom";
import { CATEGORIES } from "@/lib/auto-fill";
import { StatusChip } from "@/components/status-chip";
import { LANGUAGE_LABEL } from "@/lib/custom-math";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";

export default async function CustomVideosPage({ searchParams }: PageProps<"/custom">) {
  const params = await searchParams;
  const [{ ready, videos }, { keywords }, { platforms }, { promotions }] = await Promise.all([
    getCustomVideos(),
    getKeywords(),
    getPlatforms(),
    getPromotions(),
  ]);
  const activePromos = promotions.filter((p) => p.enabled);
  const enabledPlatforms = platforms.filter((p) => p.enabled);
  const library = keywords.filter((k) => k.enabled);

  return (
    <>
      <PageTitle
        title="Custom Videos"
        hint="Tell the studio what to say. You review the script and approve it before anything is posted."
      />

      {params.error ? (
        <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">
          Please fill in the title, the message, a language and at least one platform. Nothing was saved.
        </p>
      ) : null}

      {!ready ? (
        <Card title="One setup step is missing">
          <p className="text-sm text-zinc-700">
            Run the file <code className="rounded bg-zinc-100 px-1">sql/custom_videos.sql</code> in
            the Supabase SQL Editor, then refresh this page.
          </p>
        </Card>
      ) : (
        <>
          <form action={createCustomVideo} className="mb-8">
            <Card title="New video">
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Title (only you see this)</span>
                  <input name="title" required maxLength={120} className={input} placeholder="Eid greeting" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Requested by</span>
                  <input name="requested_by" maxLength={60} defaultValue="admin" className={input} />
                </label>
              </div>

              <label className="mt-4 block">
                <span className="mb-1 block text-sm font-medium">What should the video say?</span>
                <textarea
                  name="prompt"
                  required
                  rows={5}
                  maxLength={4000}
                  dir="auto"
                  className={input}
                  placeholder="Write the message or the idea in Urdu or English."
                />
              </label>

              <fieldset className="mt-4">
                <legend className="mb-1 text-sm font-medium">How should the studio use your words?</legend>
                <label className="flex items-start gap-2 py-1">
                  <input type="radio" name="mode" value="exact" className="mt-1" />
                  <span>
                    <b>Say exactly this.</b> Your words become the script. Fastest, and nothing is
                    changed.
                  </span>
                </label>
                <label className="flex items-start gap-2 py-1">
                  <input type="radio" name="mode" value="draft" defaultChecked className="mt-1" />
                  <span>
                    <b>Draft it for me.</b> Your words are the idea and the studio writes the script.
                    The script writer is added in a later phase, so until then you can also write the
                    script yourself on the next page.
                  </span>
                </label>
              </fieldset>

              <fieldset className="mt-4">
                <legend className="mb-1 text-sm font-medium">Language of the video</legend>
                <div className="flex gap-6">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="language" value="ur" defaultChecked /> {LANGUAGE_LABEL.ur}
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="language" value="en" /> {LANGUAGE_LABEL.en}
                  </label>
                </div>
              </fieldset>

              <fieldset className="mt-4">
                <legend className="mb-1 text-sm font-medium">Where will it be posted?</legend>
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  {enabledPlatforms.map((p) => (
                    <label key={p.platform} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="platforms"
                        value={p.platform}
                        defaultChecked={p.platform === "facebook"}
                      />
                      {p.label}
                      <span className="text-xs text-zinc-500">
                        {p.max_seconds ? `(up to ${p.max_seconds} s)` : "(no time limit)"}
                        {!p.posting_ready ? " (posting not built yet)" : ""}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="mt-4">
                <legend className="mb-1 text-sm font-medium">Category</legend>
                <select name="category" defaultValue="" className={input}>
                  <option value="">Choose automatically from the script</option>
                  {CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </fieldset>

              <fieldset className="mt-4">
                <legend className="mb-1 text-sm font-medium">Advertisements to show (end card and description)</legend>
                {activePromos.length === 0 ? (
                  <p className="text-sm text-zinc-500">No promotions yet. Add them on the Promotions page.</p>
                ) : (
                  <div className="flex flex-wrap gap-x-6 gap-y-1">
                    {activePromos.map((p) => (
                      <label key={p.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="promo" value={p.id} defaultChecked /> {p.name}
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>

              <fieldset className="mt-4">
                <legend className="mb-1 text-sm font-medium">Keywords</legend>
                {(["ur", "en"] as const).map((lang) => {
                  const list = library.filter((k) => k.language === lang);
                  if (list.length === 0) return null;
                  return (
                    <div key={lang} className="mb-2">
                      <div className="text-xs text-zinc-500">{LANGUAGE_LABEL[lang]}</div>
                      <div className="flex flex-wrap gap-x-5 gap-y-1">
                        {list.map((k) => (
                          <label key={k.id} className="flex items-center gap-1.5 text-sm">
                            <input type="checkbox" name="kw" value={k.keyword} />
                            <span dir="auto">{k.keyword}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
                <input
                  name="extra_keywords"
                  className={`${input} mt-1`}
                  dir="auto"
                  placeholder="Extra keywords for this video only, separated by commas"
                />
                <span className="mt-1 block text-xs text-zinc-500">
                  Leave them all unticked to let the studio pick keywords automatically. Keywords become hashtags.
                </span>
              </fieldset>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Short caption (optional, first line of the description)</span>
                  <input name="caption" maxLength={2000} dir="auto" className={input} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Preferred length in seconds (optional)</span>
                  <input name="target_seconds" type="number" min={5} max={600} className={input} />
                </label>
              </div>

              <button className="mt-5 rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                Create and review
              </button>
            </Card>
          </form>

          <h2 className="mb-3 text-lg font-semibold">All custom videos</h2>
          {videos.length === 0 ? (
            <Empty>No custom videos yet.</Empty>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-zinc-200 text-zinc-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Title</th>
                    <th className="px-4 py-2 font-medium">Language</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Requested by</th>
                    <th className="px-4 py-2 font-medium">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {videos.map((v) => (
                    <tr key={v.id} className="border-b border-zinc-100 last:border-0">
                      <td className="px-4 py-2">
                        <Link href={`/custom/${v.id}`} className="font-medium text-emerald-800 underline">
                          {v.title}
                        </Link>
                      </td>
                      <td className="px-4 py-2">{v.language === "ur" ? "Urdu" : "English"}</td>
                      <td className="px-4 py-2">
                        <StatusChip status={v.status} />
                      </td>
                      <td className="px-4 py-2">{v.requested_by}</td>
                      <td className="px-4 py-2">{formatDateTime(v.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
