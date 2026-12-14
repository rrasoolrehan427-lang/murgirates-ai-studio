import { savePlatformLimit, saveCategoryRule } from "@/app/rules-actions";
import { Card, PageTitle } from "@/components/ui";
import { getCategoryRules, type RuleView } from "@/lib/rules";
import { estimateLength, formatSeconds } from "@/lib/rules-math";
import { getGuestSecondsByCategory } from "@/lib/guests";
import { getPlatforms } from "@/lib/custom";

export const dynamic = "force-dynamic";

const input =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-zinc-500">{hint}</span> : null}
    </label>
  );
}

function CategoryCard({ view, platformMax, guestSeconds }: { view: RuleView; platformMax: number; guestSeconds: number }) {
  const { rule, stats, today, saved } = view;
  const numbers = {
    introSeconds: rule.introSeconds,
    outroSeconds: rule.outroSeconds,
    secondsPerRate: rule.secondsPerRate,
    maxSeconds: rule.maxSeconds,
    overMaxAction: rule.overMaxAction,
  };
  const atMin = estimateLength(numbers, rule.minRates, platformMax, guestSeconds);
  const atAvg = estimateLength(numbers, rule.expectedAvg, platformMax, guestSeconds);
  const atMost = stats ? estimateLength(numbers, stats.most, platformMax, guestSeconds) : null;

  const describe = (e: ReturnType<typeof estimateLength>) =>
    e.parts > 1
      ? `${formatSeconds(e.seconds)} in ${e.parts} parts`
      : formatSeconds(e.seconds);

  const warnings: string[] = [];
  if (stats?.medianLast && stats.medianLast > rule.plannedTime) {
    warnings.push(
      `Rates usually finish arriving at about ${stats.medianLast}, after the planned time of ${rule.plannedTime}. The studio will wait and re-check every ${rule.recheckMinutes} minutes.`,
    );
  }
  if (stats?.medianLast && stats.medianLast > rule.latestTime) {
    warnings.push(
      `The latest time (${rule.latestTime}) is earlier than when the last rate usually arrives (${stats.medianLast}). Many days would be skipped.`,
    );
  }
  if (stats && rule.minRates > stats.avg) {
    warnings.push(
      `The minimum (${rule.minRates}) is higher than the 30-day average (${stats.avg}). The video would be skipped on most days.`,
    );
  }
  if (atAvg.parts > 1) {
    warnings.push(
      `At the expected average, this video is longer than the limit of ${atAvg.perPartLimit} s (Facebook limit ${platformMax} s), so it will be split into ${atAvg.parts} parts.`,
    );
  }

  return (
    <form action={saveCategoryRule} id={rule.cat} className="scroll-mt-4">
      <input type="hidden" name="cat" value={rule.cat} />
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold">{rule.label}</h2>
            <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
              {rule.cat}
            </code>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                rule.enabled && saved
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-zinc-200 text-zinc-600"
              }`}
            >
              {rule.enabled && saved ? "Videos ON" : "Videos OFF"}
            </span>
            {!saved ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                Not saved yet
              </span>
            ) : null}
          </div>
          <div className="text-sm text-zinc-600">
            Today so far:{" "}
            <span className={today >= rule.minRates ? "font-semibold text-emerald-700" : "font-semibold"}>
              {today}
            </span>{" "}
            verified rates (minimum {rule.minRates})
          </div>
        </div>

        <p className="mb-4 text-sm text-zinc-600">
          {stats
            ? `Last ${stats.days} days: average ${stats.avg} rates a day (fewest ${stats.fewest}, most ${stats.most}).${
                stats.medianLast
                  ? ` The last rate usually arrives about ${stats.medianLast} (Pakistan time, approximate).`
                  : ""
              }`
            : "No verified rates in the last 30 days."}
        </p>

        <label className="mb-4 flex items-center gap-3">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={rule.enabled}
            className="h-4 w-4"
          />
          <span className="font-medium">Make videos for this category</span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Name shown on the video">
            <input name="label" defaultValue={rule.label} maxLength={60} className={input} />
          </Field>
          <Field label="Minimum rates needed" hint="No video until this many verified rates exist.">
            <input name="min_rates" type="number" min={1} max={500} defaultValue={rule.minRates} className={input} />
          </Field>
          <Field label="Expected average rates" hint="Used for the length preview below.">
            <input name="expected_avg" type="number" min={1} max={500} defaultValue={rule.expectedAvg} className={input} />
          </Field>
          <Field label="Planned posting time" hint="Pakistan time.">
            <input name="planned_time" type="time" defaultValue={rule.plannedTime} className={input} />
          </Field>
          <Field label="Latest posting time" hint="After this, no video today. Must be after the planned time.">
            <input name="latest_time" type="time" defaultValue={rule.latestTime} className={input} />
          </Field>
          <Field label="Re-check every (minutes)" hint="While waiting for enough rates (5–60).">
            <input name="recheck_minutes" type="number" min={5} max={60} defaultValue={rule.recheckMinutes} className={input} />
          </Field>
          <Field label="Intro length (seconds)">
            <input name="intro_seconds" type="number" min={0} max={30} step={0.5} defaultValue={rule.introSeconds} className={input} />
          </Field>
          <Field label="Outro length (seconds)">
            <input name="outro_seconds" type="number" min={0} max={30} step={0.5} defaultValue={rule.outroSeconds} className={input} />
          </Field>
          <Field label="Seconds per rate" hint="More rates make a longer video.">
            <input name="seconds_per_rate" type="number" min={0.5} max={10} step={0.1} defaultValue={rule.secondsPerRate} className={input} />
          </Field>
          <Field label="Longest video (seconds)" hint="Facebook's own limit still applies.">
            <input name="max_seconds" type="number" min={5} max={600} defaultValue={rule.maxSeconds} className={input} />
          </Field>
          <Field label="If a video would be too long">
            <select name="over_max_action" defaultValue={rule.overMaxAction} className={input}>
              <option value="split">Split into Part 1, Part 2</option>
              <option value="shorten">Go faster first, then split</option>
            </select>
          </Field>
          <Field label="Voice reads" hint="All rates are always shown on screen.">
            <select name="voice_mode" defaultValue={rule.voiceMode} className={input}>
              <option value="highlights">Highlights only</option>
              <option value="all">Every city</option>
            </select>
          </Field>
        </div>

        <div className="mt-4 rounded-lg bg-zinc-50 p-3 text-sm text-zinc-700">
          <div className="font-medium">Length preview (saved values)</div>
          <div className="mt-1">
            At the minimum ({rule.minRates} rates): {describe(atMin)} · At the expected average (
            {rule.expectedAvg}): {describe(atAvg)}
            {atMost && stats ? ` · At the 30-day most (${stats.most}): ${describe(atMost)}` : ""}
          </div>
          {guestSeconds > 0 ? (
            <div className="mt-1 text-zinc-600">
              Includes {guestSeconds} seconds for introducing a guest person.
            </div>
          ) : null}
          {warnings.map((w) => (
            <div key={w} className="mt-2 rounded bg-amber-50 px-2 py-1 text-amber-900">
              {w}
            </div>
          ))}
        </div>

        <button className="mt-4 rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
          Save {rule.label}
        </button>
      </Card>
    </form>
  );
}

export default async function RulesPage({ searchParams }: PageProps<"/rules">) {
  const params = await searchParams;
  const [{ tableReady, platformMax, views }, guestSeconds, { platforms }] = await Promise.all([
    getCategoryRules(),
    getGuestSecondsByCategory(),
    getPlatforms(),
  ]);
  const enabledPlatforms = platforms.filter((p) => p.enabled);
  const saved = typeof params.saved === "string" ? params.saved : null;
  const error = typeof params.error === "string" ? params.error : null;

  return (
    <>
      <PageTitle
        title="Video Rules"
        hint="One card for each rate category. Everything here can be changed and takes effect on the next check."
      />

      {saved ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          Saved{saved !== "platform" ? ` (${saved})` : " the Facebook length limit"}.
        </p>
      ) : null}
      {error ? (
        <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">
          {error === "platform"
            ? "The length limit must be a whole number from 15 to 600. Nothing was saved."
            : `Those values are not valid${
                error !== "category" ? ` for "${error}"` : ""
              }. Check that every box is filled and the latest time is after the planned time. Nothing was saved.`}
        </p>
      ) : null}

      {!tableReady ? (
        <Card title="One setup step is missing">
          <p className="text-sm text-zinc-700">
            The rules table does not exist in Supabase yet. Run the file{" "}
            <code className="rounded bg-zinc-100 px-1">sql/category_rules.sql</code> in the Supabase
            SQL Editor, then refresh this page. The cards below show starting values only and cannot
            be saved until then.
          </p>
        </Card>
      ) : null}

      <form action={savePlatformLimit} className="mb-6 max-w-xl">
        <Card title="Facebook length limit">
          <p className="mb-3 text-sm text-zinc-600">
            Facebook&apos;s documentation says Reels posted through its API can be 3 to 90 seconds
            long. Videos are never made longer than this, whatever a category says below. Raise
            it only after the test Reel proves longer videos are accepted.
          </p>
          <div className="flex items-end gap-3">
            <Field label="Longest Reel (seconds)">
              <input
                name="platform_max_seconds"
                type="number"
                min={15}
                max={600}
                defaultValue={platformMax}
                className={`${input} w-32`}
              />
            </Field>
            <button className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
              Save limit
            </button>
          </div>
          {enabledPlatforms.length > 0 ? (
            <p className="mt-3 text-sm text-zinc-600">
              Your platforms and their own limits:{" "}
              {enabledPlatforms
                .map((p) => `${p.label}: ${p.max_seconds ? `${p.max_seconds} s` : "no limit"}`)
                .join(" · ")}
              . A long list that does not fit a short platform fits a no-limit platform like
              YouTube long videos.
            </p>
          ) : null}
        </Card>
      </form>

      <Card title="How the rules work" className="mb-6">
        <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-700">
          <li>
            At the planned time, if the category has at least the minimum number of verified rates,
            the video is made and posted.
          </li>
          <li>
            If not, the studio re-checks and posts as soon as the minimum is reached. After the
            latest time it gives up for the day and logs &quot;skipped: not enough rates&quot;.
          </li>
          <li>
            Every verified rate present when the video is made is included, so more rates make a
            longer video. One video per category per day.
          </li>
        </ul>
      </Card>

      <div className="space-y-6">
        {views.map((view) => (
          <CategoryCard key={view.rule.cat} view={view} platformMax={platformMax} guestSeconds={guestSeconds[view.rule.cat] ?? 0} />
        ))}
      </div>
    </>
  );
}
