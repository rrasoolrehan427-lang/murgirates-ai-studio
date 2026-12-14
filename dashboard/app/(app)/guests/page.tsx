import { addGuest, saveGuest, saveGuestSettings } from "@/app/guest-actions";
import { Card, Empty, PageTitle, formatDateTime } from "@/components/ui";
import { getGuestIntroSeconds, getGuests } from "@/lib/guests";
import {
  GUEST_CATEGORIES,
  SIDE_LABEL,
  buildIntro,
  isUsable,
  spokenSeconds,
  type Guest,
} from "@/lib/guests-math";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";

const ERRORS: Record<string, string> = {
  name: "The name needs at least 2 letters.",
  photo: "The photo link must start with https://",
  fame: "Write the reason this person is well known, in Urdu or English.",
  consent: "A guest can only be switched on after you tick the permission box.",
  seconds: "The introduction must be between 2 and 20 seconds.",
  order: "The order must be a number from 0 to 999.",
  bad: "That guest could not be found.",
  side: "Choose a side.",
};

// A small picture of the video frame, so you can see where the person stands.
function FramePreview({ guest }: { guest: Guest }) {
  const person = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={guest.photo_url}
      alt={guest.name}
      className="h-28 w-[48px] rounded-md border border-white/60 object-cover shadow"
    />
  );
  const chicken = (
    <svg viewBox="0 0 100 140" className="h-28 w-[48px]" aria-hidden="true">
      <ellipse cx="50" cy="95" rx="34" ry="38" fill="#f1dfb2" stroke="#d3b87c" strokeWidth="2" />
      <circle cx="50" cy="42" r="26" fill="#f4e6c4" stroke="#d3b87c" strokeWidth="2" />
      <circle cx="40" cy="38" r="4" fill="#2b2118" />
      <circle cx="60" cy="38" r="4" fill="#2b2118" />
      <path d="M43 50 L57 50 L50 60 Z" fill="#f6b22d" />
      <circle cx="38" cy="20" r="8" fill="#e04a42" />
      <circle cx="50" cy="15" r="9" fill="#e04a42" />
      <circle cx="62" cy="20" r="8" fill="#e04a42" />
      <path d="M22 62 q28 16 56 0 l3 10 q-31 17 -62 0 Z" fill="#1e7a4c" />
    </svg>
  );
  return (
    <div className="flex h-[199px] w-[112px] items-end justify-center gap-1 rounded-lg bg-gradient-to-b from-sky-100 to-emerald-100 p-2" title="How the video frame will look">
      {guest.side === "left" ? (
        <>
          {person}
          {chicken}
        </>
      ) : (
        <>
          {chicken}
          {person}
        </>
      )}
    </div>
  );
}

function GuestFields({ g }: { g?: Guest }) {
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Name (English)</span>
          <input name="name" required minLength={2} maxLength={60} defaultValue={g?.name} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Name in Urdu</span>
          <input name="name_ur" maxLength={60} dir="auto" defaultValue={g?.name_ur} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">What they do (English)</span>
          <input name="role_en" maxLength={90} defaultValue={g?.role_en} placeholder="Poultry farmer from Rawalpindi" className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">What they do (Urdu)</span>
          <input name="role_ur" maxLength={90} dir="auto" defaultValue={g?.role_ur} className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Why they are well known (English)</span>
          <input name="fame_en" maxLength={200} defaultValue={g?.fame_en} placeholder="runs the largest farm in the area" className={input} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Why they are well known (Urdu)</span>
          <input name="fame_ur" maxLength={200} dir="auto" defaultValue={g?.fame_ur} className={input} />
        </label>
      </div>
      <label className="mt-3 block">
        <span className="mb-1 block text-sm font-medium">Photo link (must start with https://)</span>
        <input name="photo_url" required maxLength={400} defaultValue={g?.photo_url} placeholder="https://" className={input} />
        <span className="mt-1 block text-xs text-zinc-500">
          A clear photo of the person standing, taken by you or given to you by them.
        </span>
      </label>
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-medium">Which rate videos (tick none for all of them)</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {GUEST_CATEGORIES.map((c) => (
            <label key={c.key} className="flex items-center gap-2">
              <input type="checkbox" name="categories" value={c.key} defaultChecked={g?.categories.includes(c.key)} />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Where they stand</span>
          <select name="side" defaultValue={g?.side ?? "right"} className={input}>
            <option value="right">{SIDE_LABEL.right}</option>
            <option value="left">{SIDE_LABEL.left}</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Order (smaller comes first)</span>
          <input name="sort_order" type="number" min={0} max={999} defaultValue={g?.sort_order ?? 10} className={input} />
        </label>
      </div>
      <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
        <label className="flex items-start gap-2 text-sm font-medium text-amber-900">
          <input type="checkbox" name="consent_given" defaultChecked={g?.consent_given} className="mt-1" />
          <span>
            This person has given me permission to use their name and photo in MurgiRates videos.
          </span>
        </label>
        <input
          name="consent_note"
          maxLength={300}
          defaultValue={g?.consent_note}
          placeholder="How permission was given, for example: by WhatsApp on 12 Dec 2026"
          className={`${input} mt-2`}
        />
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" name="enabled" defaultChecked={g?.enabled} />
        Use this guest in videos
      </label>
    </>
  );
}

