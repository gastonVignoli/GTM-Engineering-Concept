# GTM Engineering Portfolio

How I'd work as a GTM engineer: integrations and AI that revenue teams use every day, built with the logging, tests and evals that let other people trust and maintain them.

## The main build: Signal engine + Salesforce app

**An account changes. Seconds later, the right person has a scored, explained next step on the record they already work in.**

```
Salesforce Account changes (ARR, owner, renewal date)
  -> Apex trigger publishes a Platform Event
  -> Queueable job calls the engine, HMAC-signed
  -> Engine loads Salesforce (+ Planhat usage, health, NPS)
  -> Deterministic scoring: expansion / churn risk / renewal prep, with reasons
  -> Claude writes the brief (template fallback if it can't)
  -> Written back: Account fields, a Task for the AE or CSM, Planhat task + note
  -> Account Signal Brief panel (LWC) shows it on the record page
```

[packages/signal-engine](packages/signal-engine) (TypeScript) and [salesforce](salesforce) (Apex, Platform Events, LWC, SFDX).

## Supporting builds

| Project | What it does | What it shows |
|---|---|---|
| [Account research agent + evals](packages/research-agent) | Claude agent that researches an account (CRM, product usage, web) and writes a brief plus a first email. An eval suite grades every run | Agents with structured output, and evals that catch hallucinated numbers, wrong contacts and the wrong play |
| [Data quality pipeline](packages/data-quality) | Dedupes messy company records, fills gaps through an enrichment waterfall with per-field provenance, and reports fill rates | Explainable matching and merging, enrichment cost control |

Design notes: [docs/architecture.md](docs/architecture.md).

## Results

| | |
|---|---|
| Salesforce app | Deployed to a Developer Edition org, 5 of 5 Apex tests passing. The trigger is bulk-safe (0 SOQL queries) and only publishes when a watched field changes |
| Signal engine | 3 of 3 demo accounts routed to the right play and owner. Unit tests cover scoring, routing, retries, signatures and idempotency |
| Data quality | 20 records -> 12 (7 duplicate clusters). Industry fill rate 55% -> 100%, employees 60% -> 100%, for 7 enrichment credits |
| Research agent | Scorecard from `npm run agent:eval`: _add after first run_ |

## Run it

Everything runs offline first, with sample data and no credentials:

```bash
npm install
npm test                                                  # 25 unit tests
LLM_MODE=template npm run replay -w @gtm/signal-engine    # signal engine on 3 sample accounts
npm run dq:run                                            # data quality pipeline + report
```

Deploy the Salesforce app to your own Developer Edition org (the scripts fetch the Salesforce CLI with npx):

```bash
npm run sf:login      # sign in through your browser
npm run sf:deploy     # metadata + Apex tests
npm run sf:permset
npm run sf:seed       # three demo accounts, safe to re-run
```

With a Claude API key in `.env`:

```bash
npm run agent:research -- northwind.example
npm run agent:eval        # calls the API (add -- --no-web --no-judge to keep it cheap)
```

Live loop (Salesforce -> engine -> Salesforce, plus an optional Planhat demo tenant): [docs/live-setup.md](docs/live-setup.md).

## Principles

- **The model explains, the code decides.** Scores and routing are deterministic and tested. Claude writes the narrative and falls back to a template if it fails, refuses or has no credential.
- **Every number has a source.** Signals carry evidence, and the evals reject briefs with numbers that never appeared in a tool result.
- **Safe to re-run.** Idempotent webhooks, upserts on external ids, and a dry-run sink by default.
- **Observable.** Structured JSON logs, counters on `/metrics`, and token and latency usage on every Claude call.
