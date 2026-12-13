// Pure calculations for the Insights page. No database access here.

export type VideoStat = {
  id: string;
  title: string;
  category: string;
  rate_category: string | null;
  posted_at: string;
  length_seconds: number | null;
  keywords: string[];
  views: number;
  watch_seconds: number;
  likes: number;
  comments: number;
  shares: number;
  earnings_usd: number;
  source: string;
};

export type AudienceRow = { dimension: string; label: string; views: number };

export const AREA_LABEL: Record<string, string> = {
  voice: "Video voice and sound",
  environment: "Background and environment",
  character: "Chicken character",
  features: "Studio features",
  schedule: "Posting times",
  growth: "Growth and keywords",
  other: "Other",
};

export const PROPOSAL_STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for you",
  approved: "Approved",
  rejected: "Rejected",
  done: "Done",
};

export function totals(videos: VideoStat[]) {
  const views = videos.reduce((s, v) => s + v.views, 0);
  const watch = videos.reduce((s, v) => s + v.watch_seconds, 0);
  const earn = videos.reduce((s, v) => s + v.earnings_usd, 0);
  const withLen = videos.filter((v) => v.length_seconds && v.views > 0);
  // Average share of the video that people actually watch.
  const pct = withLen.length
    ? (withLen.reduce((s, v) => s + v.watch_seconds / v.views / (v.length_seconds as number), 0) /
        withLen.length) * 100
    : null;
  return { videos: videos.length, views, watchHours: watch / 3600, earn, avgWatchPercent: pct };
}

export function watchPercent(v: VideoStat): number | null {
  if (!v.length_seconds || v.views <= 0) return null;
  return Math.min(100, (v.watch_seconds / v.views / v.length_seconds) * 100);
}

export type GroupRow = { name: string; videos: number; avgViews: number; vsAverage: number; earn: number };

function group(videos: VideoStat[], keyOf: (v: VideoStat) => string[]): GroupRow[] {
  const overall = videos.length ? videos.reduce((s, v) => s + v.views, 0) / videos.length : 0;
  const map = new Map<string, { n: number; views: number; earn: number }>();
  for (const v of videos) {
    for (const k of new Set(keyOf(v).filter(Boolean))) {
      const row = map.get(k) ?? { n: 0, views: 0, earn: 0 };
      row.n += 1;
      row.views += v.views;
      row.earn += v.earnings_usd;
      map.set(k, row);
    }
  }
  return [...map.entries()]
    .map(([name, r]) => {
      const avg = r.views / r.n;
      return { name, videos: r.n, avgViews: avg, vsAverage: overall > 0 ? (avg / overall - 1) * 100 : 0, earn: r.earn };
    })
    .sort((a, b) => b.avgViews - a.avgViews);
}