export default async function GuestsPage({ searchParams }: PageProps<"/guests">) {
  const params = await searchParams;
  const [{ ready, guests }, introSeconds] = await Promise.all([getGuests(), getGuestIntroSeconds()]);
  const saved = typeof params.saved === "string" ? params.saved : null;
  const error = typeof params.error === "string" ? params.error : null;

  if (!ready) {
    return (
      <>
        <PageTitle title="Guest people" />
        <Card title="One setup step is missing">
          <p className="text-sm text-zinc-700">
            Run the file <code className="rounded bg-zinc-100 px-1">sql/guests.sql</code> in the Supabase SQL
            Editor, then refresh this page.
          </p>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageTitle
        title="Guest people"
        hint="A real person who stands beside the chicken in a video and is introduced by name."
      />
      {saved ? <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">Saved.</p> : null}
      {error ? (
        <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">
          {ERRORS[error] ?? "Those details are not valid."} Nothing was saved.
        </p>
      ) : null}

      <div className="mb-6 max-w-3xl space-y-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p>
          <strong>Permission comes first.</strong> Only add someone who has agreed to appear. A guest cannot be
          switched on until you tick the permission box, and you should keep the message where they agreed.
        </p>
        <p>
          <strong>The photo must be yours to use.</strong> Take it yourself or ask the person to send you one. Do
          not copy a photo from Facebook, Google or a news site: that belongs to whoever took it.
        </p>
        <p>
          The studio cannot invent a realistic person. It places the photo you give it beside the chicken and cuts
          the background out, so the person appears to stand next to it.
        </p>
      </div>

      <div className="max-w-3xl space-y-6">
        <form action={saveGuestSettings}>
          <Card title="Introduction length">
            <p className="mb-3 text-sm text-zinc-600">
              How long the chicken takes to introduce the guest. This is added to the length of every video the
              guest appears in, so check the Video Rules page afterwards.
            </p>
            <div className="flex items-end gap-3">
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Seconds (2&ndash;20)</span>
                <input name="guest_intro_seconds" type="number" min={2} max={20} defaultValue={introSeconds} className={`${input} w-32`} />
              </label>
              <button className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                Save
              </button>
            </div>
          </Card>
        </form>

        {guests.length === 0 ? (
          <Empty>No guests yet. Add the first one below.</Empty>
        ) : (
          guests.map((g) => {
            const ur = buildIntro(g, "ur");
            const en = buildIntro(g, "en");
            const needed = Math.max(spokenSeconds(ur), spokenSeconds(en));
            return (
              <form key={g.id} action={saveGuest}>
                <input type="hidden" name="id" value={g.id} />
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-medium">
                        {g.name}
                        {g.name_ur ? <span className="ml-2 text-zinc-600" dir="auto">{g.name_ur}</span> : null}
                      </h2>
                      <p className="mt-1 text-xs">
                        {isUsable(g) ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-900">
                            Appearing in videos
                          </span>
                        ) : g.consent_given ? (
                          <span className="rounded-full bg-zinc-200 px-2.5 py-0.5 font-medium text-zinc-700">
                            Switched off
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-900">
                            Waiting for permission
                          </span>
                        )}
                        {g.consent_at ? (
                          <span className="ml-2 text-zinc-500">permission recorded {formatDateTime(g.consent_at)}</span>
                        ) : null}
                      </p>
                      <p className="mt-2 text-sm text-zinc-600">
                        {g.categories.length === 0
                          ? "Appears in every kind of rate video"
                          : `Appears in: ${g.categories
                              .map((c) => GUEST_CATEGORIES.find((x) => x.key === c)?.label ?? c)
                              .join(", ")}`}
                        {" · "}
                        {g.appearances} video(s) so far
                      </p>
                    </div>
                    <FramePreview guest={g} />
                  </div>

                  <div className="mt-4 rounded-lg bg-zinc-50 p-3 text-sm">
                    <div className="mb-1 font-medium text-zinc-500">What the chicken will say</div>
                    <p dir="rtl" className="text-base">{ur}</p>
                    <p className="mt-1 text-zinc-700">{en}</p>
                    {needed > introSeconds ? (
                      <p className="mt-2 text-amber-800">
                        These words take about {Math.ceil(needed)} seconds to say, more than the {introSeconds}{" "}
                        seconds set above. Shorten the reason or raise the seconds.
                      </p>
                    ) : null}
                  </div>

                  <details className="mt-4">
                    <summary className="cursor-pointer text-sm font-medium text-emerald-800">Edit this guest</summary>
                    <div className="mt-3">
                      <GuestFields g={g} />
                      <button className="mt-4 rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
                        Save changes
                      </button>
                    </div>
                  </details>
                </Card>
              </form>
            );
          })
        )}

        <form action={addGuest}>
          <Card title="Add a guest">
            <GuestFields />
            <button className="mt-4 rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
              Add guest
            </button>
          </Card>
        </form>
      </div>
    </>
  );
}
