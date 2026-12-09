/**
 * Subscribes to Account_Signal__e and forwards the batch to the signal engine.
 * Runs as the Automated Process user, async from the transaction that changed the Account.
 */
trigger AccountSignalEventTrigger on Account_Signal__e (after insert) {
    List<Account_Signal__e> events = new List<Account_Signal__e>();
    for (Account_Signal__e e : Trigger.new) {
        events.add(e);
    }
    if (!events.isEmpty()) {
        System.enqueueJob(new SignalWebhookPublisher(events));
    }
}
