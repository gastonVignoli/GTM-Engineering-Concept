/**
 * Queueable callout that sends Account_Signal__e events to the signal engine,
 * signed with HMAC-SHA256 over "timestamp.body" (verified by the engine, replay-protected).
 */
public with sharing class SignalWebhookPublisher implements Queueable, Database.AllowsCallouts {
    private final List<Account_Signal__e> events;

    public SignalWebhookPublisher(List<Account_Signal__e> events) {
        this.events = events;
    }

    public void execute(QueueableContext ctx) {
        Signal_Engine_Settings__c cfg = Signal_Engine_Settings__c.getOrgDefaults();
        if (cfg == null || String.isBlank(cfg.Endpoint__c) || String.isBlank(cfg.Webhook_Secret__c)) {
            System.debug(LoggingLevel.WARN, 'Signal engine not configured; skipping ' + events.size() + ' events');
            return;
        }
        // Callout limit is 100 per transaction; one callout per account event.
        Integer sent = 0;
        for (Account_Signal__e e : events) {
            if (sent >= Limits.getLimitCallouts()) {
                break;
            }
            send(cfg, e);
            sent++;
        }
    }

    @TestVisible
    static HttpResponse send(Signal_Engine_Settings__c cfg, Account_Signal__e e) {
        String body = JSON.serialize(new Map<String, Object>{
            'eventId' => e.EventUuid != null ? e.EventUuid : String.valueOf(Crypto.getRandomLong()),
            'accountId' => e.Account_Id__c,
            'type' => e.Change_Type__c,
            'occurredAt' => System.now().formatGmt('yyyy-MM-dd\'T\'HH:mm:ss\'Z\'')
        });
        String ts = String.valueOf(System.now().getTime() / 1000);
        String sig = EncodingUtil.convertToHex(
            Crypto.generateMac('hmacSHA256', Blob.valueOf(ts + '.' + body), Blob.valueOf(cfg.Webhook_Secret__c))
        );

        HttpRequest req = new HttpRequest();
        req.setEndpoint(cfg.Endpoint__c + '/webhooks/salesforce');
        req.setMethod('POST');
        req.setHeader('Content-Type', 'application/json');
        req.setHeader('X-Timestamp', ts);
        req.setHeader('X-Signature', 'sha256=' + sig);
        req.setTimeout(10000);
        req.setBody(body);
        HttpResponse res = new Http().send(req);
        if (res.getStatusCode() >= 300) {
            System.debug(LoggingLevel.ERROR, 'Signal engine returned ' + res.getStatusCode() + ': ' + res.getBody());
        }
        return res;
    }
}
