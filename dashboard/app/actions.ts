"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { checkPassword, endSession, requireAuth, startSession } from "@/lib/auth";
import { queryStudio } from "@/lib/db";
import { MAX_ATTEMPTS } from "@/lib/data";

export type LoginState = { error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

async function logEvent(level: string, message: string, jobId?: string) {
  await queryStudio(
    "insert into public.studio_logs (level, message, job_id) values ($1, $2, $3)",
    [level, message, jobId ?? null],
  );
}

async function setSetting(key: string, value: unknown) {
  await queryStudio(
    `insert into public.studio_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = excluded.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
}

export async function loginAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const password = String(formData.get("password") ?? "");
  if (!checkPassword(password)) {
    // A short wait makes guessing passwords slow.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return { error: "Wrong password." };
  }
  await startSession();
  redirect("/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function pauseAutomation() {
  await requireAuth();
  await setSetting("automation_paused", true);
  await logEvent("warn", "Automation paused from the dashboard");
  revalidatePath("/", "layout");
}

export async function saveSettings(formData: FormData) {
  await requireAuth();

  const limit = Number(formData.get("daily_video_limit"));
  const start = String(formData.get("quiet_start") ?? "");
  const end = String(formData.get("quiet_end") ?? "");
  if (!Number.isInteger(limit) || limit < 1 || limit > 20 || !TIME.test(start) || !TIME.test(end)) {
    redirect("/settings?error=1");
  }

  await setSetting("automation_paused", formData.get("automation_paused") === "on");
  await setSetting("auto_publish", formData.get("auto_publish") === "on");
  await setSetting("daily_video_limit", limit);
  await setSetting("quiet_hours", { start, end });
  await logEvent("info", "Settings saved from the dashboard");

  revalidatePath("/", "layout");
  redirect("/settings?saved=1");
}

export async function retryJob(formData: FormData) {
  await requireAuth();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;

  const rows = await queryStudio<{ id: string }>(
    `update public.studio_jobs
        set status = 'pending', error = null, updated_at = now()
      where id = $1 and status = 'failed' and attempts < $2
      returning id::text`,
    [id, MAX_ATTEMPTS],
  );
  if (rows.length > 0) {
    await logEvent("info", "Failed job set back to pending from the dashboard", id);
  }
  revalidatePath("/queue");
  revalidatePath("/");
}
