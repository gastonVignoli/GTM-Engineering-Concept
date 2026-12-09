// Edit the two values, then: sf apex run --file scripts/configure-engine.apex
// Keep the real secret out of git: this file ships with placeholders only.
Signal_Engine_Settings__c s = Signal_Engine_Settings__c.getOrgDefaults();
s.SetupOwnerId = UserInfo.getOrganizationId();
s.Endpoint__c = 'https://example-signal-engine.ngrok.app';
s.Webhook_Secret__c = 'change-me';
upsert s;
