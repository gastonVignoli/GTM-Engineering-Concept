import { createServer, type IncomingMessage } from "node:http";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { log, metrics } from "./lib/logger.js";
import { verifySignature, verifyToken } from "./lib/webhook.js";
import { InboundEvent } from "./types.js";
import { buildPipeline } from "./wiring.js";

const pipeline = buildPipeline();
const secret = process.env.WEBHOOK_SECRET ?? "";
const planhatToken = process.env.PLANHAT_WEBHOOK_TOKEN;
const MAX_BODY = 1_000_000;

async function readBody(req: IncomingMessage): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error("payload too large");
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Salesforce Flow / Apex callout payload: { eventId, accountId, type, occurredAt }. */
const SalesforcePayload = z.object({ eventId: z.string(), accountId: z.string(), type: z.string(), occurredAt: z.string() });
/**
 * Planhat automation webhook payload. sourceId is the Salesforce Account Id that Planhat's native Salesforce
 * integration stores on the company; externalId is the fallback for tenants linked another way.
 */
const PlanhatPayload = z
  .object({ eventId: z.string().optional(), sourceId: z.string().min(1).optional(), externalId: z.string().min(1).optional(), type: z.string().default("planhat.update") })
  .refine((p) => p.sourceId || p.externalId, { message: "sourceId or externalId is required" });

const server = createServer(async (req, res) => {
  const reqId = randomUUID();
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json", "x-request-id": reqId });
    res.end(JSON.stringify(body));
  };

  try {
    if (req.method === "GET" && req.url === "/health") return send(200, { ok: true });
    if (req.method === "GET" && req.url === "/metrics") return send(200, metrics.snapshot());

    if (req.method === "POST" && (req.url === "/webhooks/salesforce" || req.url === "/webhooks/planhat")) {
      const raw = await readBody(req);
      const signed = verifySignature({
        secret,
        rawBody: raw,
        signature: req.headers["x-signature"] as string | undefined,
        timestamp: req.headers["x-timestamp"] as string | undefined,
      });
      // Salesforce always signs. A Planhat automation can't compute an HMAC, so it may send a shared token header instead.
      const ok = signed || (req.url === "/webhooks/planhat" && verifyToken(planhatToken, req.headers["x-webhook-token"] as string | undefined));
      if (!ok) {
        metrics.inc("webhook_rejected_total");
        log.warn("webhook.rejected", { reqId, path: req.url, reason: "invalid or expired signature" });
        return send(401, { error: "invalid signature" });
      }

      const body = JSON.parse(raw) as unknown;
      const evt: InboundEvent =
        req.url === "/webhooks/salesforce"
          ? InboundEvent.parse({ ...SalesforcePayload.parse(body), source: "salesforce" })
          : (() => {
              const p = PlanhatPayload.parse(body);
              return InboundEvent.parse({ eventId: p.eventId ?? randomUUID(), source: "planhat", type: p.type, accountId: (p.sourceId ?? p.externalId)!, occurredAt: new Date().toISOString() });
            })();

      // Ack fast (vendors time out webhooks), process async. A queue (SQS, Cloud Tasks) replaces this in production.
      send(202, { accepted: true, eventId: evt.eventId });
      log.info("webhook.accepted", { reqId, source: evt.source, eventId: evt.eventId, accountId: evt.accountId, signature: signed ? "hmac" : "token" });
      pipeline.handle(evt).catch((err: unknown) => {
        metrics.inc("events_failed_total");
        log.error("pipeline.failed", { reqId, eventId: evt.eventId, error: String(err) });
      });
      return;
    }
    send(404, { error: "not found" });
  } catch (err) {
    log.warn("request.bad", { reqId, error: String(err) });
    if (!res.headersSent) send(400, { error: "bad request" });
  }
});

const port = Number(process.env.PORT ?? 8787);
server.listen(port, () => log.info("server.listening", { port }));
