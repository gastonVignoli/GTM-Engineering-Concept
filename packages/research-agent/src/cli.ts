import "./credentials.js";
import { research } from "./agent.js";

const domain = process.argv[2];
if (!domain) {
  console.error("usage: npm run agent:research -- <domain> [--no-web]");
  process.exit(1);
}
const trace = await research(domain, { web: !process.argv.includes("--no-web") });
console.log(JSON.stringify(trace.brief, null, 2));
console.error(`\n${trace.toolCalls.map((t) => t.name).join(" -> ")} | ${trace.usage.inputTokens} in / ${trace.usage.outputTokens} out tokens | ${(trace.ms / 1000).toFixed(1)}s | stop=${trace.stopReason}`);
