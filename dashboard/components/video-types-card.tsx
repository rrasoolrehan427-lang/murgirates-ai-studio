import { saveVideoTypes } from "@/app/video-type-actions";
import { Card } from "@/components/ui";
import type { PlatformInfo } from "@/lib/video-types";
import {
  MAX_TAGS_PER_TYPE,
  TYPE_PLATFORMS,
  VIDEO_TYPES,
  tagLimit,
  type TypeRule,
} from "@/lib/video-types-math";

// "Where each video type is posted": one row per video type, a tick box per platform,
// and the type's own hashtags. Shown at the top of the Video Rules page.
export function VideoTypesCard({
  rules,
  saved,
  platforms,
}: {
  rules: Record<string, TypeRule>;
  saved: boolean;
  platforms: Record<string, PlatformInfo>;
}) {
  return (
    <form action={saveVideoTypes} id="types" className="mb-6 scroll-mt-4">
      <Card>
        <h2 className="text-lg font-semibold">Where each video type is posted</h2>
        <p className="mt-1 mb-4 text-sm text-zinc-600">
          Tick the platforms each video type goes to, and type its own hashtags. Changes count from
          the next video. A platform switched off on the Keywords &amp; Platforms page gets nothing,
          whatever is ticked here.
          {saved ? "" : " Nothing is saved yet, so today every type goes to every platform."}
        </p>

        <p className="mb-2 text-xs text-zinc-500 sm:hidden">
          Swipe the table sideways to see every platform and the tags.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left align-bottom">
                <th className="py-2 pr-3 font-medium">Video type</th>
                {TYPE_PLATFORMS.map(({ platform, label }) => {
                  const info = platforms[platform];
                  return (
                    <th key={platform} className="px-2 py-2 text-center font-medium">
                      {label}
                      {info && !info.enabled ? (
                        <span className="block text-xs font-normal text-red-700">OFF on Platforms page</span>
                      ) : null}
                      {info ? (
                        <span className="block text-xs font-normal text-zinc-500">
                          up to {tagLimit(platform, info.maxHashtags)} hashtags
                        </span>
                      ) : null}
                    </th>
                  );
                })}
                <th className="py-2 pl-3 font-medium">Tags for this type</th>
              </tr>
            </thead>
            <tbody>
              {VIDEO_TYPES.map(({ type, label, longVideo, example }) => {
                const rule = rules[type];
                const cut = TYPE_PLATFORMS.filter(({ platform }) => {
                  const info = platforms[platform];
                  return (
                    rule[platform] &&
                    info?.enabled &&
                    (platform !== "youtube" || longVideo) &&
                    rule.tags.length > tagLimit(platform, info.maxHashtags)
                  );
                }).map(({ platform, label: name }) => `${name} uses the first ${tagLimit(platform, platforms[platform].maxHashtags)}`);
                return (
                  <tr key={type} className="border-b border-zinc-100 align-top">
                    <td className="py-3 pr-3">
                      <div className="font-medium">{label}</div>
                      <code className="text-xs text-zinc-500">{type}</code>
                    </td>
                    {TYPE_PLATFORMS.map(({ platform, label: name }) => (
                      <td key={platform} className="px-2 py-3 text-center">
                        {platform === "youtube" && !longVideo ? (
                          <span className="text-xs text-zinc-400" title="Only farm makes a long video">
                            no long video
                          </span>
                        ) : (
                          <input
                            type="checkbox"
                            name={`${type}.${platform}`}
                            defaultChecked={rule[platform]}
                            aria-label={`${label} on ${name}`}
                            className="h-5 w-5 accent-emerald-700"
                          />
                        )}
                      </td>
                    ))}
                    <td className="py-3 pl-3">
                      <input
                        name={`${type}.tags`}
                        defaultValue={rule.tags.join(" ")}
                        dir="auto"
                        placeholder={example}
                        className="w-full min-w-[220px] rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-200"
                      />
                      {cut.length > 0 ? (
                        <span className="mt-1 block text-xs text-amber-800">
                          {rule.tags.length} tags typed: {cut.join(", ")}.
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-zinc-600">
          <li>
            Separate tags with spaces or commas. For a tag of two words, join them with _ (for example
            #مرغی_ریٹ). The # is added if you leave it out. Up to {MAX_TAGS_PER_TYPE} tags per type.
          </li>
          <li>
            These tags come first in the caption, then the tags from the Keywords page, up to each
            platform&apos;s &quot;Most hashtags&quot; (Keywords &amp; Platforms page).
          </li>
          <li>Instagram allows only 5 hashtags on a reel, so the studio never puts more there.</li>
        </ul>

        <button className="mt-4 rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800">
          Save where videos are posted
        </button>
      </Card>
    </form>
  );
}
