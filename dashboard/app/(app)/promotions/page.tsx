import { addPromotion, savePromoSettings, savePromotion } from "@/app/promo-actions";
import { Card, PageTitle } from "@/components/ui";
import { getPromoCardSeconds, getPromotions, type Promotion } from "@/lib/custom";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";

function PromoFields({ p }: { p?: Promotion }) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Name</span>
          <input name="name" required maxLength={60} defaultValue={p?.name} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Type</span>
          <select name="kind" defaultValue={p?.kind ?? "website"} className={input}>
            <option value="website">Website</option>
            <option value="app">App</option>
            <option value="page">Social page</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Order (smaller shows first)</span>
          <input name="sort_order" type="number" min={0} max={999} defaultValue={p?.sort_order ?? 10} className={input} />
        </label>
      </div>
      <label className="mt-3 block">
        <span className="mb-1 block text-sm font-medium">Link (must start with https://)</span>
        <input name="url" required maxLength={300} defaultValue={p?.url} className={input} placeholder="https://" />
      </label>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Short line in Urdu</span>
          <input name="tagline_ur" maxLength={120} dir="auto" defaultValue={p?.tagline_ur} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Short line in English</span>
          <input name="tagline_en" maxLength={120} defaultValue={p?.tagline_en} className={input} />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="enabled" defaultChecked={p?.enabled ?? true} /> Use this promotion
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="in_video" defaultChecked={p?.in_video ?? true} /> Show on the video&apos;s end card
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="in_description" defaultChecked={p?.in_description ?? true} /> Put the link in the description
        </label>
      </div>
    </>
  );
}

export default async function PromotionsPage({ searchParams }: PageProps<"/promotions">) {
  const params = await searchParams;
  const [{ ready, promotions }, cardSeconds] = await Promise.all([getPromotions(), getPromoCardSeconds()]);
  const saved = typeof params.saved === "string" ? params.saved : null;

  return (
    <>
      <PageTitle
        title="Promotions"
        hint="Your own websites and apps. They appear on an end card in every video and as links in the description."
      />
      {saved ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">Saved.</p>
      ) : null}
      {params.error ? (
        <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">
          Those values are not valid. The name is needed and the link must start with https://. Nothing was saved.
        </p>
      ) : null}

      {!ready ? (
        <Card title="One setup step is missing">
          <p className="text-sm text-zinc-700">
            Run the file <code className="rounded bg-zinc-100 px-1">sql/promotions.sql</code> in the Supabase
            SQL Editor, then refresh this page.
          </p>
        </Card>
      ) : (
        <div className="max-w-3xl space-y-6">
          <form action={savePromoSettings}>
            <Card title="End card">
              <p className="mb-3 text-sm text-zinc-600">
                Every video finishes with a card showing your promotions. Set 0 to turn the end card off.
                Links in descriptions may not be tappable on every platform, so the end card shows the
                name too.
              </p>
              <div className="flex items-end gap-3">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">End card length (seconds, 0–15)</span>
                  <input name="promo_card_seconds" type="number" min={0} max={15} defaultValue={cardSeconds} className={`${input} w-32`} />
                </label>
                <button className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                  Save
                </button>
              </div>
            </Card>
          </form>

          {promotions.map((p) => (
            <form key={p.id} action={savePromotion}>
              <input type="hidden" name="id" value={p.id} />
              <Card>
                <div className="mb-3 flex items-center gap-3">
                  <h2 className="text-lg font-semibold">{p.name}</h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      p.enabled ? "bg-emerald-100 text-emerald-800" : "bg-zinc-200 text-zinc-600"
                    }`}
                  >
                    {p.enabled ? "In use" : "Off"}
                  </span>
                </div>
                <PromoFields p={p} />
                <button className="mt-4 rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                  Save {p.name}
                </button>
              </Card>
            </form>
          ))}

          <form action={addPromotion}>
            <Card title="Add a website or app">
              <PromoFields />
              <button className="mt-4 rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                Add promotion
              </button>
            </Card>
          </form>
        </div>
      )}
    </>
  );
}
