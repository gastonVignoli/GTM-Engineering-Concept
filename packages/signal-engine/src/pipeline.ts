import { templateBrief, type BriefWriter } from "./brief.js";
import { checkBrief } from "./quality.js";
import type { ContextSource } from "./context.js";
import type { ActionSink } from "./sinks.js";
import { IdempotencyCache } from "./lib/idempotency.js";
import { log, metrics } from "./lib/logger.js";
import { route } from "./router.js";
import { score } from "./scoring.js";
import type { InboundEvent } from "./types.js";

export type Outcome =
  | { status: "duplicate" }
  | { status: "no_action"; expansionScore: number; riskScore: number }
  | { status: "actioned"; play: string; salesforceTaskId?: string; planhatTaskId?: string };

/** event -> load context -> score -> (if a play) brief -> route -> write back. */
export class SignalPipeline {
  private seen = new IdempotencyCache();

  constructor(
    private context: ContextSource,
    private briefs: BriefWriter,
    private sink: ActionSink,
  ) {}

  async handle(evt: InboundEvent): Promise<Outcome> {
    const l = log.child({ eventId: evt.eventId, accountId: evt.accountId, source: evt.source });
    if (!this.seen.firstTime(evt.eventId)) {
      metrics.inc("events_duplicate_total");
      return { status: "duplicate" };
    }
    metrics.inc("events_received_total");

    const account = await this.context.load(evt.accountId);
    const result = score(account);
    l.info("signals.scored", { play: result.play, expansion: result.expansionScore, risk: result.riskScore, signals: result.signals.map((s) => s.key) });

    const r = route(result.play, account);
    if (!r) {
      metrics.inc("events_no_action_total");
      return { status: "no_action", expansionScore: result.expansionScore, riskScore: result.riskScore };
    }

    let brief = await this.briefs.write(account, result);
    let quality = checkBrief(brief, account, result);
    l.info("brief.checked", { passed: quality.passed, summary: quality.summary });
    if (!quality.passed) {
      // Guardrail: a brief that fails the check never reaches the rep. The template is built from the signals, so it passes.
      metrics.inc("briefs_failed_quality_total");
      const failedSummary = quality.summary;
      brief = templateBrief(account, result);
      quality = checkBrief(brief, account, result);
      quality = { ...quality, summary: `AI brief blocked (${failedSummary.replace(/^Failed /, "failed ")}). Template used instead.`.slice(0, 255) };
    }
    const ids = await this.sink.deliver(account, result, brief, r, quality);
    metrics.inc(`plays_${result.play}_total`);
    l.info("play.actioned", { play: result.play, ownerId: r.ownerId, ...ids });
    return { status: "actioned", play: result.play, ...ids };
  }
}
