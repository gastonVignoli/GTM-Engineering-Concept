import { fetchWithRetry } from "../lib/http.js";
import { TokenBucket } from "../lib/rateLimiter.js";
import { log } from "../lib/logger.js";

const API_VERSION = "v62.0";

/**
 * Minimal Salesforce REST client.
 * Auth: OAuth 2.0 client-credentials flow against an External Client App in the Developer Edition org
 * (no user password stored anywhere). Token is cached and refreshed on 401.
 */
export class SalesforceClient {
  private token: { value: string; instanceUrl: string } | undefined;
  private bucket = new TokenBucket(20, 10);

  constructor(
    private cfg = {
      loginUrl: process.env.SF_LOGIN_URL ?? "",
      clientId: process.env.SF_CLIENT_ID ?? "",
      clientSecret: process.env.SF_CLIENT_SECRET ?? "",
    },
  ) {}

  private async auth() {
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: this.cfg.clientId,
      client_secret: this.cfg.clientSecret,
    });
    const res = await fetchWithRetry(`${this.cfg.loginUrl}/services/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const json = (await res.json()) as { access_token: string; instance_url: string };
    this.token = { value: json.access_token, instanceUrl: json.instance_url };
    log.info("salesforce.auth.ok", { instanceUrl: json.instance_url });
  }

  private async request<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
    if (!this.token) await this.auth();
    await this.bucket.acquire();
    const res = await fetch(`${this.token!.instanceUrl}/services/data/${API_VERSION}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${this.token!.value}`, "content-type": "application/json", ...init.headers },
    });
    if (res.status === 401 && !retried) {
      this.token = undefined;
      return this.request<T>(path, init, true);
    }
    if (!res.ok) throw new Error(`Salesforce ${init.method ?? "GET"} ${path} -> ${res.status}: ${await res.text()}`);
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  async query<T>(soql: string): Promise<T[]> {
    const out: T[] = [];
    let next: string | undefined = `/query?q=${encodeURIComponent(soql)}`;
    while (next) {
      const page: { records: T[]; nextRecordsUrl?: string } = await this.request(next);
      out.push(...page.records);
      next = page.nextRecordsUrl?.replace(`/services/data/${API_VERSION}`, "");
    }
    return out;
  }

  getAccount(id: string) {
    return this.query<SfAccount>(
      `SELECT Id, Name, Website, OwnerId, AnnualRevenue, Planhat_Company_Id__c, Renewal_Date__c, ARR__c
       FROM Account WHERE Id = '${escapeSoql(id)}' LIMIT 1`,
    ).then((r) => r[0]);
  }

  /** Planhat webhooks identify the account by the company's externalId, stored in Planhat_Company_Id__c. */
  findAccountIdByPlanhatId(planhatId: string) {
    return this.query<{ Id: string }>(
      `SELECT Id FROM Account WHERE Planhat_Company_Id__c = '${escapeSoql(planhatId)}' LIMIT 1`,
    ).then((r) => r[0]?.Id);
  }

  updateAccount(id: string, fields: Record<string, unknown>) {
    return this.request<void>(`/sobjects/Account/${id}`, { method: "PATCH", body: JSON.stringify(fields) });
  }

  createTask(task: { WhatId: string; OwnerId?: string; Subject: string; Description: string; Priority: string; ActivityDate: string }) {
    return this.request<{ id: string }>(`/sobjects/Task`, { method: "POST", body: JSON.stringify({ Status: "Not Started", ...task }) });
  }
}

export interface SfAccount {
  Id: string;
  Name: string;
  Website?: string;
  OwnerId?: string;
  ARR__c?: number;
  Renewal_Date__c?: string;
  Planhat_Company_Id__c?: string;
}

/** SOQL has no bind variables over REST: escape quotes and backslashes. */
export function escapeSoql(v: string) {
  return v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}
