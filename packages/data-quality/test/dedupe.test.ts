import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseCsv } from "../src/csv.js";
import { dedupe, fromRaw } from "../src/dedupe.js";
import { jsonProvider, waterfall } from "../src/enrich.js";
import { jaroWinkler } from "../src/match.js";
import { normalizeDomain, normalizeName } from "../src/normalize.js";

const rows = parseCsv(readFileSync(new URL("../data/companies_raw.csv", import.meta.url), "utf8")).map(fromRaw);

describe("normalize", () => {
  it("cleans domains", () => {
    expect(normalizeDomain("https://www.Acme.example/about?x=1")).toBe("acme.example");
    expect(normalizeDomain("")).toBeUndefined();
  });
  it("strips legal suffixes and punctuation", () => {
    expect(normalizeName("ACME, Inc.")).toBe("acme");
    expect(normalizeName("Tailspin Robotics K.K.")).toBe("tailspin robotics");
  });
});

describe("jaroWinkler", () => {
  it("scores near-duplicates high and unrelated names low", () => {
    expect(jaroWinkler("contoso logistics", "contoso logistic")).toBeGreaterThan(0.95);
    expect(jaroWinkler("litware", "proseware")).toBeLessThan(0.8);
  });
});

describe("dedupe", () => {
  const { merged, merges } = dedupe(rows);
  it("merges the known duplicate clusters", () => {
    const sets = merges.map((m) => [...m.merged].sort().join(","));
    expect(sets).toEqual(expect.arrayContaining(["c01,c02,c03", "c04,c05", "c06,c07", "c09,c10", "c12,c13", "c15,c16", "c18,c19"]));
    expect(merged).toHaveLength(12);
  });
  it("keeps the newest record and fills gaps from the others", () => {
    const acme = merged.find((m) => m.domain === "acme.example")!;
    expect(acme.id).toBe("c02");
    expect(acme.employees).toBe(250);
    expect(acme.owner).toBe("alex");
  });
});

describe("waterfall", () => {
  it("stops at the first provider that fills the field and never overwrites", async () => {
    const a = jsonProvider("a", { "x.example": { industry: "A-ind" } });
    const b = jsonProvider("b", { "x.example": { industry: "B-ind", employees: 10 } });
    const res = await waterfall([{ id: "1", name: "X", domain: "x.example", updatedAt: "" }], [a, b]);
    expect(res.rows[0]).toMatchObject({ industry: "A-ind", employees: 10 });
    expect(res.provenance.map((p) => `${p.field}:${p.provider}`)).toEqual(["industry:a", "employees:b"]);

    const keep = await waterfall([{ id: "2", name: "Y", domain: "x.example", industry: "CRM", employees: 5, updatedAt: "" }], [a, b]);
    expect(keep.rows[0]?.industry).toBe("CRM");
    expect(keep.spend).toEqual({});
  });
});
