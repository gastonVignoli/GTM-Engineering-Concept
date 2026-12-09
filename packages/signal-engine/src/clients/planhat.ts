import { fetchWithRetry } from "../lib/http.js";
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
      fields: { seatsPurchased: "Seats Purchased", seatsActive: "Seats Active", weeklyActive: "WAU 8w" },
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

  getCompany(id: string) {
    return this.request<PhCompany>(`/companies/${encodeURIComponent(id)}`);
  }

  createTask(t: { companyId: string; title: string; description: string; ownerId?: string; dueDate: string }) {
    return this.request<{ _id: string }>(`/tasks`, {
      method: "POST",
      body: JSON.stringify({ companyId: t.companyId, title: t.title, description: t.description, ownerId: t.ownerId, actionDate: t.dueDate }),
    });
  }

  createNote(companyId: string, subject: string, description: string) {
    return this.request<{ _id: string }>(`/conversations`, {
      method: "POST",
      body: JSON.stringify({ companyId, type: "note", subject, description }),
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
  renewalDate?: string;
  custom?: Record<string, unknown>;
}
