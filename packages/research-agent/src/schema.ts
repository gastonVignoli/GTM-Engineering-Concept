import { z } from "zod";

export const ResearchBrief = z.object({
  company: z.string(),
  summary: z.string().describe("3-4 sentences: who they are and where the relationship stands"),
  signals: z
    .array(z.object({ signal: z.string(), source: z.enum(["crm", "product", "web"]), evidence: z.string() }))
    .describe("Each signal must quote or paraphrase a specific tool result"),
  play: z.enum(["expansion", "churn_risk", "renewal_prep", "new_business", "nurture"]),
  recommendedNextStep: z.string(),
  outreach: z.object({
    to: z.string().describe("Name and title of the contact from the CRM"),
    subject: z.string(),
    body: z.string().describe("Under 120 words, specific, no generic flattery"),
  }),
  openQuestions: z.array(z.string()).describe("What the rep should confirm; empty if none"),
});
export type ResearchBrief = z.infer<typeof ResearchBrief>;
