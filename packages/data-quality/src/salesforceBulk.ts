/**
 * Reverse-ETL step: upsert cleaned accounts into Salesforce with Bulk API 2.0,
 * keyed on an external id so re-runs are idempotent.
 * Only runs with --push-salesforce and SF_* credentials set.
 */
const V = "v62.0";

async function token() {
  const res = await fetch(`${process.env.SF_LOGIN_URL}/services/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.SF_CLIENT_ID ?? "", client_secret: process.env.SF_CLIENT_SECRET ?? "" }),
  });
  if (!res.ok) throw new Error(`Salesforce auth failed: ${res.status}`);
  return (await res.json()) as { access_token: string; instance_url: string };
}

export async function bulkUpsertAccounts(csv: string, externalIdField = "Source_Record_Id__c") {
  const t = await token();
  const h = { authorization: `Bearer ${t.access_token}`, "content-type": "application/json" };
  const base = `${t.instance_url}/services/data/${V}/jobs/ingest`;

  const job = (await (await fetch(base, { method: "POST", headers: h, body: JSON.stringify({ object: "Account", operation: "upsert", externalIdFieldName: externalIdField, contentType: "CSV", lineEnding: "LF" }) })).json()) as { id: string };
  await fetch(`${base}/${job.id}/batches`, { method: "PUT", headers: { ...h, "content-type": "text/csv" }, body: csv });
  await fetch(`${base}/${job.id}`, { method: "PATCH", headers: h, body: JSON.stringify({ state: "UploadComplete" }) });

  for (let i = 0; i < 60; i++) {
    const s = (await (await fetch(`${base}/${job.id}`, { headers: h })).json()) as { state: string; numberRecordsProcessed: number; numberRecordsFailed: number };
    if (s.state === "JobComplete" || s.state === "Failed" || s.state === "Aborted") return { jobId: job.id, ...s };
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Bulk job ${job.id} did not finish in time`);
}
