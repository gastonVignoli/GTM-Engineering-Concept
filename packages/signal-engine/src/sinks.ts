import type { SalesforceClient } from "./clients/salesforce.js";
import type { PlanhatClient } from "./clients/planhat.js";
import type { AccountBrief } from "./brief.js";
import type { Route } from "./router.js";
import type { AccountSnapshot, ScoreResult } from "./types.js";
import { log } from "./lib/logger.js";

export interface ActionSink {
  deliver(a: AccountSnapshot, s: ScoreResult, brief: AccountBrief, r: Route): Promise<{ salesforceTaskId?: string; planhatTaskId?: string }>;
}

const dueDate = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export function renderBrief(b: AccountBrief) {
  return [b.headline, "", "Why now:", ...b.whyNow.map((w) => `- ${w}`), "", `Next step: ${b.recommendedAction}`, "", `Talk track: ${b.talkTrack}`, `Confidence: ${b.confidence}`].join("\n");
}

/** Writes the result where reps already work: Salesforce Account + Task, Planhat Task + note. */
export class LiveSink implements ActionSink {
  constructor(
    private sf: SalesforceClient,
    private ph?: PlanhatClient,
  ) {}

  async deliver(a: AccountSnapshot, s: ScoreResult, b: AccountBrief, r: Route) {
    const text = renderBrief(b);
    await this.sf.updateAccount(a.accountId, {
      AI_Brief__c: text.slice(0, 32_000),
      Signal_Play__c: s.play,
      Expansion_Score__c: s.expansionScore,
      Risk_Score__c: s.riskScore,
      Signals_Updated_At__c: new Date().toISOString(),
    });
    const sfTask = await this.sf.createTask({
      WhatId: a.accountId,
      OwnerId: r.ownerId,
      Subject: b.headline.slice(0, 255),
      Description: text,
      Priority: r.priority,
      ActivityDate: dueDate(r.dueInDays),
    });

    let planhatTaskId: string | undefined;
    if (this.ph && a.planhatCompanyId) {
      const t = await this.ph.createTask({ companyId: a.planhatCompanyId, title: b.headline, description: text, ownerId: a.csmId, dueDate: dueDate(r.dueInDays) });
      planhatTaskId = t._id;
      await this.ph.createNote(a.planhatCompanyId, `Signal engine: ${s.play}`, text);
    }
    return { salesforceTaskId: sfTask.id, planhatTaskId };
  }
}

/** Prints what would be written. Default when no credentials are configured. */
export class DryRunSink implements ActionSink {
  async deliver(a: AccountSnapshot, s: ScoreResult, b: AccountBrief, r: Route) {
    log.info("sink.dry_run", { accountId: a.accountId, play: s.play, route: r, brief: b });
    return {};
  }
}
