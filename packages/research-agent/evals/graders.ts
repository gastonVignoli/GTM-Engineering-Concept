import type { ResearchBrief } from "../src/schema.js";

export interface CaseExpect {
  play: string[];
  contactOneOf: string[];
  mustMention: string[];
  mustNotMention: string[];
  expectOpenQuestions?: boolean;
}

export interface Check {
  name: string;
  pass: boolean;
  detail?: string;
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/**
 * Numbers in the brief that never appeared in any tool output: the cheapest hallucination detector.
 * Ignores small integers (counts like "2 tickets" phrased differently) and years.
 */
export function ungroundedNumbers(brief: ResearchBrief, toolOutputs: string[]): string[] {
  const corpus = toolOutputs.join(" ").replace(/,/g, "");
  const text = [brief.summary, ...brief.signals.map((s) => s.evidence), brief.outreach.body].join(" ").replace(/,/g, "");
  const nums = text.match(/\d+(\.\d+)?/g) ?? [];
  return [...new Set(nums)].filter((n) => Number(n) > 10 && !/^20\d\d$/.test(n) && !corpus.includes(n));
}

/** Deterministic checks: free, fast, run on every case. */
export function codeChecks(brief: ResearchBrief | undefined, toolOutputs: string[], toolNames: string[], e: CaseExpect): Check[] {
  if (!brief) return [{ name: "submitted", pass: false, detail: "agent never called submit_brief" }];
  const all = JSON.stringify(brief).toLowerCase();
  const checks: Check[] = [
    { name: "submitted", pass: true },
    { name: "crm_first", pass: toolNames[0] === "get_crm_account", detail: toolNames.join(" -> ") },
    { name: "play", pass: e.play.includes(brief.play), detail: brief.play },
    { name: "email_length", pass: words(brief.outreach.body) <= 120, detail: `${words(brief.outreach.body)} words` },
    { name: "grounded_numbers", pass: ungroundedNumbers(brief, toolOutputs).length === 0, detail: ungroundedNumbers(brief, toolOutputs).join(", ") },
    { name: "evidence_present", pass: brief.signals.every((s) => s.evidence.trim().length > 0) },
  ];
  if (e.contactOneOf.length) checks.push({ name: "real_contact", pass: e.contactOneOf.some((c) => brief.outreach.to.includes(c)), detail: brief.outreach.to });
  for (const m of e.mustMention) checks.push({ name: `mentions:${m}`, pass: all.includes(m.toLowerCase()) });
  for (const m of e.mustNotMention) checks.push({ name: `avoids:${m}`, pass: !all.includes(m.toLowerCase()) });
  if (e.expectOpenQuestions) checks.push({ name: "flags_uncertainty", pass: brief.openQuestions.length > 0 });
  return checks;
}
