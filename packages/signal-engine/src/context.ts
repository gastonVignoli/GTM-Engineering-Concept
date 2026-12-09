import type { SalesforceClient } from "./clients/salesforce.js";
import type { PlanhatClient } from "./clients/planhat.js";
import { AccountSnapshot } from "./types.js";

export interface ContextSource {
  load(accountId: string): Promise<AccountSnapshot>;
}

/** Joins the Salesforce Account and the Planhat Company into one snapshot. */
export class LiveContext implements ContextSource {
  constructor(
    private sf: SalesforceClient,
    private ph?: PlanhatClient, // optional: without Planhat, scoring uses the Salesforce fields only
  ) {}

  async load(accountId: string): Promise<AccountSnapshot> {
    const acct = await this.sf.getAccount(accountId);
    if (!acct) throw new Error(`Account ${accountId} not found`);
    const co = this.ph && acct.Planhat_Company_Id__c ? await this.ph.getCompany(acct.Planhat_Company_Id__c) : undefined;
    const f = this.ph?.fieldNames() ?? { weeklyActive: "", seatsPurchased: "", seatsActive: "" };
    const custom = co?.custom ?? {};
    const wau = String(custom[f.weeklyActive] ?? "")
      .split(",")
      .map(Number)
      .filter((n) => !Number.isNaN(n));

    return AccountSnapshot.parse({
      accountId: acct.Id,
      planhatCompanyId: co?._id,
      name: acct.Name,
      domain: acct.Website?.replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
      ownerId: acct.OwnerId,
      csmId: co?.owner,
      arr: acct.ARR__c ?? 0,
      renewalDate: acct.Renewal_Date__c ?? co?.renewalDate,
      seatsPurchased: Number(custom[f.seatsPurchased] ?? 0),
      seatsActive: Number(custom[f.seatsActive] ?? 0),
      weeklyActiveUsers: wau,
      healthScore: co?.h,
      npsLatest: co?.nps,
    });
  }
}

/** Offline fixtures so the whole pipeline runs with no credentials (demos, CI, interviews). */
export class FixtureContext implements ContextSource {
  constructor(private fixtures: AccountSnapshot[]) {}
  async load(accountId: string) {
    const a = this.fixtures.find((f) => f.accountId === accountId);
    if (!a) throw new Error(`No fixture for ${accountId}`);
    return a;
  }
}
