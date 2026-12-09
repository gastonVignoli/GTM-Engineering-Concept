import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { ResearchBrief } from "./schema.js";

const CRM = JSON.parse(readFileSync(new URL("../fixtures/crm.json", import.meta.url), "utf8")) as Record<string, Record<string, unknown>>;

const SYSTEM = `You are an account research agent for a B2B SaaS revenue team.
Goal: give the account owner a brief they can act on in two minutes, plus a first outreach email.

How to work:
1. Call get_crm_account first. Then get_product_signals if the company is a customer.
2. Use web_search only for public context that changes the recommendation (funding, hiring, leadership changes, launches). Two or three searches are usually enough.
3. Finish by calling submit_brief exactly once.

Rules:
- Every signal must point to evidence from a tool result. Never invent numbers, people, or events.
- Address the outreach to a contact that exists in the CRM data.
- If the data is thin or conflicting, say so in openQuestions instead of guessing.`;

export interface RunTrace {
  brief: ResearchBrief | undefined;
  toolCalls: { name: string; input: unknown }[];
  toolOutputs: string[];
  usage: { inputTokens: number; outputTokens: number };
  ms: number;
  stopReason: string | null;
}

export async function research(domain: string, opts: { web?: boolean; model?: string; client?: Anthropic } = {}): Promise<RunTrace> {
  const client = opts.client ?? new Anthropic();
  const trace: RunTrace = { brief: undefined, toolCalls: [], toolOutputs: [], usage: { inputTokens: 0, outputTokens: 0 }, ms: 0, stopReason: null };
  const record = (name: string, input: unknown, output: string) => {
    trace.toolCalls.push({ name, input });
    trace.toolOutputs.push(output);
    return output;
  };

  const getCrmAccount = betaZodTool({
    name: "get_crm_account",
    description: "Look up the account, contacts and recent activity in the CRM by company domain.",
    inputSchema: z.object({ domain: z.string().describe("Company domain, e.g. acme.com") }),
    run: async ({ domain: d }) => {
      const r = CRM[d];
      return record("get_crm_account", { domain: d }, r ? JSON.stringify({ account: r.account, contacts: r.contacts, recentActivity: r.recentActivity }) : `No CRM record for ${d}`);
    },
  });

  const getProductSignals = betaZodTool({
    name: "get_product_signals",
    description: "Product usage and customer health signals from the customer platform (customers only).",
    inputSchema: z.object({ domain: z.string() }),
    run: async ({ domain: d }) => {
      const s = CRM[d]?.productSignals;
      return record("get_product_signals", { domain: d }, s ? JSON.stringify(s) : `No product data for ${d} (not a customer)`);
    },
  });

  const submitBrief = betaZodTool({
    name: "submit_brief",
    description: "Submit the final research brief. Call once, at the end.",
    inputSchema: ResearchBrief,
    run: async (brief) => {
      trace.brief = brief;
      trace.toolCalls.push({ name: "submit_brief", input: brief });
      return "Brief saved.";
    },
  });

  const tools = [getCrmAccount, getProductSignals, submitBrief, ...(opts.web === false ? [] : [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 3 }])];

  const started = Date.now();
  const runner = client.beta.messages.toolRunner({
    model: opts.model ?? process.env.AGENT_MODEL ?? "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium" },
    max_iterations: 10,
    system: SYSTEM,
    tools,
    messages: [{ role: "user", content: `Research the account with domain ${domain} and submit a brief.` }],
  });

  for await (const message of runner) {
    trace.usage.inputTokens += message.usage.input_tokens;
    trace.usage.outputTokens += message.usage.output_tokens;
    trace.stopReason = message.stop_reason;
  }
  trace.ms = Date.now() - started;
  return trace;
}
