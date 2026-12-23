"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { queryStudio } from "@/lib/db";
import {
  MAX_TAGS_PER_TYPE,
  TYPE_PLATFORMS,
  VIDEO_TYPES,
  parseTags,
  type TypeRule,
} from "@/lib/video-types-math";

// Saves the tick boxes and tags of "Where each video type is posted" (Video Rules page).
export async function saveVideoTypes(formData: FormData) {
  await requireAuth();

  const rules: Record<string, TypeRule> = {};
  for (const { type, longVideo } of VIDEO_TYPES) {
    const { tags, tooLong } = parseTags(String(formData.get(`${type}.tags`) ?? "").slice(0, 3000));
    if (tooLong !== null || tags.length > MAX_TAGS_PER_TYPE) redirect(`/rules?error=types-${type}#types`);
    const rule = { tags } as TypeRule;
    for (const { platform } of TYPE_PLATFORMS) {
      // Only farm makes a long video; the other types keep "yes" so nothing changes for them.
      rule[platform] = platform === "youtube" && !longVideo ? true : formData.get(`${type}.${platform}`) === "on";
    }
    rules[type] = rule;
  }

  await queryStudio(
    `insert into public.studio_settings (key, value) values ('video_types', $1::jsonb)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [JSON.stringify(rules)],
  );
  const summary = VIDEO_TYPES.map(({ type }) => {
    const on = TYPE_PLATFORMS.filter(({ platform }) => rules[type][platform]).map(({ platform }) => platform);
    return `${type}: ${on.join("+") || "nowhere"}`;
  }).join("; ");
  await queryStudio("insert into public.studio_logs (level, message) values ('info', $1)", [
    `Video types saved from the dashboard - ${summary}`.slice(0, 1000),
  ]);

  revalidatePath("/rules");
  redirect("/rules?saved=types#types");
}
