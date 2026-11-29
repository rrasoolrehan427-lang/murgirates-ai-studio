import Link from "next/link";
import { Card, Empty, PageTitle } from "@/components/ui";
import { getRates, getTodayPakistan, type Rate } from "@/lib/data";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatValue(value: string): string {
  const n = Number(value);
  return Number.isFinite(n)
    ? n.toLocaleString("en-PK", { maximumFractionDigits: 2 })
    : value;
}

export default async function RatesPage({ searchParams }: PageProps<"/rates">) {
  const params = await searchParams;
  const asked = typeof params.date === "string" ? params.date : "";
  const today = await getTodayPakistan();
  const date = DATE_RE.test(asked) ? asked : today;
  const rates = await getRates(date);

  const byCategory = new Map<string, Rate[]>();
  for (const rate of rates) {
    byCategory.set(rate.cat, [...(byCategory.get(rate.cat) ?? []), rate]);
  }

  return (
    <>
      <PageTitle
        title="Daily Poultry Rates"
        hint="Only verified rates are shown. These are the only rates the studio may use."
      />

      <form className="mb-6 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="date" className="mb-1 block text-sm font-medium">
            Date
          </label>
          <input
            id="date"
            name="date"
            type="date"
            defaultValue={date}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2"
          />
        </div>
        <button className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">
          Show
        </button>
        {date !== today ? (
          <Link href="/rates" className="py-2 text-sm underline">
            Back to today
          </Link>
        ) : null}
      </form>

      {rates.length === 0 ? (
        <Empty>No verified rates for {date}.</Empty>
      ) : (
        <div className="space-y-6">
          {[...byCategory.entries()].map(([cat, rows]) => (
            <Card key={cat} title={`${cat} · ${rows.length} rate(s)`}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 text-left text-zinc-500">
                      <th className="py-2 pr-4 font-medium">City</th>
                      <th className="py-2 pr-4 font-medium">Rate</th>
                      <th className="py-2 pr-4 font-medium">Unit</th>
                      <th className="py-2 pr-4 font-medium">Source</th>
                      <th className="py-2 pr-4 font-medium">Confirmations</th>
                      <th className="py-2 font-medium">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-b border-zinc-100 last:border-0">
                        <td className="py-1.5 pr-4">
                          <span className="urdu">{r.city}</span>
                        </td>
                        <td className="py-1.5 pr-4 font-medium">{formatValue(r.value)}</td>
                        <td className="py-1.5 pr-4">{r.unit}</td>
                        <td className="py-1.5 pr-4">{r.source}</td>
                        <td className="py-1.5 pr-4">{r.confirmations}</td>
                        <td className="py-1.5">
                          <span className="urdu">{r.note ?? ""}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
