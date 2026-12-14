# Live setup

Everything runs offline without any of this. Each connection below makes the demo more real, and each one is optional.

| Connection | What it adds | Cost |
|---|---|---|
| Claude API key | AI-written briefs, the research agent, the eval scorecard | Pay as you go |
| Salesforce Developer Edition | The Apex trigger, Platform Event, LWC and the live write-back | Free |
| ngrok | A public URL so Salesforce can reach the engine on your laptop | Free plan |
| Planhat demo tenant | Usage, health and NPS signals, plus a Planhat task and note per play | Demo tenant |

## 1. Claude API key

The key comes from the Claude Console (platform.claude.com), which is separate from a claude.ai chat subscription. A Pro or Max plan does not include API access.

- **Through your company:** if your work email domain belongs to a company Console organisation, you can't create your own ("New organizations not allowed"). Ask the Console admin to invite you, then create a key under **API keys**.
- **Personal account:** sign up with a personal email, add prepaid credit under **Billing**, and set a monthly spend limit. Then create a key under **API keys**.

Put the key in `.env` as `ANTHROPIC_API_KEY=...`. Type it into the file yourself. `.env` is git-ignored.

Keeping costs down:
- `npm run agent:eval -- --no-web --no-judge` skips web search and the judge model. Code checks still run.
- Check the Console's **Usage** page after the first run to see what one run costs.
- With no key at all, the signal engine still works and writes template briefs.

## 2. Salesforce org

1. Sign up for a free Developer Edition at developer.salesforce.com.
2. The `sf:*` npm scripts fetch the Salesforce CLI with `npx` on first use, so no global install or sudo is needed. For other commands, use `npx -p @salesforce/cli sf ...`.
3. Log in from your own browser: `npm run sf:login`
4. Deploy, run the Apex tests and seed the demo data:
   ```bash
   npm run sf:deploy
   npm run sf:permset
   npm run sf:seed
   ```
5. Open an Account, then click the gear icon and **Edit Page**. Search the component list for **Signal**, drag **Account Signal Brief** onto the page, then click Save, Activate and Assign as Org Default.
   The new Account fields aren't added to the page layout; the component reads them directly. `sf:permset` reports "Duplicate PermissionSetAssignment" if you run it twice, which is harmless.

## 3. Let the engine sign in to Salesforce (External Client App)

1. Setup → search **External Client App Manager** → **New External Client App**.
2. Name: `Signal Engine`. Add your email. Distribution State: **Local**.
3. Turn on **Enable OAuth**:
   - Callback URL: `http://localhost:1717/OauthRedirect`. The form requires one, but it isn't used.
   - Scopes: **Manage user data via APIs (api)** and **Perform requests at any time (refresh_token, offline_access)**
   - Tick **Enable Client Credentials Flow**
4. Save. Go to **Policies** → Edit → OAuth Policies: tick **Enable Client Credentials Flow** and set **Run As** to your user. In a real org this would be an integration user with the `Signal_Engine` permission set.
5. **Settings** → OAuth Settings → **Consumer Key and Secret**. Salesforce emails you a verification code.
6. Copy both values into `.env` as `SF_CLIENT_ID` and `SF_CLIENT_SECRET`. Set `SF_LOGIN_URL` to your My Domain URL in the form `https://<name>.develop.my.salesforce.com`. The `lightning.force.com` address in the browser bar won't work.
7. Wait a few minutes for the app to become active.

## 4. Expose the engine and point Salesforce at it

1. `npm run signals:dev`. The first log line should say `"mode":"live"`.
2. In a second terminal, run `ngrok http 8787`. A free ngrok account includes one static domain, so the URL survives restarts.
3. Put the ngrok URL in `salesforce/force-app/main/default/remoteSiteSettings/Signal_Engine.remoteSite-meta.xml`, then run `npm run sf:deploy-remote-site`.
4. `cp salesforce/scripts/configure-engine.apex salesforce/scripts/configure-engine.local.apex`. In the `.local` copy, set the endpoint to the ngrok URL and the secret to `WEBHOOK_SECRET` from `.env`. Then run `npm run sf:configure`. `*.local.apex` files are git-ignored, so the secret never gets committed.

## 5. Planhat demo tenant (optional)

Without Planhat, the engine scores on Salesforce fields only, so only the **renewal prep** play can fire. Planhat adds the seat, usage, health and NPS signals behind the **expansion** and **churn risk** plays, and gets a note on the company timeline for every play.

**How the two systems link.** The engine follows the convention of Planhat's native Salesforce integration: the integration stores the Salesforce Account Id on the Planhat company as its **Source ID** (`sourceId`). The engine looks the company up by that id, so it works on any tenant that already syncs with Salesforce, with no extra mapping. `Planhat_Company_Id__c` in Salesforce is only a fallback for tenants linked by External ID instead.

