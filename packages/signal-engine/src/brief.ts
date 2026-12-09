import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { AccountSnapshot, ScoreResult } from "./types.js";
import { log, metrics } from "./lib/logger.js";

export const AccountBrief = z.object({
  headline: z.string().describe("One sentence a rep can read in a Slack preview"),
  whyNow: z.array(z.string()).describe("2-4 bullets, each tied to a signal given in the input"),
  recommendedAction: z.string().describe("The single next step, concrete and owner-ready"),
  talkTrack: z.string().describe("2-3 sentences the owner could say on a call"),
  confidence: z.enum(["low", "medium", "high"]),
});
export type AccountBrief = z.infer<typeof AccountBrief>;

export interface BriefWriter {
  write(a: AccountSnapshot, s: ScoreResult): Promise<AccountBrief>;
}

const SYSTEM = `You write account briefs for B2B SaaS revenue teams (AEs and CSMs).
Use only the facts and signals given. Do not invent numbers, names, or events.
If the signals are thin, say so and set confidence to "low".
Plain business English, no hype.`;

export class ClaudeBriefWriter implements BriefWriter {
  constructor(
    private client = new Anthropic(),
    private model = process.env.BRIEF_MODEL ?? "claude-opus-5-5",
  ) {}

  async write(a: AccountSnapshot, s: ScoreResult): Promise<AccountBrief> {
    const started = Date.now();
    let response;
    try {
      response = await this.request(a, s);
    } catch (err) {
      // No credential, network down or API error: the play still goes out, with a template brief.
      metrics.inc("llm_fallback_template_total");
      log.warn("brief.llm_failed", { accountId: a.accountId, error: err instanceof Error ? err.message.slice(0, 200) : String(err) });
      return templateBrief(a, s);
    }

    metrics.inc("llm_calls_total");
    metrics.inc("llm_input_tokens_total", response.usage.input_tokens);
    metrics.inc("llm_output_tokens_total", response.usage.output_tokens);
    log.info("brief.generated", {
      accountId: a.accountId,
      model: this.model,
      ms: Date.now() - started,
      stopReason: response.stop_reason,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      metrics.inc("llm_fallback_template_total");
      return templateBrief(a, s);
    }
    return response.parsed_output;
  }

  private request(a: AccountSnapshot, s: ScoreResult) {
    return this.client.beta.messages.parse({
      model: this.model,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: zodOutputFormat(AccountBrief) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: JSON.stringify({
            play: s.play,
            account: { name: a.name, arr: a.arr, renewalDate: a.renewalDate, seats: `${a.seatsActive}/${a.seatsPurchased}` },
            signals: s.signals,
          }),
        },
      ],
    });
  }
}

/** Deterministic brief used offline and as the fallback if the LLM call fails or refuses. */
export function templateBrief(a: AccountSnapshot, s: ScoreResult): AccountBrief {
  const top = [...s.signals].sort((x, y) => Math.abs(y.weight) - Math.abs(x.weight)).slice(0, 3);
  const label = { expansion: "Expansion opportunity", churn_risk: "Churn risk", renewal_prep: "Renewal coming up", none: "No action" }[s.play];
  return {
    headline: `${label}: ${a.name}`,
    whyNow: top.map((t) => t.detail),
    recommendedAction:
      s.play === "expansion"
        ? "Book a usage review and propose a seat or tier upgrade."
        : s.play === "churn_risk"
          ? "Call the main contact this week and agree a recovery plan."
          : "Start the renewal plan: confirm stakeholders, value delivered and timeline.",
    talkTrack: `Reason for reaching out: ${top[0]?.detail ?? "a few changes on the account"}. Could we find 20 minutes this week?`,
    confidence: "low",
  };
}

export class TemplateBriefWriter implements BriefWriter {
  async write(a: AccountSnapshot, s: ScoreResult) {
    return templateBrief(a, s);
  }
}

