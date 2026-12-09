import type { Company } from "./dedupe.js";

const FIELDS = ["domain", "country", "employees", "industry", "owner"] as const;

export function fillRates(rows: Company[]) {
  return Object.fromEntries(FIELDS.map((f) => [f, rows.length ? Math.round((rows.filter((r) => r[f] !== undefined).length / rows.length) * 100) : 0]));
}

export function markdownReport(input: { raw: Company[]; deduped: Company[]; enriched: Company[]; merges: { survivor: string; merged: string[] }[]; spend: Record<string, number> }) {
  const before = fillRates(input.raw);
  const mid = fillRates(input.deduped);
  const after = fillRates(input.enriched);
  const lines = [
    "# Data quality run",
    "",
    `Records: ${input.raw.length} -> ${input.deduped.length} after dedupe (${input.raw.length - input.deduped.length} duplicates merged in ${input.merges.length} clusters)`,
    "",
    "| Field | Raw | After dedupe | After enrichment |",
    "|---|---|---|---|",
    ...FIELDS.map((f) => `| ${f} | ${before[f]}% | ${mid[f]}% | ${after[f]}% |`),
    "",
    `Enrichment spend (credits): ${Object.entries(input.spend).map(([k, v]) => `${k}=${v}`).join(", ") || "none"}`,
    "",
    "## Merges",
    ...input.merges.map((m) => `- ${m.survivor} <- ${m.merged.filter((x) => x !== m.survivor).join(", ")}`),
  ];
  return lines.join("\n") + "\n";
}
