import { z } from "zod";

/** Normalised view of an account, merged from Salesforce (commercial) and Planhat (product/CS). */
export const AccountSnapshot = z.object({
  accountId: z.string(), // Salesforce Account Id
  planhatCompanyId: z.string().optional(),
  name: z.string(),
  domain: z.string().optional(),
  ownerId: z.string().optional(), // AE (Salesforce User)
  csmId: z.string().optional(), // CSM (Planhat user / Salesforce User)
  arr: z.number().nonnegative().default(0),
  renewalDate: z.string().optional(), // ISO date
  seatsPurchased: z.number().int().nonnegative().default(0),
  seatsActive: z.number().int().nonnegative().default(0),
  /** Weekly active users, oldest to newest, last 8 weeks. */
  weeklyActiveUsers: z.array(z.number().nonnegative()).default([]),
  healthScore: z.number().min(0).max(10).optional(),
  npsLatest: z.number().min(-100).max(100).optional(),
  openHighPriorityTickets: z.number().int().nonnegative().default(0),
  championLeft: z.boolean().default(false),
  recentIntentTopics: z.array(z.string()).default([]),
});
export type AccountSnapshot = z.infer<typeof AccountSnapshot>;

export type Play = "expansion" | "churn_risk" | "renewal_prep" | "none";

export interface Signal {
  key: string;
  weight: number; // positive = expansion, negative = risk
  detail: string;
}

export interface ScoreResult {
  play: Play;
  expansionScore: number; // 0..100
  riskScore: number; // 0..100
  signals: Signal[];
}

/** Inbound event, normalised from Salesforce CDC / Platform Event or a Planhat webhook. */
export const InboundEvent = z.object({
  eventId: z.string(),
  source: z.enum(["salesforce", "planhat", "replay"]),
  type: z.string(), // e.g. "Account.updated", "usage.weekly", "nps.response"
  accountId: z.string(),
  occurredAt: z.string(),
});
export type InboundEvent = z.infer<typeof InboundEvent>;
