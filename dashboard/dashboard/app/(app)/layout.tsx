import { logoutAction } from "@/app/actions";
import { Nav } from "@/components/nav";
import { getSettings } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  const running = !settings.automationPaused;
  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-zinc-200 bg-white p-4 md:min-h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="mb-4 flex items-center justify-between md:mb-6 md:block">
          <div>
            <div className="text-lg font-semibold text-emerald-800">MurgiRates</div>
            <div className="text-xs text-zinc-500">AI Studio</div>
          </div>
          <form action={logoutAction} className="md:mt-6">
            <button className="text-xs text-zinc-500 underline hover:text-zinc-800">
              Sign out
            </button>
          </form>
        </div>
        <Nav />
      </aside>
      <div className="min-w-0 flex-1">
        <div
          className={`px-6 py-2 text-sm font-medium ${
            running ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"
          }`}
        >
          {running
            ? `Automation is running · auto-publish ${settings.autoPublish ? "ON" : "OFF"}`
            : "Automation is PAUSED — nothing will be made or posted"}
        </div>
        <main className="mx-auto max-w-6xl p-6">{children}</main>
      </div>
    </div>
  );
}
