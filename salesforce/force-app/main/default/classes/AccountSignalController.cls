/** Backs the accountSignalBrief LWC on the Account record page. */
public with sharing class AccountSignalController {
    @AuraEnabled(cacheable=true)
    public static Account getSignals(Id accountId) {
        return [
            SELECT Id, Name, AI_Brief__c, Brief_Quality__c, Signal_Play__c, Expansion_Score__c, Risk_Score__c, Signals_Updated_At__c
            FROM Account
            WHERE Id = :accountId
            WITH USER_MODE
            LIMIT 1
        ];
    }

    /** Lets a rep ask for a fresh read without waiting for a field change. */
    @AuraEnabled
    public static void requestRefresh(Id accountId) {
        Database.SaveResult sr = EventBus.publish(
            new Account_Signal__e(Account_Id__c = accountId, Change_Type__c = 'Account.manual_refresh')
        );
        if (!sr.isSuccess()) {
            throw new AuraHandledException('Could not request a refresh: ' + sr.getErrors()[0].getMessage());
        }
    }
}
