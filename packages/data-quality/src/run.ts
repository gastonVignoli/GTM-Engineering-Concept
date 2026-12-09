import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseCsv, toCsv } from "./csv.js";
import { dedupe, fromRaw } from "./dedupe.js";
import { jsonProvider, waterfall } from "./enrich.js";
import { markdownReport } from "./report.js";
import { bulkUpsertAccounts } from "./salesforceBulk.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

const raw = parseCsv(read("../data/companies_raw.csv")).map(fromRaw);
const { merged, merges, edges } = dedupe(raw);
const providers = [
  jsonProvider("provider_a", JSON.parse(read("../data/enrichment/provider_a.json")), 1),
  jsonProvider("provider_b", JSON.parse(read("../data/enrichment/provider_b.json")), 2),
];
const { rows: enriched, provenance, spend } = await waterfall(merged, providers);

const out = new URL("../data/out/", import.meta.url);
mkdirSync(out, { recursive: true });
const csv = toCsv(
  enriched.map((r) => ({ Source_Record_Id__c: r.id, Name: r.name, Website: r.domain ?? "", BillingCountry: r.country ?? "", NumberOfEmployees: r.employees ?? "", Industry: r.industry ?? "" })),
);
writeFileSync(new URL("accounts_clean.csv", out), csv);
writeFileSync(new URL("merges.json", out), JSON.stringify({ merges, edges }, null, 2));
writeFileSync(new URL("provenance.json", out), JSON.stringify(provenance, null, 2));
const report = markdownReport({ raw, deduped: merged, enriched, merges, spend });
writeFileSync(new URL("report.md", out), report);
console.log(report);

if (process.argv.includes("--push-salesforce")) {
  const result = await bulkUpsertAccounts(csv);
  console.log("Salesforce bulk upsert:", result);
}
