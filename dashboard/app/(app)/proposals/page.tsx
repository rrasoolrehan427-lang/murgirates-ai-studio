import { createProposal, decideProposal } from "@/app/insight-actions";
import { Card, Empty, PageTitle, formatDateTime } from "@/components/ui";
import { getProposals, type Proposal } from "@/lib/insights";
import { AREA_LABEL, PROPOSAL_STATUS_LABEL } from "@/lib/insights-math";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";
const btn = "rounded-lg px-4 py-2 text-sm font-medium text-white";

const CHIP: Record<string, string> = {
  pending: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-900",
  rejected: "bg-zinc-200 text-zinc-700",
  done: "bg-emerald-600 text-white",
};

function Item({ p }: { p: Proposal }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-medium">{p.title}</h3>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${CHIP[p.status]}`}>
          {PROPOSAL_STATUS_LABEL[p.status]}
        </span>
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        {AREA_LABEL[p.area]} · asked by {p.proposed_by === "system" ? "the studio" : "you"} · {formatDateTime(p.created_at)}
      </p>
      <p className="mt-2 text-sm">{p.summary}</p>
      {p.reason ? <p className="mt-1 text-sm text-zinc-600">Why: {p.reason}</p> : null}
      {p.decision_note ? <p className="mt-1 text-sm text-zinc-600">Your note: {p.decision_note}</p> : null}
      <form action={decideProposal} className="mt-3 space-y-2">
        <input type="hidden" name="id" value={p.id} />
        <input name="note" maxLength={600} placeholder="Note (optional)" defaultValue="" className={input} />
        <div className="flex flex-wrap gap-2">
          {p.status === "pending" ? (
            <>
              <button name="decision" value="approve" className={`${btn} bg-emerald-700 hover:bg-emerald-800`}>Approve</button>
              <button name="decision" value="reject" className={`${btn} bg-zinc-600 hover:bg-zinc-700`}>Reject</button>
            </>
          ) : null}
          {p.status === "approved" ? (
            <button name="decision" value="done" className={`${btn} bg-emerald-700 hover:bg-emerald-800`}>Mark as done</button>
          ) : null}
          {p.status !== "pending" ? (
            <button name="decision" value="reopen" className={`${btn} bg-zinc-500 hover:bg-zinc-600`}>Ask again</button>
          ) : null}
        </div>
      </form>
    </Card>
  );
}

export default async function ProposalsPage({ searchParams }: PageProps<"/proposals">) {
  const params = await searchParams;
  const { ready, proposals } = await getProposals();
  const saved = typeof params.saved === "string" ? params.saved : null;

  if (!ready) {
    return (
      <>
        <PageTitle title="Approvals" />
        <Card title="One setup step is missing">
          <p className="text-sm text-zinc-700">
            Run the file <code className="rounded bg-zinc-100 px-1">sql/insights.sql</code> in the Supabase SQL
            Editor, then refresh this page.
          </p>
        </Card>
      </>
    );
  }
  const pending = proposals.filter((p) => p.status === "pending");
  const approved = proposals.filter((p) => p.status === "approved");
  const closed = proposals.filter((p) => p.status === "rejected" || p.status === "done");

  return (
    <>
      <PageTitle
        title="Approvals"
        hint="Changes to the studio's voice, background, chicken and features wait here until you say yes."
      />
      {saved?.startsWith("suggested-") ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          {saved === "suggested-0" ? "Nothing new to add. These are already waiting or approved." : `${saved.slice(10)} new request(s) added below.`}
        </p>
      ) : saved ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">Saved.</p>
      ) : null}
      {params.error ? (
        <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">
          {params.error === "duplicate" ? "That request is already waiting or approved." : "A title and a description of at least 3 letters are needed."}
        </p>
      ) : null}

      <p className="mb-4 max-w-3xl rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900">
        Approving records your decision. The studio does not change its own voice, background or code. Approved items
        are applied when the next update is built, and you then mark them as done.
      </p>

      <div className="max-w-3xl space-y-6">
        <section>
          <h2 className="mb-2 text-sm font-medium text-zinc-500">Waiting for you ({pending.length})</h2>
          <div className="space-y-3">
            {pending.length === 0 ? <Empty>Nothing is waiting for your approval.</Empty> : pending.map((p) => <Item key={p.id} p={p} />)}
          </div>
        </section>

        {approved.length ? (
          <section>
            <h2 className="mb-2 text-sm font-medium text-zinc-500">Approved, not applied yet ({approved.length})</h2>
            <div className="space-y-3">{approved.map((p) => <Item key={p.id} p={p} />)}</div>
          </section>
        ) : null}

        <form action={createProposal}>
          <Card title="Ask for a change yourself">
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-sm font-medium">What should change (short title)</span>
                <input name="title" required minLength={3} maxLength={150} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Part of the studio</span>
                <select name="area" className={input} defaultValue="features">
                  {Object.entries(AREA_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Describe it</span>
                <textarea name="summary" required minLength={3} maxLength={1500} rows={3} className={input} />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Why (optional)</span>
                <input name="reason" maxLength={1500} className={input} />
              </label>
              <button className={`${btn} bg-emerald-700 hover:bg-emerald-800`}>Add to the list</button>
            </div>
          </Card>
        </form>

        {closed.length ? (
          <section>
            <h2 className="mb-2 text-sm font-medium text-zinc-500">History ({closed.length})</h2>
            <div className="space-y-3">{closed.map((p) => <Item key={p.id} p={p} />)}</div>
          </section>
        ) : null}
      </div>
    </>
  );
}
