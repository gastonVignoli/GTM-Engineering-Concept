/**
 * Publishes an Account_Signal__e only when a field the signal engine cares about changed.
 * The engine's own write-back fields are ignored, so its updates never re-trigger it (no loops).
 */
public with sharing class AccountSignalTriggerHandler {
    @TestVisible
    static final Set<String> WATCHED = new Set<String>{ 'OwnerId', 'ARR__c', 'Renewal_Date__c', 'Planhat_Company_Id__c' };

    public static void publishChanges(List<Account> newList, Map<Id, Account> oldMap) {
        List<Account_Signal__e> events = new List<Account_Signal__e>();
        for (Account a : newList) {
            Account old = oldMap == null ? null : oldMap.get(a.Id);
            String change = changeType(a, old);
            if (change != null) {
                events.add(new Account_Signal__e(Account_Id__c = a.Id, Change_Type__c = change));
            }
        }
        if (events.isEmpty()) {
            return;
        }
        for (Database.SaveResult sr : EventBus.publish(events)) {
            if (!sr.isSuccess()) {
                System.debug(LoggingLevel.ERROR, 'Account_Signal__e publish failed: ' + sr.getErrors());
            }
        }
    }

    @TestVisible
    static String changeType(Account a, Account old) {
        if (old == null) {
            return 'Account.created';
        }
        List<String> changed = new List<String>();
        for (String f : WATCHED) {
            if (a.get(f) != old.get(f)) {
                changed.add(f);
            }
        }
        changed.sort();
        return changed.isEmpty() ? null : 'Account.updated:' + String.join(changed, ',');
    }
}
