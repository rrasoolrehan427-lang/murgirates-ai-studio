import Link from "next/link";
import { retryJob } from "@/app/actions";
import { Badge, Card, Empty, PageTitle, formatDateTime } from "@/components/ui";
import { getJobs, MAX_ATTEMPTS } from "@/lib/data";

export const dynamic = "force-dynamic";

const FILTERS = ["all", "pending", "ready", "failed", "published"];

export default async function QueuePage({ searchParams }: PageProps<"/queue">) {
  const params = await searchParams;
  const asked = typeof params.status === "string" ? params.status : "all";
  const filter = FILTERS.includes(asked) ? asked : "all";
  const jobs = await getJobs(filter === "all" ? undefined : filter);

  return (
    <>
      <PageTitle
        title="Video Production Queue"
        hint="Every video is one job. Failed jobs can be retried up to 3 times."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "all" ? "/queue" : `/queue?status=${f}`}
            className={`rounded-full px-3 py-1 text-sm ${
              f === filter
                ? "bg-emerald-700 text-white"
                : "bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-emerald-50"
            }`}
          >
            {f}
          </Link>
        ))}
      </div>

      {jobs.length === 0 ? (
        <Empty>No jobs here yet. Jobs appear once the video pipeline is switched on.</Empty>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-zinc-500">
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Video</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Tries</th>
                  <th className="py-2 pr-4 font-medium">Scheduled</th>
                  <th className="py-2 pr-4 font-medium">Error</th>
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id} className="border-b border-zinc-100 align-top last:border-0">
                    <td className="py-2 pr-4">{job.job_date}</td>
                    <td className="py-2 pr-4">
                      <div className="font-medium">{job.video_type}</div>
                      <div className="text-xs text-zinc-500">
                        {[job.character, job.environment].filter(Boolean).join(" · ")}
                      </div>
                    </td>
                    <td className="py-2 pr-4">
                      <Badge value={job.status} />
                    </td>
                    <td className="py-2 pr-4">{job.attempts}</td>
                    <td className="py-2 pr-4">{formatDateTime(job.scheduled_for)}</td>
                    <td className="max-w-xs py-2 pr-4 text-red-800">{job.error ?? ""}</td>
                    <td className="py-2">
                      {job.status === "failed" && job.attempts < MAX_ATTEMPTS ? (
                        <form action={retryJob}>
                          <input type="hidden" name="id" value={job.id} />
                          <button className="rounded-lg border border-zinc-300 px-3 py-1 text-xs font-medium hover:bg-zinc-50">
                            Retry
                          </button>
                        </form>
                      ) : job.status === "failed" ? (
                        <span className="text-xs text-zinc-500">Retry limit reached</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
