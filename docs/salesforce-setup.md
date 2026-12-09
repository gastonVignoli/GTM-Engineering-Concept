# Live setup: Salesforce Developer Edition + Planhat demo tenant

## 1. Salesforce org
1. Sign up for a free Developer Edition at developer.salesforce.com.
2. The Salesforce CLI ships as a repo dev dependency (`npm install` puts it in place, no global install or sudo needed).
3. Log in from your own browser: `npm run sf:login`
4. Deploy, run the Apex tests and seed the demo data:
   ```bash
   npm run sf:deploy
   npm run sf:permset
   npm run sf:seed
   ```
5. Open an Account, then gear icon → **Edit Page**. Search the component list for **Signal**, drag **Account Signal Brief** onto the page, then Save → Activate → Assign as Org Default.
   The new Account fields are not added to the page layout; the component reads them directly. `sf:permset` reports "Duplicate PermissionSetAssignment" if run twice, which is harmless.

## 2. Integration user for the engine (no passwords in the repo)
1. Setup → External Client App Manager → New: enable OAuth, the **client credentials flow**, and scopes `api` and `refresh_token`. Set the run-as user to an integration user that has the `Signal_Engine` permission set.
2. `cp .env.example .env`, then put the consumer key and secret in `.env` (`SF_CLIENT_ID`, `SF_CLIENT_SECRET`), and your My Domain URL in `SF_LOGIN_URL`. Use the `https://<name>.develop.my.salesforce.com` form, not the `lightning.force.com` address from the browser bar.

## 3. Expose the engine and point Salesforce at it
1. `npm run signals:dev`, then expose port 8787 (for example with `ngrok http 8787`).
2. Update the URL in `force-app/main/default/remoteSiteSettings/Signal_Engine.remoteSite-meta.xml` and redeploy.
3. Edit `scripts/configure-engine.apex` locally (endpoint plus the same `WEBHOOK_SECRET` as `.env`), then run it with `sf apex run`. Don't commit the real secret.

## 4. Planhat demo tenant
- On each company, set the Salesforce Account Id as `externalId`, and add custom fields `Seats Purchased`, `Seats Active` and `WAU 8w` (comma-separated weekly actives).
- Automation: when health, NPS or usage changes → webhook `POST {engine}/webhooks/planhat` with `{ "externalId": "<<object.externalId>>", "type": "planhat.update" }`, signed with the same secret.
- Use a demo tenant and demo data only.

## 5. Try it
Change `ARR__c` on Northwind Analytics → watch the engine logs → the brief appears on the Account page, and a Task is created for the owner.