**5.1 API token.** In the demo tenant's settings, create an API token (a Private App) that can read companies and create tasks and conversations. Put it in `.env` as `PLANHAT_API_TOKEN`. `PLANHAT_API_URL` is already `https://api.planhatdemo.com`. Use demo data only.

**5.2 Company custom fields.** Create these on the Company model. If your tenant already has an equivalent field (for example `# of Seats Purchased`), reuse it and set its name in `.env` (`PLANHAT_FIELD_SEATS_PURCHASED`, `PLANHAT_FIELD_SEATS_ACTIVE`, `PLANHAT_FIELD_WAU`).

| Field | Type | Meaning |
|---|---|---|
| `Seats Purchased` | Number | Licensed seats |
| `Seats Active` | Number | Seats used in the last 30 days |
| `WAU 8w` | Text | Weekly active users, 8 numbers, oldest first, comma-separated |

**5.3 Companies, linked the normal way.** Pick one:

- **Recommended, as a customer would have it:** in the demo tenant, connect Planhat's native Salesforce integration to your Developer Edition org and sync Accounts to Companies. Check the Accounts section's fetch filter and customer rule include the demo accounts, or they'll be skipped or arrive as prospects. The three demo accounts arrive as companies with their Salesforce Account Id already in Source ID. You can also map `ARR__c` and `Renewal_Date__c` in the integration if you want them in Planhat.
- **Manual:** create the three companies yourself and set each one's Source ID to its Salesforce Account Id:

| Company | Source ID (Salesforce Account Id) |
|---|---|
| Northwind Analytics | `001fj00002OMGqVAAX` |
| Contoso Logistics | `001fj00002OMGqWAAX` |
| Fabrikam Health | `001fj00002OMGqXAAX` |

Then fill the custom fields:

| Company | Seats Purchased | Seats Active | WAU 8w | Play it produces |
|---|---|---|---|---|
| Northwind Analytics | 50 | 49 | `60,62,61,63,80,84,86,88` | Expansion (98% of seats, WAU up 37%) |
| Contoso Logistics | 100 | 30 | `80,78,79,77,52,50,48,46` | Churn risk (WAU down 38%, 30% of seats used) |
| Fabrikam Health | 40 | 30 | `30,31,30,32,31,30,32,31` | Renewal prep (renewal within 120 days) |

Health score and NPS add signals too if your tenant has them (health below 4 adds risk, NPS of 50 or more adds expansion), but the seat and usage numbers above are enough on their own. Assign a CSM owner on each company if you want the Planhat task assigned to them.

**5.4 Check the engine reads it.** Restart `npm run signals:dev`. The first log line should show `"mode":"live","planhat":true`. In Salesforce, click **Refresh** on Northwind's panel. It should now show an **Expansion** play.

**5.5 Automation, so a change in Planhat triggers the engine.** In the demo tenant, create an automation:
- **Trigger:** a Company is updated, where `Seats Active` or `WAU 8w` changes (add health score if you use it).
- **Step:** Webhook, `POST` to `https://<your ngrok domain>/webhooks/planhat`
- **Header:** `x-webhook-token` set to the `PLANHAT_WEBHOOK_TOKEN` value from `.env`. Planhat can't compute an HMAC signature, so this route also accepts the shared token. Salesforce still signs every request.
- **Body (JSON):** `{ "sourceId": "<<object.sourceId>>", "type": "planhat.update" }`. The Source ID is the Salesforce Account Id, so the engine needs no lookup. Tenants linked by External ID can send `"externalId": "<<object.externalId>>"` instead.

Change `Seats Active` on Northwind. The engine logs `webhook.accepted` with `"signature":"token"`, writes the brief to the Salesforce account, and adds a note on the Planhat company.

**Tasks.** The engine creates the Task in Salesforce. If the native integration syncs Tasks (the default Task section), that same Task appears in Planhat, so the engine doesn't create a second one. Set `PLANHAT_CREATE_TASK=1` for tenants that don't sync Tasks.

## 6. Try it

- **Salesforce only:** change **ARR** on **Contoso Logistics**. It renews within 120 days, so the engine raises a renewal prep play, writes the brief and scores to the Account, and creates a Task for the owner.
- **With Planhat:** change ARR on **Northwind Analytics** in Salesforce, or Seats Active in Planhat, for an expansion play. **Contoso** gives churn risk.
- Every brief gets an automatic **quality check** before it's written: numbers must come from the data, the wording must not contradict the play, and there must be evidence, a next step and honest confidence. The result shows on the panel. A Claude brief that fails is replaced by the template, and the panel says so.
- Northwind with no Planhat data scores 0 and correctly does nothing. Re-saving without changing a watched field (owner, ARR, renewal date) also does nothing.
