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

Without Planhat, the engine scores on Salesforce fields only, so only the **renewal prep** play can fire. Planhat adds the usage, health and NPS signals behind the **expansion** and **churn risk** plays.

1. Use a demo tenant with demo data only.
2. Create an API token for the tenant in its settings, and put it in `.env` as `PLANHAT_API_TOKEN`. `PLANHAT_API_URL` is already set to `https://api.planhatdemo.com`.
3. Create companies matching the seeded accounts. Set each company's `externalId` to the Salesforce `Planhat_Company_Id__c` value (`ph_northwind`, `ph_contoso`, `ph_fabrikam`).
4. Add company custom fields `Seats Purchased`, `Seats Active` and `WAU 8w` (comma-separated weekly active users, oldest first). Use values that tell the story: Northwind near its seat limit with WAU rising, and Contoso with WAU falling and a low health score.
5. Optional: add an automation. When health, NPS or usage changes, send a webhook `POST {ngrok URL}/webhooks/planhat` with `{ "externalId": "<<object.externalId>>", "type": "planhat.update" }`, signed with the same secret.

## 6. Try it

- **Salesforce only:** change **ARR** on **Contoso Logistics**. It renews within 120 days, so the engine raises a renewal prep play, writes the brief and scores to the Account, and creates a Task for the owner.
- **With Planhat:** change ARR on **Northwind Analytics** for an expansion play, or on **Contoso** for churn risk.
- Northwind with no Planhat data scores 0 and correctly does nothing. Re-saving without changing a watched field (owner, ARR, renewal date, Planhat id) also does nothing.
