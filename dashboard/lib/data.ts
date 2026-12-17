import "server-only";
import { requireAuth } from "./auth";
import { queryStudio, readRates } from "./db";

// ---------- types ----------
export type Settings = {
  automationPaused: boolean;
  autoPublish: boolean;
  dailyVideoLimit: number;
  quietStart: string;
  quietEnd: string;
};

export type Job = {
  id: string;
  job_date: string;
  video_type: string;
  status: string;
  attempts: number;
  error: string | null;
  script_style: string | null;
  character: string | null;
  environment: string | null;
  scheduled_for: string | null;
  created_at: string;
};

export type Rate = {
  id: string;
  date: string;
  cat: string;
  city: string;
  unit: string;
  value: string;
  note: string | null;
  source: string;
  confirmations: number;
};

export type LogRow = {
  id: string;
  level: string;
  message: string;
  job_id: string | null;
  created_at: string;
};

export type PublishRow = {
  id: string;
  job_id: string;
  status: string;
  fb_video_id: string | null;
  fb_url: string | null;
  error: string | null;
  attempt: number;
  created_at: string;
  video_type: string | null;
  job_date: string | null;
};

export const MAX_ATTEMPTS = 3;

// "Today" always means today in Pakistan, not in the database's own time zone.
const TODAY_PK = "(now() at time zone 'Asia/Karachi')::date";

// ---------- settings ----------
export async function getSettings(): Promise<Settings> {
  await requireAuth();
  const rows = await queryStudio<{ key: string; value: unknown }>(
    "select key, value from public.studio_settings",
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const quiet = (map.get("quiet_hours") ?? {}) as { start?: string; end?: string };
  return {
    // If a value is missing, fall back to the safe choice: paused, not publishing.
    automationPaused: map.get("automation_paused") !== false,
    autoPublish: map.get("auto_publish") === true,
    dailyVideoLimit: Number(map.get("daily_video_limit") ?? 10),
    quietStart: quiet.start ?? "21:00",
    quietEnd: quiet.end ?? "06:00",
  };
}

// ---------- overview ----------
export type Overview = {
  today: string;
  generatedToday: number;
  publishedToday: number;
  pending: number;
  failed: number;
  inProgress: number;
  statusCounts: { status: string; n: number }[];
  ratesToday: { cat: string; n: number }[];
  recentLogs: LogRow[];
};

export async function getOverview(): Promise<Overview> {
  await requireAuth();
  const [day, jobs, published, counts, rates, logs] = await Promise.all([
    queryStudio<{ d: string }>(`select to_char(${TODAY_PK}, 'YYYY-MM-DD') as d`),
    queryStudio<{ status: string; n: number }>(
      `select status, count(*)::int as n from public.studio_jobs
       where job_date = ${TODAY_PK} group by status`,
    ),
    queryStudio<{ n: number }>(
      `select count(*)::int as n from public.studio_publish_log
       where status = 'published'
         and (created_at at time zone 'Asia/Karachi')::date = ${TODAY_PK}`,
    ),
    queryStudio<{ status: string; n: number }>(
      `select status, count(*)::int as n from public.studio_jobs
       where status in ('pending','failed') group by status`,
    ),
    readRates<{ cat: string; n: number }>(
      `select cat, count(*)::int as n from public.studio_rates
       where date = ${TODAY_PK} group by cat order by cat`,
    ),
    queryStudio<LogRow>(
      `select id::text, level, message, job_id::text, created_at::text
       from public.studio_logs order by created_at desc limit 6`,
    ),
  ]);
  const active = ["scripting", "voicing", "rendering", "publishing"];
  const countOf = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  return {
    today: day[0].d,
    generatedToday: jobs
      .filter((j) => ["ready", "publishing", "published"].includes(j.status))
      .reduce((sum, j) => sum + j.n, 0),
    publishedToday: published[0]?.n ?? 0,
    pending: countOf("pending"),
    failed: countOf("failed"),
    inProgress: jobs.filter((j) => active.includes(j.status)).reduce((s, j) => s + j.n, 0),
    statusCounts: jobs,
    ratesToday: rates,
    recentLogs: logs,
  };
}

// ---------- rates ----------
export async function getTodayPakistan(): Promise<string> {
  await requireAuth();
  const rows = await queryStudio<{ d: string }>(
    `select to_char(${TODAY_PK}, 'YYYY-MM-DD') as d`,
  );
  return rows[0].d;
}

export async function getRates(date: string): Promise<Rate[]> {
  await requireAuth();
  return readRates<Rate>(
    `select id::text, to_char(date, 'YYYY-MM-DD') as date, cat, city, unit,
            value::text as value, note, source, confirmations
     from public.studio_rates
     where date = $1
     order by cat, city
     limit 1000`,
    [date],
  );
}

// ---------- jobs ----------
export async function getJobs(status?: string): Promise<Job[]> {
  await requireAuth();
  return queryStudio<Job>(
    `select id::text, to_char(job_date, 'YYYY-MM-DD') as job_date, video_type, status,
            attempts, error, script_style, character, environment,
            scheduled_for::text, created_at::text
     from public.studio_jobs
     where ($1::text is null or status = $1)
     order by created_at desc
     limit 100`,
    [status ?? null],
  );
}

// ---------- publishing ----------
export async function getPublished(): Promise<PublishRow[]> {
  await requireAuth();
  return queryStudio<PublishRow>(
    `select p.id::text, p.job_id::text, p.status, p.fb_video_id, p.fb_url, p.error,
            p.attempt, p.created_at::text, j.video_type,
            to_char(j.job_date, 'YYYY-MM-DD') as job_date
     from public.studio_publish_log p
     left join public.studio_jobs j on j.id = p.job_id
     order by p.created_at desc
     limit 100`,
  );
}

// ---------- logs ----------
export async function getLogs(): Promise<LogRow[]> {
  await requireAuth();
  return queryStudio<LogRow>(
    `select id::text, level, message, job_id::text, created_at::text
     from public.studio_logs order by created_at desc limit 200`,
  );
}
