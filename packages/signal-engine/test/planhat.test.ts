import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanhatClient } from "../src/clients/planhat.js";

const client = () =>
  new PlanhatClient({ baseUrl: "https://ph.test", token: "t", fields: { seatsPurchased: "Seats Purchased", seatsActive: "Seats Active", weeklyActive: "WAU 8w" } });

function mockFetch(routes: Record<string, number>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    const path = new URL(url).pathname;
    const status = routes[path] ?? 404;
    return new Response(status === 200 ? JSON.stringify({ _id: "c1", name: "Northwind" }) : "not found", { status });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("PlanhatClient.findCompany", () => {
  it("finds the company by sourceId, as the native Salesforce integration sets it", async () => {
    const calls = mockFetch({ "/companies/srcid-001fj00002OMGqVAAX": 200 });
    const co = await client().findCompany("001fj00002OMGqVAAX", "ph_northwind");
    expect(co?._id).toBe("c1");
    expect(calls).toHaveLength(1);
  });

  it("falls back to externalId when no company has that sourceId", async () => {
    const calls = mockFetch({ "/companies/extid-ph_northwind": 200 });
    const co = await client().findCompany("001fj00002OMGqVAAX", "ph_northwind");
    expect(co?._id).toBe("c1");
    expect(calls.map((c) => new URL(c).pathname)).toEqual(["/companies/srcid-001fj00002OMGqVAAX", "/companies/extid-ph_northwind"]);
  });

  it("returns undefined when the account isn't in Planhat", async () => {
    mockFetch({});
    expect(await client().findCompany("001fj00002OMGqVAAX")).toBeUndefined();
  });
});

describe("toHtml", () => {
  it("escapes markup and keeps paragraphs and line breaks", async () => {
    const { toHtml } = await import("../src/clients/planhat.js");
    expect(toHtml("Churn risk <b>\n- WAU down\n\nNext step: call")).toBe("<p>Churn risk &lt;b&gt;<br>- WAU down</p><p>Next step: call</p>");
  });
});

describe("PlanhatClient writes", () => {
  it("sends the task fields Planhat expects", async () => {
    let body: Record<string, unknown> = {};
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ _id: "t1" }), { status: 200 });
    });
    await client().createTask({ companyId: "c1", title: "Churn risk: Contoso", description: "x", dueDate: "2026-12-11" });
    expect(body).toMatchObject({ mainType: "task", companyId: "c1", action: "Churn risk: Contoso", startTime: "2026-12-11T09:00:00.000Z" });
    expect(body).not.toHaveProperty("title");
  });
});