export const keywordPerformance = (videos: VideoStat[]) =>
  group(videos, (v) => v.keywords.map((k) => k.replace(/^#/, "").toLowerCase()));
export const categoryPerformance = (videos: VideoStat[]) => group(videos, (v) => [v.category]);

export type Suggestion = { title: string; area: string; summary: string; reason: string };

// Plain rules, no AI: each one only fires when there is enough data to mean something.
export function buildSuggestions(videos: VideoStat[], audience: AudienceRow[]): Suggestion[] {
  const out: Suggestion[] = [];
  if (videos.length === 0) {
    out.push({
      title: "Connect Facebook insights so the studio can learn from real views",
      area: "features",
      summary: "Add automatic reading of views, watch time and earnings from the Facebook Page, so these numbers fill in by themselves.",
      reason: "There are no video numbers yet, so the studio cannot tell what works.",
    });
    return out;
  }
  const t = totals(videos);
  const overallAvg = t.views / t.videos;

  if (videos.length >= 3 && t.avgWatchPercent !== null && t.avgWatchPercent < 40) {
    out.push({
      title: "Viewers leave early: make videos shorter or the first 3 seconds stronger",
      area: "voice",
      summary:
        "Open every video with the day's most important rate spoken straight away, and trim the intro. Review the voice speed too.",
      reason: `On average people watch only ${t.avgWatchPercent.toFixed(0)}% of each video (under 40%).`,
    });
  }
  const engaged = videos.filter((v) => v.views >= 100);
  if (engaged.length >= 3) {
    const rate =
      (engaged.reduce((s, v) => s + v.likes + v.comments + v.shares, 0) / engaged.reduce((s, v) => s + v.views, 0)) * 1000;
    if (rate < 15) {
      out.push({
        title: "Few likes, comments and shares: end videos with a question",
        area: "features",
        summary: "Add a short spoken question at the end, for example asking viewers what price they got in their area.",
        reason: `Only ${rate.toFixed(1)} likes, comments and shares per 1,000 views (under 15).`,
      });
    }
  }
  for (const c of categoryPerformance(videos)) {
    if (c.videos >= 3 && c.vsAverage <= -50) {
      out.push({
        title: `Videos of type "${c.name}" get far fewer views than your others`,
        area: "growth",
        summary: `Post fewer "${c.name}" videos or change their title, script or keywords.`,
        reason: `They average ${Math.round(c.avgViews)} views, ${Math.abs(c.vsAverage).toFixed(0)}% below your overall average of ${Math.round(overallAvg)}.`,
      });
    }
  }
  const kws = keywordPerformance(videos).filter((k) => k.videos >= 3);
  for (const k of kws.filter((x) => x.vsAverage >= 50).slice(0, 2)) {
    out.push({
      title: `Use the keyword "${k.name}" more often`,
      area: "growth",
      summary: `Add "${k.name}" to more videos and to the auto-fill list.`,
      reason: `${k.videos} videos with it average ${Math.round(k.avgViews)} views, ${k.vsAverage.toFixed(0)}% above normal.`,
    });
  }
  for (const k of kws.filter((x) => x.vsAverage <= -50).slice(0, 2)) {
    out.push({
      title: `Replace the keyword "${k.name}"`,
      area: "growth",
      summary: `Stop auto-adding "${k.name}" and try a different one.`,
      reason: `${k.videos} videos with it average ${Math.round(k.avgViews)} views, ${Math.abs(k.vsAverage).toFixed(0)}% below normal.`,
    });
  }
  const countries = audience.filter((a) => a.dimension === "country");
  const cTotal = countries.reduce((s, a) => s + a.views, 0);
  const topC = [...countries].sort((a, b) => b.views - a.views)[0];
  if (topC && cTotal >= 200 && topC.views / cTotal >= 0.6) {
    out.push({
      title: `Most viewers are in ${topC.label}: match the voice and examples to them`,
      area: "voice",
      summary: `Check that the voice accent, units and city names in videos suit viewers in ${topC.label}.`,
      reason: `${Math.round((topC.views / cTotal) * 100)}% of views come from ${topC.label}.`,
    });
  }
  const devices = audience.filter((a) => a.dimension === "device");
  const dTotal = devices.reduce((s, a) => s + a.views, 0);
  const phone = devices.find((a) => /mobile|phone|android|ios/i.test(a.label));
  if (phone && dTotal >= 200 && phone.views / dTotal >= 0.8) {
    out.push({
      title: "Nearly all viewers use phones: make text bigger in the background",
      area: "environment",
      summary: "Use larger Urdu numbers and keep key text away from the top and bottom edges, where the app covers it.",
      reason: `${Math.round((phone.views / dTotal) * 100)}% of views are on phones.`,
    });
  }
  const best = [...videos].filter((v) => v.earnings_usd > 0).sort((a, b) => b.earnings_usd - a.earnings_usd)[0];
  if (best && videos.length >= 5) {
    out.push({
      title: "Make more videos like your top earner",
      area: "growth",
      summary: `Your best earner is "${best.title}". Plan more videos with the same type, length and keywords.`,
      reason: `It earned $${best.earnings_usd.toFixed(2)}, the most of ${videos.length} videos.`,
    });
  }
  return out;
}
