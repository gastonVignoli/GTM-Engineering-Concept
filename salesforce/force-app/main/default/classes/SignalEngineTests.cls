@IsTest
private class SignalEngineTests {
    private class EngineMock implements HttpCalloutMock {
        public HttpRequest lastRequest;
        public HttpResponse respond(HttpRequest req) {
            lastRequest = req;
            HttpResponse res = new HttpResponse();
            res.setStatusCode(202);
            res.setBody('{"accepted":true}');
            return res;
        }
    }

    @TestSetup
    static void setup() {
        insert new Signal_Engine_Settings__c(
            SetupOwnerId = UserInfo.getOrganizationId(),
            Endpoint__c = 'https://example-signal-engine.ngrok.app',
            Webhook_Secret__c = 'test-secret'
        );
    }

    /**
     * New custom fields get no field-level security by default, and WITH USER_MODE hides fields the
     * user can't read ("No such column"). Give the running user the Signal_Engine permission set.
     * The runAs block keeps this setup-object insert apart from the Account DML (no MIXED_DML_OPERATION).
     */
    private static User userWithSignalAccess() {
        User me = new User(Id = UserInfo.getUserId());
        PermissionSet ps = [SELECT Id FROM PermissionSet WHERE Name = 'Signal_Engine' LIMIT 1];
        Boolean assigned = ![SELECT Id FROM PermissionSetAssignment WHERE AssigneeId = :me.Id AND PermissionSetId = :ps.Id].isEmpty();
        if (!assigned) {
            System.runAs(me) {
                insert new PermissionSetAssignment(AssigneeId = me.Id, PermissionSetId = ps.Id);
            }
        }
        return me;
    }

    @IsTest
    static void changeTypeDetectsWatchedFieldsOnly() {
        Account oldA = new Account(Name = 'Acme', ARR__c = 1000);
        Account newA = new Account(Name = 'Acme Renamed', ARR__c = 2000);
        Assert.areEqual('Account.updated:ARR__c', AccountSignalTriggerHandler.changeType(newA, oldA));

        Account unchanged = new Account(Name = 'Other', ARR__c = 1000);
        Assert.isNull(AccountSignalTriggerHandler.changeType(unchanged, oldA), 'Name-only change must not fire');
        Assert.areEqual('Account.created', AccountSignalTriggerHandler.changeType(newA, null));
    }

    @IsTest
    static void engineWriteBackDoesNotRetrigger() {
        // The insert publishes Account.created; Test.stopTest() delivers it and runs the
        // queueable, which makes a callout, so a mock is required.
        Test.setMock(HttpCalloutMock.class, new EngineMock());
        Account a = new Account(Name = 'Loop Guard');
        insert a;
        Test.startTest();
        a.AI_Brief__c = 'brief';
        a.Expansion_Score__c = 50;
        update a;
        Test.stopTest();

        // A change to the engine's write-back fields alone must not produce an event.
        Account before = new Account(Name = 'Loop Guard', ARR__c = 1000);
        Account after = new Account(
            Name = 'Loop Guard', ARR__c = 1000,
            AI_Brief__c = 'brief', Signal_Play__c = 'expansion',
            Expansion_Score__c = 50, Risk_Score__c = 10, Signals_Updated_At__c = System.now()
        );
        Assert.isNull(AccountSignalTriggerHandler.changeType(after, before), 'Write-back fields must not fire');
    }

    @IsTest
    static void publisherSignsAndSends() {
        EngineMock mock = new EngineMock();
        Test.setMock(HttpCalloutMock.class, mock);
        Account_Signal__e e = new Account_Signal__e(Account_Id__c = '001000000000001AAA', Change_Type__c = 'Account.updated:ARR__c');

        Test.startTest();
        HttpResponse res = SignalWebhookPublisher.send(Signal_Engine_Settings__c.getOrgDefaults(), e);
        Test.stopTest();

        Assert.areEqual(202, res.getStatusCode());
        Assert.isTrue(mock.lastRequest.getHeader('X-Signature').startsWith('sha256='));
        String ts = mock.lastRequest.getHeader('X-Timestamp');
        String expected = EncodingUtil.convertToHex(
            Crypto.generateMac('hmacSHA256', Blob.valueOf(ts + '.' + mock.lastRequest.getBody()), Blob.valueOf('test-secret'))
        );
        Assert.areEqual('sha256=' + expected, mock.lastRequest.getHeader('X-Signature'));
    }

    @IsTest
    static void queueableRunsEndToEnd() {
        // Full path: Account insert -> trigger publishes Account_Signal__e -> event trigger
        // enqueues SignalWebhookPublisher -> signed callout. Exactly one job, and it must succeed.
        Test.setMock(HttpCalloutMock.class, new EngineMock());
        // Deliver the event inside the test block so its trigger enqueues the job before
        // stopTest(); a job enqueued during stopTest's own event delivery is left Queued.
        Test.startTest();
        insert new Account(Name = 'E2E');
        Test.getEventBus().deliver();
        Test.stopTest();
        List<AsyncApexJob> jobs = [SELECT Status, ExtendedStatus FROM AsyncApexJob WHERE ApexClass.Name = 'SignalWebhookPublisher'];
        Assert.areEqual(1, jobs.size(), 'One insert should enqueue exactly one publisher job');
        Assert.areEqual('Completed', jobs[0].Status, 'Publisher job failed: ' + jobs[0].ExtendedStatus);
    }

    @IsTest
    static void controllerReadsAndRefreshes() {
        // requestRefresh publishes an event that stopTest delivers, which ends in a callout.
        Test.setMock(HttpCalloutMock.class, new EngineMock());
        System.runAs(userWithSignalAccess()) {
            Account a = new Account(Name = 'Ctl', AI_Brief__c = 'Hello', Brief_Quality__c = 'Passed 5/5', Signal_Play__c = 'expansion');
            insert a;
            Test.startTest();
            Account got = AccountSignalController.getSignals(a.Id);
            AccountSignalController.requestRefresh(a.Id);
            Test.stopTest();
            Assert.areEqual('Hello', got.AI_Brief__c);
            Assert.areEqual('Passed 5/5', got.Brief_Quality__c, 'Panel needs the quality result');
        }
    }
}
