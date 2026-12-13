import "server-only";
import { requireAuth } from "./auth";
import { queryStudio } from "./db";
import type { AudienceRow, VideoStat } from "./insights-math";

export type Proposal = {
  id: string;
  title: string;
  area: string;
  summary: string;
  reason: string;
  proposed_by: string;
  status: string;
  decision_note: string;
  decided_at: string | null;
  created_at: string;
};

function isMissingTable(error: unknown): boolean {
  return (error as { code?: string }).code === "42P01";
}

export async function getInsights(): Promise<{ ready: boolean; videos: VideoStat[]; audience: AudienceRow[] }> {
  await requireAuth();
  try {
    const videos = await queryStudio<VideoStat>(
      `select id::text, title, category, rate_category, posted_at::text, length_seconds, keywords,
              views, watch_seconds::float8 as watch_seconds, likes, comments, shares,
              earnings_usd::float8 as earnings_usd, source
       from public.studio_video_stats order by posted_at desc limit 500`,
    );
    const audience = await queryStudio<AudienceRow>(
      "select dimension, label, views from public.studio_audience_stats order by views desc",
    );
    return { ready: true, videos, audience };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, videos: [], audience: [] };
    throw error;
  }
}

export async function getProposals(): Promise<{ ready: boolean; proposals: Proposal[] }> {
  await requireAuth();
  try {
    const proposals = await queryStudio<Proposal>(
      `select id::text, title, area, summary, reason, proposed_by, status, decision_note,
              decided_at::text, created_at::text
       from public.studio_proposals
       order by (status = 'pending') desc, coalesce(decided_at, created_at) desc limit 200`,
    );
    return { ready: true, proposals };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, proposals: [] };
    throw error;
  }
}

export async function countPendingProposals(): Promise<number> {
  try {
    const rows = await queryStudio<{ n: number }>(
      "select count(*)::int as n from public.studio_proposals where status = 'pending'",
    );
    return rows[0]?.n ?? 0;
  } catch {
    return 0;
  }
}
