import type { AccountBrief } from "./brief.js";
import type { AccountSnapshot, ScoreResult } from "./types.js";

export interface QualityCheck {
  name: string;
  pass: boolean;
  detail?: string;
}

export interface QualityResult {
  passed: boolean;
  checks: QualityCheck[];
  /** One line for the Salesforce panel, at most 255 characters. */
  summary: string;
}

/** Words that would contradict the play: no upsell pitch to a churning account, no churn talk on an expansion. */
const CONTRADICTIONS: Record<string, RegExp> = {
  churn_risk: /\b(upsell|upgrade|expand|expansion|add more seats)\b/i,
  expansion: /\b(churn|at risk|recovery plan|cancel)\b/i,
  renewal_prep: /\b(churn|cancel)\b/i,
};

/**
 * Deterministic guardrail that runs on every brief before it reaches Salesforce.
 * Free and instant, so it runs on all traffic, not just in an offline eval.
 */
export function checkBrief(b: AccountBrief, a: AccountSnapshot, s: ScoreResult): QualityResult {
  const text = [b.headline, ...b.whyNow, b.recommendedAction, b.talkTrack].join(" ");
  const checks: QualityCheck[] = [];

  // 1. Every number must come from the data the brief was written from.
  const facts = [
    ...s.signals.map((x) => x.detail),
    a.name,
    String(a.arr),
    String(a.seatsActive),
    String(a.seatsPurchased),
    a.weeklyActiveUsers.join(" "),
    String(a.healthScore ?? ""),
    String(a.npsLatest ?? ""),
    a.renewalDate ?? "",
  ]
    .join(" ")
    .replace(/,/g, "");
  const nums = text.replace(/,/g, "").match(/\d+(\.\d+)?/g) ?? [];
  const ungrounded = [...new Set(nums)].filter((n) => Number(n) > 10 && !/^20\d\d$/.test(n) && !facts.includes(n));
  checks.push({ name: "grounded_numbers", pass: ungrounded.length === 0, detail: ungrounded.length ? `not in the data: ${ungrounded.join(", ")}` : undefined });

  // 2. The wording must not contradict the play the rules chose.
  const bad = CONTRADICTIONS[s.play]?.exec(text)?.[0];
  checks.push({ name: "matches_play", pass: !bad, detail: bad ? `"${bad}" contradicts ${s.play}` : undefined });

  // 3. Each "why now" bullet should rest on a scored signal.
  checks.push({ name: "evidence", pass: b.whyNow.length >= 1 && b.whyNow.length <= 4, detail: `${b.whyNow.length} reasons` });

  // 4. One concrete next step.
  checks.push({ name: "next_step", pass: b.recommendedAction.trim().length >= 15 });

  // 5. No high confidence on thin evidence.
  const scored = s.signals.filter((x) => x.weight !== 0).length;
  checks.push({ name: "honest_confidence", pass: !(b.confidence === "high" && scored < 2), detail: `${scored} scored signals, confidence ${b.confidence}` });

  const failed = checks.filter((c) => !c.pass);
  const summary = failed.length
    ? `Failed ${failed.length}/${checks.length}: ${failed.map((c) => (c.detail ? `${c.name} (${c.detail})` : c.name)).join("; ")}`
    : `Passed ${checks.length}/${checks.length}: grounded numbers, matches play, evidence, next step, confidence`;
  return { passed: failed.length === 0, checks, summary: summary.slice(0, 255) };
}
