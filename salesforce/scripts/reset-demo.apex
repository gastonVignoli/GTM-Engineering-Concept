// Clears what the signal engine wrote, so the next demo starts from a blank panel.
// Only touches output fields, which the trigger doesn't watch, so it sends no events.
List<Account> accts = [
    SELECT Id FROM Account
    WHERE Planhat_Company_Id__c IN ('ph_northwind', 'ph_contoso', 'ph_fabrikam')
];
for (Account a : accts) {
    a.AI_Brief__c = null;
    a.Brief_Quality__c = null;
    a.Expansion_Score__c = null;
    a.Risk_Score__c = null;
    a.Signal_Play__c = null;
    a.Signals_Updated_At__c = null;
}
update accts;
delete [SELECT Id FROM Task WHERE WhatId IN :accts];
System.debug('Reset ' + accts.size() + ' accounts');
