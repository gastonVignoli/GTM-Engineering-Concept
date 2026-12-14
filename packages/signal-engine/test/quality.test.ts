import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { templateBrief, type AccountBrief } from "../src/brief.js";
import { checkBrief } from "../src/quality.js";
import { score } from "../src/scoring.js";
import { AccountSnapshot } from "../src/types.js";

const fixtures = (JSON.parse(readFileSync(new URL("../fixtures/accounts.json", import.meta.url), "utf8")) as unknown[]).map((f) => AccountSnapshot.parse(f));
const now = new Date("2026-12-07T00:00:00Z");
const [northwind, contoso] = fixtures as [AccountSnapshot, AccountSnapshot];

describe("checkBrief", () => {
  it("passes the template brief for every fixture", () => {
    for (const a of fixtures) {
      const s = score(a, now);
      expect(checkBrief(templateBrief(a, s), a, s).passed).toBe(true);
    }
  });

  it("catches a number that is not in the data", () => {
    const s = score(northwind, now);
    const b: AccountBrief = { ...templateBrief(northwind, s), whyNow: ["WAU up 47% in a month"] };
    const q = checkBrief(b, northwind, s);
    expect(q.passed).toBe(false);
    expect(q.summary).toContain("47");
  });

  it("catches an upsell pitch on a churning account", () => {
    const s = score(contoso, now);
    const b: AccountBrief = { ...templateBrief(contoso, s), recommendedAction: "Propose an upgrade to the enterprise tier." };
    const q = checkBrief(b, contoso, s);
    expect(q.checks.find((c) => c.name === "matches_play")?.pass).toBe(false);
  });

  it("rejects high confidence on thin evidence", () => {
    const thin = AccountSnapshot.parse({ accountId: "001X", name: "Thin Co", renewalDate: "2027-01-20" });
    const s = score(thin, now);
    const b: AccountBrief = { ...templateBrief(thin, s), confidence: "high" };
    expect(checkBrief(b, thin, s).checks.find((c) => c.name === "honest_confidence")?.pass).toBe(false);
  });

  it("keeps the summary within a Salesforce text field", () => {
    const s = score(northwind, now);
    const b: AccountBrief = { ...templateBrief(northwind, s), whyNow: Array.from({ length: 6 }, (_, i) => `metric ${1000 + i}`) };
    expect(checkBrief(b, northwind, s).summary.length).toBeLessThanOrEqual(255);
  });
});
