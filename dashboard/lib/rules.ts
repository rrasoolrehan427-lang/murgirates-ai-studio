import "server-only";
import { requireAuth } from "./auth";
import { queryStudio, readRates } from "./db";

export type CategoryRule = {
  cat: string;
  label: string;
  enabled: boolean;
  minRates: number;
  expectedAvg: number;
  plannedTime: string;
  latestTime: string;
  recheckMinutes: number;
  introSeconds: number;
  outroSeconds: number;
  secondsPerRate: number;
  maxSeconds: number;
  overMaxAction: "split" | "shorten";
  voiceMode: "all" | "highlights";
};

export type CategoryStats = {
  days: number;
  avg: number;
  fewest: number;
  most: number;
  medianLast: string | null; // typical time the last rate arrives, Pakistan time
};

export type RuleView = {
  rule: CategoryRule;
  saved: boolean; // false = shown with starting values, not saved yet
  stats: CategoryStats | null;
  today: number;
};

export const DEFAULT_PLATFORM_MAX = 90;

const TODAY_PK = "(now() at time zone 'Asia/Karachi')::date";

type RuleRow = {
  cat: string;
  label: string;
  enabled: boolean;
  min_rates: number;
  expected_avg: number;
  planned_time: string;
  latest_time: string;
  recheck_minutes: number;
  intro_seconds: number;
  outro_seconds: number;
  seconds_per_rate: number;
  max_seconds: number;
  over_max_action: "split" | "shorten";
  voice_mode: "all" | "highlights";
};

function fromRow(r: RuleRow): CategoryRule {
  return {
    cat: r.cat,
    label: r.label,
    enabled: r.enabled,
    minRates: r.min_rates,
    expectedAvg: r.expected_avg,
    plannedTime: r.planned_time,
    latestTime: r.latest_time,
    recheckMinutes: r.recheck_minutes,
    introSeconds: r.intro_seconds,
    outroSeconds: r.outro_seconds,
    secondsPerRate: r.seconds_per_rate,
    maxSeconds: r.max_seconds,
    overMaxAction: r.over_max_action,
    voiceMode: r.voice_mode,
  };
}

// Starting values for a category that has no saved rule yet.
function starter(cat: string, stats: CategoryStats | null): CategoryRule {
  const avg = Math.max(1, Math.round(stats?.avg ?? 10));
  return {
    cat,
    label: cat.charAt(0).toUpperCase() + cat.slice(1) + " rates",
    enabled: false,
    minRates: Math.max(1, Math.floor(avg * 0.7)),
    expectedAvg: avg,
    plannedTime: "13:00",
    latestTime: "20:00",
    recheckMinutes: 10,
    introSeconds: 5,
    outroSeconds: 5,
    secondsPerRate: 1.5,
    maxSeconds: 30,
    overMaxAction: "split",
    voiceMode: "highlights",
  };
}

export async function getCategoryRules(): Promise<{
  tableReady: boolean;
  platformMax: number;
  views: RuleView[];
}> {
  await requireAuth();

  const [statsRows, todayRows, settingRows] = await Promise.all([
    readRates<{
      cat: string;
      days: number;
      avg_n: number;
      min_n: number;
      max_n: number;
      median_last: string | null;
    }>(
      `with d as (
         select cat, date, count(*)::int as n,
                max((updated_at at time zone 'Asia/Karachi')::time) as last_t
         from public.studio_rates
         where date >= ${TODAY_PK} - 30 and date < ${TODAY_PK}
         group by cat, date)
       select cat, count(*)::int as days, round(avg(n), 1)::float8 as avg_n,
              min(n)::int as min_n, max(n)::int as max_n,
              to_char((percentile_cont(0.5) within group
                       (order by extract(epoch from last_t)) * interval '1 second')::time,
                      'HH24:MI') as median_last
       from d group by cat order by cat`,
    ),
    readRates<{ cat: string; n: number }>(
      `select cat, count(*)::int as n from public.studio_rates
       where date = ${TODAY_PK} group by cat`,
    ),
    queryStudio<{ value: unknown }>(
      "select value from public.studio_settings where key = 'platform_max_seconds'",
    ),
  ]);

  const stats = new Map<string, CategoryStats>(
    statsRows.map((s) => [
      s.cat,
      { days: s.days, avg: s.avg_n, fewest: s.min_n, most: s.max_n, medianLast: s.median_last },
    ]),
  );
  const today = new Map(todayRows.map((t) => [t.cat, t.n]));
  const platformRaw = Number(settingRows[0]?.value ?? DEFAULT_PLATFORM_MAX);
  const platformMax = Number.isFinite(platformRaw) && platformRaw > 0 ? platformRaw : DEFAULT_PLATFORM_MAX;

  let saved: CategoryRule[] = [];
  let tableReady = true;
  try {
    const rows = await queryStudio<RuleRow>(
      `select cat, label, enabled, min_rates, expected_avg, planned_time, latest_time,
              recheck_minutes, intro_seconds::float8 as intro_seconds,
              outro_seconds::float8 as outro_seconds,
              seconds_per_rate::float8 as seconds_per_rate, max_seconds,
              over_max_action, voice_mode
       from public.studio_category_rules order by enabled desc, cat`,
    );
    saved = rows.map(fromRow);
  } catch (error) {
    // 42P01 = the table has not been created yet (the SQL has not been run).
    if ((error as { code?: string }).code === "42P01") tableReady = false;
    else throw error;
  }

  const savedCats = new Set(saved.map((r) => r.cat));
  // Any category that appears in the rates but has no rule yet is listed too.
  const extra = [...new Set([...stats.keys(), ...today.keys()])]
    .filter((c) => !savedCats.has(c))
    .sort();

  const views: RuleView[] = [
    ...saved.map((rule) => ({
      rule,
      saved: true,
      stats: stats.get(rule.cat) ?? null,
      today: today.get(rule.cat) ?? 0,
    })),
    ...extra.map((cat) => ({
      rule: starter(cat, stats.get(cat) ?? null),
      saved: false,
      stats: stats.get(cat) ?? null,
      today: today.get(cat) ?? 0,
    })),
  ];
  return { tableReady, platformMax, views };
}
