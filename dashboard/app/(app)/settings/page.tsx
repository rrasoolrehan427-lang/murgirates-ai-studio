import { saveSettings } from "@/app/actions";
import { Card, PageTitle } from "@/components/ui";
import { getSettings } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const params = await searchParams;
  const settings = await getSettings();
  const input =
    "rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200";

  return (
    <>
      <PageTitle
        title="System Settings"
        hint="Control whether the studio makes and posts videos."
      />

      {params.saved ? (
        <p className="mb-4 rounded-lg bg-emerald-100 px-4 py-2 text-sm text-emerald-900">
          Settings saved.
        </p>
      ) : null}
      {params.error ? (
        <p className="mb-4 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-900">
          Those values are not valid. Nothing was saved.
        </p>
      ) : null}

      <form action={saveSettings} className="max-w-xl space-y-6">
        <Card title="Automation">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              name="automation_paused"
              defaultChecked={settings.automationPaused}
              className="mt-1 h-4 w-4"
            />
            <span>
              <span className="font-medium">Pause everything</span>
              <span className="block text-sm text-zinc-600">
                When ticked, the studio makes and posts nothing. Starts ticked.
              </span>
            </span>
          </label>
          <label className="mt-4 flex items-start gap-3">
            <input
              type="checkbox"
              name="auto_publish"
              defaultChecked={settings.autoPublish}
              className="mt-1 h-4 w-4"
            />
            <span>
              <span className="font-medium">Publish to Facebook automatically</span>
              <span className="block text-sm text-zinc-600">
                When off, videos are made but wait for you. Turn on only after the test Reel.
              </span>
            </span>
          </label>
        </Card>

        <Card title="Limits">
          <label htmlFor="daily_video_limit" className="mb-1 block text-sm font-medium">
            Maximum videos per day (1–20)
          </label>
          <input
            id="daily_video_limit"
            name="daily_video_limit"
            type="number"
            min={1}
            max={20}
            defaultValue={settings.dailyVideoLimit}
            className={`${input} w-28`}
          />
          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="quiet_start" className="mb-1 block text-sm font-medium">
                Quiet hours start
              </label>
              <input
                id="quiet_start"
                name="quiet_start"
                type="time"
                defaultValue={settings.quietStart}
                className={`${input} w-full`}
              />
            </div>
            <div>
              <label htmlFor="quiet_end" className="mb-1 block text-sm font-medium">
                Quiet hours end
              </label>
              <input
                id="quiet_end"
                name="quiet_end"
                type="time"
                defaultValue={settings.quietEnd}
                className={`${input} w-full`}
              />
            </div>
          </div>
          <p className="mt-2 text-xs text-zinc-500">Times are Pakistan time.</p>
        </Card>

        <button className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
          Save settings
        </button>
      </form>
    </>
  );
}
