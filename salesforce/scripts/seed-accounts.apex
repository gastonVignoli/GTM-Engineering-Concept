// sf apex run --file scripts/seed-accounts.apex
// Seeds the three demo accounts used by the signal engine fixtures.
List<Account> accts = new List<Account>{
    new Account(Name = 'Northwind Analytics', Website = 'https://northwind.example', ARR__c = 84000, Renewal_Date__c = Date.newInstance(2027, 9, 30), Planhat_Company_Id__c = 'ph_northwind'),
    new Account(Name = 'Contoso Logistics', ARR__c = 46000, Renewal_Date__c = Date.newInstance(2027, 2, 15), Planhat_Company_Id__c = 'ph_contoso'),
    new Account(Name = 'Fabrikam Health', ARR__c = 32000, Renewal_Date__c = Date.newInstance(2027, 2, 20), Planhat_Company_Id__c = 'ph_fabrikam')
};
upsert accts Planhat_Company_Id__c;
System.debug(accts);
