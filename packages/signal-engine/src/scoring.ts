import type { AccountSnapshot, Play, ScoreResult, Signal } from "./types.js";

/**
 * Deterministic, explainable scoring. Every point comes with a reason a rep can read,
 * and the LLM only writes the narrative on top of it: it never decides the score.
 */
export const THRESHOLDS = { play: 40, renewalWindowDays: 120 } as const;

export function daysUntil(isoDate: string | undefined, now = new Date()): number | undefined {
  if (!isoDate) return undefined;
  const ms = Date.parse(isoDate) - now.getTime();
  return Number.isNaN(ms) ? undefined : Math.round(ms / 86_400_000);
}

/** % change between the mean of the last 4 weeks and the 4 weeks before. */
export function usageTrend(wau: number[]): number | undefined {
  if (wau.length < 8) return undefined;
  const recent = wau.slice(-4);
  const prior = wau.slice(-8, -4);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const p = mean(prior);
  if (p === 0) return undefined;
  return ((mean(recent) - p) / p) * 100;
}

export function score(a: AccountSnapshot, now = new Date()): ScoreResult {
  const signals: Signal[] = [];
  const add = (key: string, weight: number, detail: string) => signals.push({ key, weight, detail });

  // --- expansion signals ---
  const utilisation = a.seatsPurchased > 0 ? a.seatsActive / a.seatsPurchased : 0;
  if (utilisation >= 0.95) add("seat_ceiling", 30, `${Math.round(utilisation * 100)}% of seats active`);
  else if (utilisation >= 0.85) add("seat_pressure", 18, `${Math.round(utilisation * 100)}% of seats active`);

  const trend = usageTrend(a.weeklyActiveUsers);
  if (trend !== undefined && trend >= 20) add("usage_growth", 20, `WAU up ${trend.toFixed(0)}% vs prior 4 weeks`);
  if (trend !== undefined && trend <= -20) add("usage_decline", -30, `WAU down ${Math.abs(trend).toFixed(0)}% vs prior 4 weeks`);

  if (a.npsLatest !== undefined && a.npsLatest >= 50) add("promoter", 10, `NPS ${a.npsLatest}`);
  if (a.npsLatest !== undefined && a.npsLatest < 0) add("detractor", -20, `NPS ${a.npsLatest}`);

  if (a.recentIntentTopics.length > 0)
    add("intent", Math.min(15, 5 * a.recentIntentTopics.length), `Researching: ${a.recentIntentTopics.join(", ")}`);

  // --- risk signals ---
  if (a.healthScore !== undefined && a.healthScore < 4) add("low_health", -25, `Health ${a.healthScore}/10`);
  if (a.openHighPriorityTickets >= 3) add("ticket_spike", -15, `${a.openHighPriorityTickets} open high-priority tickets`);
  if (a.championLeft) add("champion_left", -30, "Main champion left the company");
  if (utilisation > 0 && utilisation < 0.4) add("shelfware", -20, `Only ${Math.round(utilisation * 100)}% of seats active`);

  const expansionScore = clamp(signals.filter((s) => s.weight > 0).reduce((t, s) => t + s.weight, 0));
  const riskScore = clamp(-signals.filter((s) => s.weight < 0).reduce((t, s) => t + s.weight, 0));
  const renewalIn = daysUntil(a.renewalDate, now);

  let play: Play = "none";
  if (riskScore >= THRESHOLDS.play && riskScore >= expansionScore) play = "churn_risk";
  else if (expansionScore >= THRESHOLDS.play) play = "expansion";
  else if (renewalIn !== undefined && renewalIn >= 0 && renewalIn <= THRESHOLDS.renewalWindowDays) play = "renewal_prep";

  if (renewalIn !== undefined && renewalIn >= 0 && renewalIn <= THRESHOLDS.renewalWindowDays)
    add("renewal_window", 0, `Renews in ${renewalIn} days`);

  return { play, expansionScore, riskScore, signals };
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
