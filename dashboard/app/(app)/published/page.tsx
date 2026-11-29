import { Badge, Card, Empty, PageTitle, formatDateTime } from "@/components/ui";
import { getPublished } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function PublishedPage() {
  const rows = await getPublished();
  return (
    <>
      <PageTitle
        title="Published Videos"
        hint="Every posting attempt to Facebook, with the Reel ID and link when available."
      />
      {rows.length === 0 ? (
        <Empty>Nothing has been published yet.</Empty>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-zinc-500">
                  <th className="py-2 pr-4 font-medium">Time</th>
                  <th className="py-2 pr-4 font-medium">Video</th>
                  <th className="py-2 pr-4 font-medium">Result</th>
                  <th className="py-2 pr-4 font-medium">Try</th>
                  <th className="py-2 pr-4 font-medium">Reel ID</th>
                  <th className="py-2 font-medium">Link / error</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-zinc-100 align-top last:border-0">
                    <td className="py-2 pr-4">{formatDateTime(r.created_at)}</td>
                    <td className="py-2 pr-4">
                      {r.video_type ?? "—"}
                      <div className="text-xs text-zinc-500">{r.job_date ?? ""}</div>
                    </td>
                    <td className="py-2 pr-4">
                      <Badge value={r.status} />
                    </td>
                    <td className="py-2 pr-4">{r.attempt}</td>
                    <td className="py-2 pr-4">{r.fb_video_id ?? "—"}</td>
                    <td className="max-w-xs py-2">
                      {r.fb_url ? (
                        <a
                          href={r.fb_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-800 underline"
                        >
                          Open on Facebook
                        </a>
                      ) : (
                        <span className="text-red-800">{r.error ?? ""}</span>
                      )}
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
