import Link from "next/link";
import { pauseAutomation } from "@/app/actions";
import { Badge, Card, Empty, PageTitle, Stat, formatDateTime } from "@/components/ui";
import { getOverview, getSettings } from "@/lib/data";
import { countPendingProposals } from "@/lib/insights";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const [overview, settings, pendingApprovals] = await Promise.all([getOverview(), getSettings(), countPendingProposals()]);
  const totalRates = overview.ratesToday.reduce((sum, r) => sum + r.n, 0);

  return (
    <>
      <PageTitle title="Overview" hint={`Today in Pakistan: ${overview.today}`} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Videos generated today" value={overview.generatedToday} />
        <Stat label="Videos published today" value={overview.publishedToday} tone="good" />
        <Stat label="Pending jobs" value={overview.pending} />
        <Stat
          label="Failed jobs"
          value={overview.failed}
          tone={overview.failed > 0 ? "bad" : "default"}
        />
      </div>

      {pendingApprovals > 0 ? (
        <Link href="/proposals" className="mt-4 block rounded-lg bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-200">
          {pendingApprovals} change(s) waiting for your approval
        </Link>
      ) : null}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="Production status">
          <p className="text-lg font-medium">
            {settings.automationPaused
              ? "Paused"
              : overview.inProgress > 0
                ? `${overview.inProgress} job(s) in progress`
                : "Idle"}
          </p>
          <p className="mt-1 text-sm text-zinc-600">
            Daily limit: {settings.dailyVideoLimit} videos · Quiet hours {settings.quietStart}–
            {settings.quietEnd}
          </p>
          {!settings.automationPaused ? (
            <form action={pauseAutomation} className="mt-4">
              <button className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800">
                Emergency pause
              </button>
            </form>
          ) : (
            <p className="mt-4 text-sm text-zinc-600">
              Turn automation back on in{" "}
              <Link href="/settings" className="underline">
                System Settings
              </Link>
              .
            </p>
          )}
        </Card>

        <Card title="Facebook publishing">
          <p className="text-lg font-medium">
            {settings.autoPublish ? "Auto-publish ON" : "Auto-publish OFF"}
          </p>
          <p className="mt-1 text-sm text-zinc-600">
            The Facebook Page connection is added in a later phase. Nothing is posted until then.
          </p>
        </Card>

        <Card title={`Verified rates today (${totalRates})`}>
          {overview.ratesToday.length === 0 ? (
            <p className="text-sm text-zinc-600">No verified rates for today yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {overview.ratesToday.map((r) => (
                <li key={r.cat} className="rounded-full bg-emerald-50 px-3 py-1 text-sm text-emerald-900">
                  {r.cat} · {r.n}
                </li>
              ))}
            </ul>
          )}
          <Link href="/rates" className="mt-3 inline-block text-sm underline">
            See all rates
          </Link>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Recent activity</h2>
      {overview.recentLogs.length === 0 ? (
        <Empty>No activity recorded yet.</Empty>
      ) : (
        <Card>
          <ul className="divide-y divide-zinc-100">
            {overview.recentLogs.map((log) => (
              <li key={log.id} className="flex items-center gap-3 py-2 text-sm">
                <Badge value={log.level} />
                <span className="flex-1">{log.message}</span>
                <span className="text-xs text-zinc-500">{formatDateTime(log.created_at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
