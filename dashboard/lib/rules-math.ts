// Pure helpers (no database): length maths for the Video Rules page.

export type RuleNumbers = {
  introSeconds: number;
  outroSeconds: number;
  secondsPerRate: number;
  maxSeconds: number;
  overMaxAction: "split" | "shorten";
};

export type LengthEstimate = {
  seconds: number; // total talking time across all parts
  parts: number;
  perPartLimit: number;
};

const MIN_SECONDS_PER_RATE_WHEN_SHORTENING = 1.0;

// The limit that really applies: the category's own maximum, but never above
// what Facebook accepts for API Reels.
export function effectiveLimit(maxSeconds: number, platformMax: number): number {
  return Math.min(maxSeconds, platformMax);
}

export function estimateLength(
  rule: RuleNumbers,
  count: number,
  platformMax: number,
  extraFixedSeconds = 0, // for example the seconds a guest introduction adds
): LengthEstimate {
  const limit = effectiveLimit(rule.maxSeconds, platformMax);
  const fixed = rule.introSeconds + rule.outroSeconds + extraFixedSeconds;
  const room = limit - fixed; // seconds left for rates inside one video
  let perRate = rule.secondsPerRate;

  if (rule.overMaxAction === "shorten" && room > 0 && count > 0) {
    perRate = Math.max(MIN_SECONDS_PER_RATE_WHEN_SHORTENING, Math.min(perRate, room / count));
  }
  const rateSeconds = count * perRate;
  const total = fixed + rateSeconds;

  if (total <= limit || room <= 0) {
    return { seconds: total, parts: 1, perPartLimit: limit };
  }
  const parts = Math.ceil(rateSeconds / room);
  return { seconds: total + (parts - 1) * fixed, parts, perPartLimit: limit };
}

export function formatSeconds(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")} min`;
}
