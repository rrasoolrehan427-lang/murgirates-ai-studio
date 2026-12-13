import Link from "next/link";
import { addVideoStats, saveAudience, sendSuggestionsToApprovals } from "@/app/insight-actions";
import { Card, Empty, PageTitle, Stat } from "@/components/ui";
import { getInsights } from "@/lib/insights";
import {
  buildSuggestions,
  categoryPerformance,
  keywordPerformance,
  totals,
  watchPercent,
  AREA_LABEL,
  type AudienceRow,
  type GroupRow,
} from "@/lib/insights-math";
import { CATEGORIES } from "@/lib/auto-fill";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";
const SORTS = { views: "Most views", watch: "Longest watch time", earn: "Most earnings" } as const;
const DIM_LABEL: Record<string, string> = {
  country: "Country",
  city: "City or area",
  device: "Device",
  age_gender: "Age and gender",
};

function Bars({ rows }: { rows: AudienceRow[] }) {
  const total = rows.reduce((s, r) => s + r.views, 0);
  if (!rows.length) return <p className="text-sm text-zinc-500">No numbers yet.</p>;
  return (
    <ul className="space-y-2">
      {rows.slice(0, 8).map((r) => {
        const pct = total ? (r.views / total) * 100 : 0;
        return (
          <li key={r.label} className="text-sm">
            <div className="flex justify-between">
              <span>{r.label}</span>
              <span className="text-zinc-600">{r.views.toLocaleString("en-US")} · {pct.toFixed(0)}%</span>
            </div>
            <div className="mt-1 h-2 rounded bg-zinc-100">
              <div className="h-2 rounded bg-emerald-600" style={{ width: `${Math.max(2, pct)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function GroupTable({ rows, empty, labels }: { rows: GroupRow[]; empty: string; labels?: Record<string, string> }) {
  if (!rows.length) return <p className="text-sm text-zinc-500">{empty}</p>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-zinc-500">
          <th className="py-1 pr-3 font-medium">Name</th>
          <th className="py-1 pr-3 font-medium">Videos</th>
          <th className="py-1 pr-3 font-medium">Avg views</th>
          <th className="py-1 font-medium">Compared with normal</th>
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, 15).map((r) => (
          <tr key={r.name} className="border-t border-zinc-100">
            <td className="py-1.5 pr-3">{labels?.[r.name] ?? r.name}</td>
            <td className="py-1.5 pr-3">{r.videos}</td>
            <td className="py-1.5 pr-3">{Math.round(r.avgViews).toLocaleString("en-US")}</td>
            <td className="py-1.5">
              {r.videos < 3 ? (
                <span className="text-zinc-500">too early to say</span>
              ) : (
                <span className={r.vsAverage >= 0 ? "text-emerald-700" : "text-red-700"}>
                  {r.vsAverage >= 0 ? "+" : ""}
                  {r.vsAverage.toFixed(0)}%
                </span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function InsightsPage({ searchParams }: PageProps<"/insights">) {
  const params = await searchParams;
  const { ready, videos, audience } = await getInsights();
  const sort = typeof params.sort === "string" && params.sort in SORTS ? (params.sort as keyof typeof SORTS) : "views";
  const saved = typeof params.saved === "string" ? params.saved : null;

  if (!ready) {
    return (
      <>
        <PageTitle title="Insights" />
        <Card title="One setup step is missing">
          <p className="text-sm text-zinc-700">
            Run the file <code className="rounded bg-zinc-100 px-1">sql/insights.sql</code> in the Supabase SQL
            Editor, then refresh this page.
          </p>
        </Card>
      </>
    );
  }

  const t = totals(videos);
  const sorted = [...videos].sort((a, b) =>
    sort === "views" ? b.views - a.views : sort === "watch" ? b.watch_seconds - a.watch_seconds : b.earnings_usd - a.earnings_usd,
  );
  const suggestions = buildSuggestions(videos, audience);
  const dims = ["country", "city", "device", "age_gender"] as const;

  return (
    <>
      <PageTitle
        title="Insights"
        hint="How your videos are doing: views, watch time, earnings, keywords and who is watching."
      />
      {saved ? <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">Saved.</p> : null}
      {params.error ? (
        <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">
          Those numbers are not valid, so nothing was saved. Use whole numbers, and a title is needed.
        </p>
      ) : null}

      <p className="mb-4 max-w-3xl rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900">
        The studio has not posted videos yet, so nothing here fills in by itself. When the Facebook connection is
        added, these numbers will come from your Page automatically. Until then you can type them in below from
        Facebook&apos;s own Insights screen. Facebook shows country and city for viewers, but may not show device
        types for every video, so device numbers can only be typed in when you have them.
      </p>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Videos tracked" value={t.videos} />
        <Stat label="Total views" value={t.views.toLocaleString("en-US")} />
        <Stat label="Watch time (hours)" value={t.watchHours.toFixed(1)} />
        <Stat label="Average watched" value={t.avgWatchPercent === null ? "—" : `${t.avgWatchPercent.toFixed(0)}%`} />
        <Stat label="Earnings (USD)" value={`$${t.earn.toFixed(2)}`} tone="good" />
      </div>

      <div className="mt-6 space-y-6">
        <Card title="Your videos">
          <div className="mb-3 flex flex-wrap gap-2 text-sm">
            {(Object.keys(SORTS) as (keyof typeof SORTS)[]).map((k) => (
              <Link
                key={k}
                href={`/insights?sort=${k}`}
                className={`rounded-full px-3 py-1 ${sort === k ? "bg-emerald-700 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"}`}
              >
                {SORTS[k]}
              </Link>
            ))}
          </div>
          {sorted.length === 0 ? (
            <Empty>No video numbers yet. Add the first one below.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-3 font-medium">Video</th>
                    <th className="py-1 pr-3 font-medium">Views</th>
                    <th className="py-1 pr-3 font-medium">Watch time</th>
                    <th className="py-1 pr-3 font-medium">Watched</th>
                    <th className="py-1 pr-3 font-medium">Likes / comments / shares</th>
                    <th className="py-1 font-medium">Earned</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.slice(0, 20).map((v, i) => {
                    const wp = watchPercent(v);
                    return (
                      <tr key={v.id} className="border-t border-zinc-100 align-top">
                        <td className="py-1.5 pr-3">
                          <span className="mr-2 text-zinc-400">{i + 1}</span>
                          {v.title}
                          <div className="text-xs text-zinc-500">{v.posted_at.slice(0, 10)}</div>
                        </td>
                        <td className="py-1.5 pr-3">{v.views.toLocaleString("en-US")}</td>
                        <td className="py-1.5 pr-3">{(v.watch_seconds / 60).toFixed(0)} min</td>
                        <td className="py-1.5 pr-3">{wp === null ? "—" : `${wp.toFixed(0)}%`}</td>
                        <td className="py-1.5 pr-3">{v.likes} / {v.comments} / {v.shares}</td>
                        <td className="py-1.5">${v.earnings_usd.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Which keywords help growth">
            <GroupTable rows={keywordPerformance(videos)} empty="Add keywords to your video numbers and they will be compared here." />
            <p className="mt-2 text-xs text-zinc-500">Compared with the average views of all your videos. Needs 3 videos per keyword before it says anything.</p>
          </Card>
          <Card title="Which kinds of video do best">
            <GroupTable rows={categoryPerformance(videos)} empty="No videos yet." labels={Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label]))} />
          </Card>
        </div>

        <Card title="Who is watching">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {dims.map((d) => (
              <div key={d}>
                <h3 className="mb-2 text-sm font-medium">{DIM_LABEL[d]}</h3>
                <Bars rows={audience.filter((a) => a.dimension === d)} />
              </div>
            ))}
          </div>
        </Card>

        <Card title="What the studio thinks needs improving">
          {suggestions.length === 0 ? (
            <p className="text-sm text-zinc-600">Nothing stands out right now. It will look again as more numbers arrive.</p>
          ) : (
            <>
              <ul className="space-y-3">
                {suggestions.map((s) => (
                  <li key={s.title} className="rounded-lg border border-zinc-200 p-3 text-sm">
                    <div className="font-medium">{s.title}</div>
                    <div className="text-zinc-600">{s.reason}</div>
                    <div className="mt-1 text-xs text-zinc-500">{AREA_LABEL[s.area]}</div>
                  </li>
                ))}
              </ul>
              <form action={sendSuggestionsToApprovals} className="mt-4">
                <button className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                  Send these to Approvals
                </button>
                <span className="ml-3 text-sm text-zinc-600">Nothing changes until you approve each one.</span>
              </form>
            </>
          )}
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <form action={addVideoStats}>
            <Card title="Add numbers for a video">
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Video title</span>
                  <input name="title" required maxLength={150} className={input} />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Kind</span>
                    <select name="category" className={input} defaultValue="rates">
                      {CATEGORIES.map((c) => (
                        <option key={c.key} value={c.key}>{c.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Posted on</span>
                    <input name="posted_on" type="date" className={input} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Video length (seconds)</span>
                    <input name="length_seconds" type="number" min={0} max={600} className={input} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Views</span>
                    <input name="views" type="number" min={0} className={input} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Total watch time (minutes)</span>
                    <input name="watch_minutes" type="number" min={0} step="any" className={input} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Earned (USD)</span>
                    <input name="earnings_usd" type="number" min={0} step="0.01" className={input} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Likes</span>
                    <input name="likes" type="number" min={0} className={input} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Comments</span>
                    <input name="comments" type="number" min={0} className={input} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">Shares</span>
                    <input name="shares" type="number" min={0} className={input} />
                  </label>
                </div>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Keywords (separate with commas)</span>
                  <input name="keywords" maxLength={400} dir="auto" className={input} />
                </label>
                <button className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">Save video numbers</button>
              </div>
            </Card>
          </form>

          <form action={saveAudience}>
            <Card title="Add audience numbers">
              <p className="mb-3 text-sm text-zinc-600">
                Type views for a country, city, device or age group. Saving the same name again replaces its number.
              </p>
              <div className="space-y-3">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">What it is</span>
                  <select name="dimension" className={input}>
                    {dims.map((d) => (
                      <option key={d} value={d}>{DIM_LABEL[d]}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Name (for example Pakistan, Lahore, Mobile)</span>
                  <input name="label" required maxLength={60} className={input} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Views</span>
                  <input name="views" type="number" min={0} required className={input} />
                </label>
                <button className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">Save</button>
              </div>
            </Card>
          </form>
        </div>
      </div>
    </>
  );
}
