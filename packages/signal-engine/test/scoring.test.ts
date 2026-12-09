import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { score, usageTrend } from "../src/scoring.js";
import { route } from "../src/router.js";
import { AccountSnapshot } from "../src/types.js";

const fixtures = (JSON.parse(readFileSync(new URL("../fixtures/accounts.json", import.meta.url), "utf8")) as unknown[]).map((f) => AccountSnapshot.parse(f));
const now = new Date("2026-12-07T00:00:00Z");
const [northwind, contoso, fabrikam] = fixtures as [AccountSnapshot, AccountSnapshot, AccountSnapshot];

describe("usageTrend", () => {
  it("needs 8 weeks of data", () => expect(usageTrend([1, 2, 3])).toBeUndefined());
  it("computes % change of last 4 vs prior 4 weeks", () => expect(usageTrend([10, 10, 10, 10, 15, 15, 15, 15])).toBe(50));
});

describe("score", () => {
  it("flags seat ceiling + growth as expansion", () => {
    const r = score(northwind, now);
    expect(r.play).toBe("expansion");
    expect(r.signals.map((s) => s.key)).toEqual(expect.arrayContaining(["seat_ceiling", "usage_growth", "promoter", "intent"]));
  });

  it("flags churn risk and lets risk win over expansion", () => {
    const r = score(contoso, now);
    expect(r.play).toBe("churn_risk");
    expect(r.riskScore).toBeGreaterThanOrEqual(40);
  });

  it("falls back to renewal prep inside the renewal window", () => {
    const r = score(fabrikam, now);
    expect(r.play).toBe("renewal_prep");
    expect(r.signals.find((s) => s.key === "renewal_window")?.detail).toMatch(/Renews in \d+ days/);
  });

  it("does nothing for a quiet account", () => {
    const quiet = AccountSnapshot.parse({ accountId: "x", name: "Quiet", seatsPurchased: 10, seatsActive: 6 });
    expect(score(quiet, now).play).toBe("none");
  });
});

describe("route", () => {
  it("sends expansion to the AE and risk to the CSM", () => {
    expect(route("expansion", northwind)?.ownerId).toBe(northwind.ownerId);
    expect(route("churn_risk", contoso)?.ownerId).toBe(contoso.csmId);
    expect(route("none", contoso)).toBeUndefined();
  });
});
