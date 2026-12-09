trigger AccountSignalTrigger on Account (after insert, after update) {
    AccountSignalTriggerHandler.publishChanges(Trigger.new, Trigger.oldMap);
}
