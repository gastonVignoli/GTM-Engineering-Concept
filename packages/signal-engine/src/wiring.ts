import { readFileSync } from "node:fs";
import { ClaudeBriefWriter, TemplateBriefWriter, type BriefWriter } from "./brief.js";
import { PlanhatClient } from "./clients/planhat.js";
import { SalesforceClient } from "./clients/salesforce.js";
import { FixtureContext, LiveContext, type ContextSource } from "./context.js";
import { log } from "./lib/logger.js";
import { SignalPipeline } from "./pipeline.js";
import { DryRunSink, LiveSink, type ActionSink } from "./sinks.js";
import { AccountSnapshot } from "./types.js";

/**
 * Picks live or offline implementations from the environment:
 * - no Salesforce credentials -> fixtures + dry-run sink
 * - Salesforce only -> live, scored on Salesforce fields; Planhat adds usage, health and NPS
 * - LLM_MODE=template (or no Anthropic credential) -> deterministic briefs
 */
export function buildPipeline(): SignalPipeline {
  const live = Boolean(process.env.SF_CLIENT_ID);
  let context: ContextSource;
  let sink: ActionSink;
  if (live) {
    const sf = new SalesforceClient();
    const ph = process.env.PLANHAT_API_TOKEN ? new PlanhatClient() : undefined;
    context = new LiveContext(sf, ph);
    sink = process.env.DRY_RUN === "1" ? new DryRunSink() : new LiveSink(sf, ph);
  } else {
    const raw = JSON.parse(readFileSync(new URL("../fixtures/accounts.json", import.meta.url), "utf8")) as unknown[];
    context = new FixtureContext(raw.map((r) => AccountSnapshot.parse(r)));
    sink = new DryRunSink();
  }
  const briefs: BriefWriter = process.env.LLM_MODE === "template" ? new TemplateBriefWriter() : new ClaudeBriefWriter();
  log.info("pipeline.wired", { mode: live ? "live" : "fixtures", planhat: live && Boolean(process.env.PLANHAT_API_TOKEN), sink: sink.constructor.name, briefs: briefs.constructor.name });
  return new SignalPipeline(context, briefs, sink);
}
