# Architecture

## Signal-to-Action engine

```mermaid
flowchart LR
  subgraph Salesforce
    A[Account change] -->|after trigger| PE[(Account_Signal__e)]
    PE -->|event trigger| Q[Queueable callout<br/>HMAC signed]
    LWC[Account Signal Brief LWC] -->|Refresh| PE
  end
  subgraph Planhat
    PA[Automation: seats / WAU change] -->|webhook, Source ID + token| W
  end
  Q --> W[/POST /webhooks/*/]
  W -->|verify HMAC or token, 202 ack| P[Pipeline]
  P --> C[Load context<br/>SF Account + Planhat Company]
  C --> S[Deterministic scoring<br/>signals with reasons]
  S -->|play != none| B[Claude brief<br/>structured output]
  B --> QC[Quality check<br/>fail = template brief]
  QC --> R[Route: AE or CSM]
  R --> SF2[SF: Account fields + Task]
  R --> PH2[Planhat: note]
  SF2 -.->|native integration syncs the Task| PH2
```

Design choices:

- **Platform Event, not a direct callout from the trigger.** Callouts aren't allowed in a trigger, and the event decouples the save from the network call. `PublishAfterCommit` means rolled-back saves never fire.
- **Loop guard.** The trigger watches commercial fields only. The engine's write-back fields (`AI_Brief__c`, scores) are not watched, so the write-back never re-triggers it.
- **Ack fast, process async.** The webhook returns 202 straight away, because both vendors retry slow webhooks. Idempotency on `eventId` absorbs the redeliveries. In production a queue (SQS / Cloud Tasks) replaces the in-process promise.
- **Linked the way Planhat already links them.** Planhat's native Salesforce integration stores the Account Id as the company's Source ID, so the engine looks companies up with `srcid-<AccountId>` and needs no extra mapping. It writes only a note to Planhat, because the integration already brings the Salesforce Task across.
- **Explainable scoring.** Every point is a named signal with a human-readable detail. The LLM gets the signals and writes the narrative. It never sets the score.
- **Graceful degradation.** If the LLM refuses or fails, a template brief is written instead. If there are no credentials, fixtures and a dry-run sink are used.

## Research agent

Tool-use loop on the Claude Messages API (SDK tool runner): `get_crm_account`, `get_product_signals`, server-side `web_search`, and `submit_brief` (Zod schema). Each run records its tool calls, tool outputs, tokens and latency, so the eval harness can grade it.

Evals: [cases.json](../packages/research-agent/evals/cases.json) has 4 cases (expansion, risk, prospect, unknown domain). Two kinds of grading:
- **Code checks** (free, run every time): the play is correct, the CRM was called first, the email is under 120 words, the contact is real, no ungrounded numbers, required terms are mentioned and forbidden ones avoided.
- **LLM judge** (1–5): actionability, specificity, faithfulness to tool outputs.

Results are written to `evals/results/*.json` so prompt or model changes can be compared run over run.

## Data quality

Normalise (domain, legal suffixes, country) -> block on name prefix -> match (same domain, or Jaro-Winkler ≥ 0.93 when the domains don't conflict) -> union-find clusters -> survivorship (newest record wins, gaps filled from the others) -> enrichment waterfall (cheapest provider first, stop when filled, never overwrite CRM values, per-field provenance) -> fill-rate report. The clean CSV is keyed on the source record id, ready for an upsert into the CRM.
