/** Structured JSON logs: one line per event, easy to ship to Datadog / CloudWatch / Grafana Loki. */
type Level = "debug" | "info" | "warn" | "error";
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const min = (process.env.LOG_LEVEL as Level) ?? "info";

function emit(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  if (order[level] < order[min]) return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
  (level === "error" || level === "warn" ? process.stderr : process.stdout).write(line + "\n");
}

export const log = {
  debug: (m: string, f?: Record<string, unknown>) => emit("debug", m, f),
  info: (m: string, f?: Record<string, unknown>) => emit("info", m, f),
  warn: (m: string, f?: Record<string, unknown>) => emit("warn", m, f),
  error: (m: string, f?: Record<string, unknown>) => emit("error", m, f),
  child: (base: Record<string, unknown>) => ({
    info: (m: string, f?: Record<string, unknown>) => emit("info", m, { ...base, ...f }),
    warn: (m: string, f?: Record<string, unknown>) => emit("warn", m, { ...base, ...f }),
    error: (m: string, f?: Record<string, unknown>) => emit("error", m, { ...base, ...f }),
  }),
};

/** Tiny in-process counters exposed on GET /metrics. Swap for prom-client in production. */
export const metrics = {
  counters: new Map<string, number>(),
  inc(name: string, by = 1) {
    this.counters.set(name, (this.counters.get(name) ?? 0) + by);
  },
  snapshot() {
    return Object.fromEntries(this.counters);
  },
};
