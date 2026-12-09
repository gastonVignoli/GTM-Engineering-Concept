/**
 * Run every fixture account (or the ids given) through the pipeline once and print the outcome.
 * `npm run replay` works offline with LLM_MODE=template, or with Claude if credentials are set.
 */
import { randomUUID } from "node:crypto";
import { buildPipeline } from "./wiring.js";

const ids = process.argv.slice(2);
const pipeline = buildPipeline();
const targets = ids.length ? ids : ["001DEMO000000001", "001DEMO000000002", "001DEMO000000003"];

for (const accountId of targets) {
  const outcome = await pipeline.handle({ eventId: randomUUID(), source: "replay", type: "manual.replay", accountId, occurredAt: new Date().toISOString() });
  console.log(accountId, outcome);
}
