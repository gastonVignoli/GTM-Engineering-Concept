import { fetchWithRetry, HttpError } from "../lib/http.js";
import { TokenBucket } from "../lib/rateLimiter.js";

/**
 * Minimal Planhat REST client (demo tenant). Planhat holds the product-usage and CS side:
 * health, seats, NPS, CSM owner. Custom field names are configurable because every tenant differs.
 */
export class PlanhatClient {
  private bucket = new TokenBucket(10, 3); // stay well under Planhat's per-minute limit

  constructor(
    private cfg = {
      baseUrl: process.env.PLANHAT_API_URL ?? "https://api.planhatdemo.com",
      token: process.env.PLANHAT_API_TOKEN ?? "",
      fields: {
        seatsPurchased: process.env.PLANHAT_FIELD_SEATS_PURCHASED ?? "Seats Purchased",
        seatsActive: process.env.PLANHAT_FIELD_SEATS_ACTIVE ?? "Seats Active",
        weeklyActive: process.env.PLANHAT_FIELD_WAU ?? "WAU 8w",
      },
    },
  ) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    await this.bucket.acquire();
    const res = await fetchWithRetry(`${this.cfg.baseUrl}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${this.cfg.token}`, "content-type": "application/json", ...init.headers },
    });
    return (await res.json()) as T;
  }

  /**
   * Finds the Planhat company for a Salesforce Account. Planhat's native Salesforce integration stores the
   * Account Id as the company's sourceId, so that is tried first. The optional externalId covers tenants
   * linked some other way (Planhat_Company_Id__c in Salesforce).
   */
  async findCompany(salesforceAccountId: string, externalId?: string): Promise<PhCompany | undefined> {
    const keys = [`srcid-${salesforceAccountId}`, ...(externalId ? [`extid-${externalId}`] : [])];
    for (const key of keys) {
      try {
        return await this.request<PhCompany>(`/companies/${encodeURIComponent(key)}`);
      } catch (err) {
        if (!(err instanceof HttpError && err.status === 404)) throw err;
      }
    }
    return undefined;
  }

  /** Planhat task model: the title goes in `action`, the due date in `startTime` (docs: /developers/api/task). */
  createTask(t: { companyId: string; title: string; description: string; ownerId?: string; dueDate: string }) {
    return this.request<{ _id: string }>(`/tasks`, {
      method: "POST",
      body: JSON.stringify({
        mainType: "task",
        companyId: t.companyId,
        action: t.title,
        description: toHtml(t.description),
        ownerId: t.ownerId,
        startTime: `${t.dueDate}T09:00:00.000Z`,
        activityTags: ["signal-engine"],
      }),
    });
  }

  /** A note on the company timeline (docs: /developers/api/conversation). */
  createNote(companyId: string, subject: string, description: string) {
    return this.request<{ _id: string }>(`/conversations`, {
      method: "POST",
      body: JSON.stringify({
        companyId,
        type: "note",
        subject,
        useSubject: true,
        description: toHtml(description),
        date: new Date().toISOString(),
        activityTags: ["signal-engine"],
      }),
    });
  }

  fieldNames() {
    return this.cfg.fields;
  }
}

export interface PhCompany {
  _id: string;
  name: string;
  h?: number; // health score
  nps?: number;
  owner?: string; // CSM user id
  sourceId?: string; // Salesforce Account Id, set by Planhat's native Salesforce integration
  externalId?: string;
  renewalDate?: string;
  custom?: Record<string, unknown>;
}

/** Planhat renders descriptions as HTML: escape the text and keep the line breaks. */
export function toHtml(text: string): string {
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return esc
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, "<br>")}</p>`)
    .join("");
}
