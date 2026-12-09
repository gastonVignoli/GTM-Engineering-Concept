import { log, metrics } from "./logger.js";

export class HttpError extends Error {
  constructor(
    public status: number,
    public body: string,
    public url: string,
  ) {
    super(`HTTP ${status} from ${url}: ${body.slice(0, 300)}`);
  }
}

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  timeoutMs?: number;
  /** Injected for tests. */
  sleep?: (ms: number) => Promise<void>;
  fetchImpl?: typeof fetch;
}

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);
const defaultSleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Parse Retry-After (seconds or HTTP date) into ms. */
export function retryAfterMs(header: string | null): number | undefined {
  if (!header) return undefined;
  const secs = Number(header);
  if (!Number.isNaN(secs)) return secs * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

/**
 * fetch with timeout, exponential backoff + full jitter, and Retry-After support.
 * Retries only on network errors and retryable status codes; 4xx (other than 408/425/429) fail fast.
 */
export async function fetchWithRetry(url: string, init: RequestInit = {}, opts: RetryOptions = {}): Promise<Response> {
  const { retries = 4, baseDelayMs = 300, maxDelayMs = 10_000, timeoutMs = 15_000 } = opts;
  const sleep = opts.sleep ?? defaultSleep;
  const doFetch = opts.fetchImpl ?? fetch;

  for (let attempt = 0; ; attempt++) {
    let res: Response | undefined;
    let networkError: unknown;
    try {
      res = await doFetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      networkError = err;
    }

    if (res && res.ok) return res;
    const retryable = networkError !== undefined || (res !== undefined && RETRYABLE.has(res.status));
    if (!retryable || attempt >= retries) {
      if (res) throw new HttpError(res.status, await res.text(), url);
      throw networkError;
    }

    const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
    const delay = retryAfterMs(res?.headers.get("retry-after") ?? null) ?? Math.random() * backoff;
    metrics.inc("http_retries_total");
    log.warn("http.retry", { url: redact(url), attempt: attempt + 1, status: res?.status, delayMs: Math.round(delay) });
    await sleep(delay);
  }
}

/** Never log query strings: they can carry tokens or PII. */
function redact(url: string) {
  return url.split("?")[0];
}
