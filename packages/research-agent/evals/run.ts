/**
 * Eval harness: runs every case through the agent, grades with code checks + an LLM judge,
 * prints a scorecard and writes results/<timestamp>.json so runs can be compared over time.
 *
 *   npm run agent:eval                # all cases
 *   npm run agent:eval -- --no-web    # cheaper, deterministic-ish
 *   npm run agent:eval -- --no-judge  # code checks only
 *
 * Every run calls the Claude API and costs money: tokens are printed per case.
 */
import "../src/credentials.js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { research } from "../src/agent.js";
import { codeChecks, type CaseExpect } from "./graders.js";
import { judge } from "./judge.js";

const cases = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8")) as { id: string; domain: string; expect: CaseExpect }[];
const web = !process.argv.includes("--no-web");
const useJudge = !process.argv.includes("--no-judge");

const results = [];
for (const c of cases) {
  const trace = await research(c.domain, { web });
  const checks = codeChecks(trace.brief, trace.toolOutputs, trace.toolCalls.map((t) => t.name), c.expect);
  const verdict = useJudge && trace.brief ? await judge(trace.brief, trace.toolOutputs) : undefined;
  const passed = checks.filter((x) => x.pass).length;
  results.push({ id: c.id, passed, total: checks.length, checks, verdict, usage: trace.usage, ms: trace.ms, brief: trace.brief });

  const failed = checks.filter((x) => !x.pass).map((x) => `${x.name}${x.detail ? ` (${x.detail})` : ""}`);
  console.log(
    `${passed === checks.length ? "PASS" : "FAIL"}  ${c.id.padEnd(22)} ${passed}/${checks.length}` +
      (verdict ? `  judge A${verdict.actionability} S${verdict.specificity} F${verdict.faithfulness}` : "") +
      `  ${trace.usage.inputTokens + trace.usage.outputTokens} tok  ${(trace.ms / 1000).toFixed(1)}s` +
      (failed.length ? `\n      failed: ${failed.join("; ")}` : ""),
  );
}

const totalChecks = results.reduce((t, r) => t + r.total, 0);
const totalPassed = results.reduce((t, r) => t + r.passed, 0);
const judged = results.filter((r) => r.verdict);
const avg = (k: "actionability" | "specificity" | "faithfulness") => (judged.reduce((t, r) => t + (r.verdict?.[k] ?? 0), 0) / (judged.length || 1)).toFixed(2);
console.log(`\nchecks ${totalPassed}/${totalChecks} (${((totalPassed / totalChecks) * 100).toFixed(0)}%)` + (judged.length ? `  judge avg A${avg("actionability")} S${avg("specificity")} F${avg("faithfulness")}` : ""));

const dir = new URL("./results/", import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL(`${new Date().toISOString().replace(/[:.]/g, "-")}.json`, dir), JSON.stringify({ web, results }, null, 2));
