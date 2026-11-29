import { Badge, Card, Empty, PageTitle, formatDateTime } from "@/components/ui";
import { getLogs } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function LogsPage() {
  const logs = await getLogs();
  return (
    <>
      <PageTitle title="Error Logs" hint="The latest 200 events, newest first." />
      {logs.length === 0 ? (
        <Empty>No events recorded yet.</Empty>
      ) : (
        <Card>
          <ul className="divide-y divide-zinc-100">
            {logs.map((log) => (
              <li key={log.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <Badge value={log.level} />
                <span className="min-w-0 flex-1 break-words">{log.message}</span>
                <span className="text-xs text-zinc-500">{formatDateTime(log.created_at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
