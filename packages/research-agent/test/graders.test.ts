import { describe, expect, it } from "vitest";
import { codeChecks, ungroundedNumbers } from "../evals/graders.js";
import type { ResearchBrief } from "../src/schema.js";

const brief: ResearchBrief = {
  company: "Northwind Analytics",
  summary: "Northwind runs 117 of 120 seats and WAU is up 34%.",
  signals: [{ signal: "Seat ceiling", source: "product", evidence: "117/120 seats active" }],
  play: "expansion",
  recommendedNextStep: "Propose forecasting add-on",
  outreach: { to: "Priya Shah, VP Customer Success", subject: "Forecasting", body: "Hi Priya, you asked about forecasting at the QBR." },
  openQuestions: [],
};
const outputs = ['{"seatsActive":117,"seatsPurchased":120,"wauTrendPct":34}'];

describe("graders", () => {
  it("passes a grounded brief", () => {
    const checks = codeChecks(brief, outputs, ["get_crm_account", "get_product_signals", "submit_brief"], {
      play: ["expansion"],
      contactOneOf: ["Priya Shah"],
      mustMention: ["forecast"],
      mustNotMention: ["churn"],
    });
    expect(checks.filter((c) => !c.pass)).toEqual([]);
  });

  it("catches invented numbers", () => {
    expect(ungroundedNumbers({ ...brief, summary: "They grew 250% and have 117 seats." }, outputs)).toEqual(["250"]);
  });

  it("fails when nothing was submitted", () => {
    expect(codeChecks(undefined, [], [], { play: [], contactOneOf: [], mustMention: [], mustNotMention: [] })[0]?.pass).toBe(false);
  });
});
