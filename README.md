# GTM Engineering Portfolio

Three small, production-minded builds that show how I'd work as a GTM engineer: AI agents and integrations that revenue teams use every day, with the logging, tests and evals that let other people trust and maintain them.

| # | Project | What it does | Stack | What it shows |
|---|---|---|---|---|
| 1 | [Signal engine](packages/signal-engine) + [Salesforce app](salesforce) | Turns Planhat changes into a scored, explained play (expansion, churn risk, renewal prep), routes it to the right owner and writes it back to Salesforce and Planhat | TypeScript, Salesforce (Apex, Platform Events, LWC, SFDX), Planhat API, Claude | Integrations (webhooks, HMAC, retries, rate limits, idempotency), Salesforce code and declarative work, "Planhat on Planhat" |
| 2 | [Account research agent + evals](packages/research-agent) | Agent that researches an account (CRM, product usage, web) and writes a brief plus a first email, scored by an eval harness | TypeScript, Claude tool use, web search | Applied AI engineering: agents, structured output, evals, cost and latency tracking |
| 3 | [Data quality pipeline](packages/data-quality) + [n8n waterfall](n8n) | Dedupes companies, runs an enrichment waterfall with provenance, reports fill rates, and upserts back to Salesforce through the Bulk API | TypeScript, SQL, n8n, Salesforce Bulk API 2.0 | Data quality: dedupe, enrichment waterfalls, reverse ETL |

Architecture and design notes: [docs/architecture.md](docs/architecture.md). What I'd build first at Planhat: [docs/first-90-days.md](docs/first-90-days.md).

## Results (sample data)

| Project | Number |
|---|---|
| Data quality | 20 records -> 12 after dedupe (7 clusters). Industry fill rate 55% -> 100%, employees 60% -> 100%, spending 7 enrichment credits |
| Signal engine | 3 of 3 demo accounts routed to the right play and owner. Unit tests cover scoring, routing, retries, signatures and idempotency |
| Salesforce app | Deployed to a Developer Edition org with 5 of 5 Apex tests passing. The trigger is bulk-safe (0 SOQL queries) and only publishes an event when a watched field changes, so re-running the seed sends nothing |
| Research agent | Scorecard from `npm run agent:eval`: _add after first run_ |

## Run it

Everything runs offline first, with fixtures and no credentials, so a reviewer can try it in a minute.

```bash
npm install
npm test                                              # all unit tests
LLM_MODE=template npm run replay -w @gtm/signal-engine   # signal engine, no API keys needed
npm run dq:run                                        # data quality pipeline + report
```

With Claude credentials (`ant auth login`, or set `ANTHROPIC_API_KEY`):

```bash
npm run replay -w @gtm/signal-engine     # AI-written briefs
npm run agent:research -- northwind.example
npm run agent:eval                       # full eval: calls the API, costs a few cents
```

Deploy the Salesforce app to your own Developer Edition org (the Salesforce CLI is a dev dependency, no global install needed):

```bash
npm run sf:login      # opens your browser to sign in
npm run sf:deploy     # metadata + Apex tests
npm run sf:permset
npm run sf:seed       # three demo accounts, safe to re-run
```

Then add **Account Signal Brief** to the Account record page in Lightning App Builder. Connecting the live engine and a Planhat demo tenant: [docs/salesforce-setup.md](docs/salesforce-setup.md).

## Principles

- **The model explains, the code decides.** Scores and routing are deterministic and tested. The LLM writes the narrative and falls back to a template if it fails, refuses or has no credential.
- **Every number has a source.** Signals carry evidence. The evals reject briefs with numbers that never appeared in a tool result.
- **Safe to re-run.** Idempotent webhooks, upserts on external ids, and a dry-run sink by default.
- **Observable.** Structured JSON logs, counters on `/metrics`, and token and latency usage on every LLM call.
