import type { Company } from "./dedupe.js";

type Field = "industry" | "employees";
export interface Provider {
  name: string;
  costPerLookup: number; // credits, for the ROI view
  lookup(domain: string): Promise<Partial<Record<Field, string | number>>>;
}

export interface Provenance {
  id: string;
  field: Field;
  value: string | number;
  provider: string;
}

/**
 * Enrichment waterfall: providers run in order (cheapest / most trusted first) and we stop asking
 * as soon as every target field is filled. Existing CRM values are never overwritten.
 * Every filled value records which provider supplied it.
 */
export async function waterfall(rows: Company[], providers: Provider[], fields: Field[] = ["industry", "employees"]) {
  const provenance: Provenance[] = [];
  const spend: Record<string, number> = {};
  const out: Company[] = [];
  for (const row of rows) {
    const r = { ...row };
    for (const p of providers) {
      const missing = fields.filter((f) => r[f] === undefined);
      if (!missing.length || !r.domain) break;
      spend[p.name] = (spend[p.name] ?? 0) + p.costPerLookup;
      const found = await p.lookup(r.domain);
      for (const f of missing) {
        const v = found[f];
        if (v === undefined) continue;
        (r as Record<string, unknown>)[f] = f === "employees" ? Number(v) : v;
        provenance.push({ id: r.id, field: f, value: v, provider: p.name });
      }
    }
    out.push(r);
  }
  return { rows: out, provenance, spend };
}

/** Provider backed by a local JSON file; stands in for Clay / Apollo / Clearbit-style APIs. */
export function jsonProvider(name: string, data: Record<string, Partial<Record<Field, string | number>>>, costPerLookup = 1): Provider {
  return { name, costPerLookup, lookup: async (d) => data[d] ?? {} };
}
