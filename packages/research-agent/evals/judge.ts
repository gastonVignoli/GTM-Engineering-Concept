import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { ResearchBrief } from "../src/schema.js";

export const Verdict = z.object({
  actionability: z.number().int().min(1).max(5).describe("Could a rep act on the next step today without more research?"),
  specificity: z.number().int().min(1).max(5).describe("Is the email specific to this account, or could it go to anyone?"),
  faithfulness: z.number().int().min(1).max(5).describe("Is every claim supported by the tool outputs?"),
  reasoning: z.string().describe("Two sentences max"),
});
export type Verdict = z.infer<typeof Verdict>;

const RUBRIC = `You grade account research briefs written for B2B SaaS sales and CS reps.
You get the tool outputs the agent saw and the brief it wrote. Score 1-5 on each dimension.
5 = a strong rep would send/do it as is. 3 = usable with edits. 1 = wrong or unusable.
Faithfulness: penalise any claim not supported by the tool outputs, even if plausible.`;

export async function judge(brief: ResearchBrief, toolOutputs: string[], client = new Anthropic()): Promise<Verdict | undefined> {
  const res = await client.messages.parse({
    model: process.env.JUDGE_MODEL ?? "claude-opus-5-5",
    max_tokens: 2000,
    output_config: { effort: "low", format: zodOutputFormat(Verdict) },
    system: RUBRIC,
    messages: [{ role: "user", content: `<tool_outputs>\n${toolOutputs.join("\n---\n")}\n</tool_outputs>\n<brief>\n${JSON.stringify(brief, null, 2)}\n</brief>` }],
  });
  return res.parsed_output ?? undefined;
}
