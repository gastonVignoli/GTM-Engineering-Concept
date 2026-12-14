import { LightningElement, api, wire } from "lwc";
import { refreshApex } from "@salesforce/apex";
import { ShowToastEvent } from "lightning/platformShowToastEvent";
import getSignals from "@salesforce/apex/AccountSignalController.getSignals";
import requestRefresh from "@salesforce/apex/AccountSignalController.requestRefresh";

const PLAYS = {
    expansion: { label: "Expansion", cls: "slds-badge slds-theme_success" },
    churn_risk: { label: "Churn risk", cls: "slds-badge slds-theme_error" },
    renewal_prep: { label: "Renewal prep", cls: "slds-badge slds-theme_warning" },
    none: { label: "No play", cls: "slds-badge" }
};

export default class AccountSignalBrief extends LightningElement {
    @api recordId;
    account;
    error;
    refreshing = false;
    wired;

    @wire(getSignals, { accountId: "$recordId" })
    load(result) {
        this.wired = result;
        if (result.data) {
            this.account = result.data;
            this.error = undefined;
        } else if (result.error) {
            this.error = result.error.body ? result.error.body.message : "Could not load signals";
        }
    }

    get play() {
        return PLAYS[(this.account && this.account.Signal_Play__c) || "none"] || PLAYS.none;
    }
    get playLabel() {
        return this.play.label;
    }
    get playClass() {
        return this.play.cls;
    }
    get expansion() {
        return this.account.Expansion_Score__c ?? "-";
    }
    get risk() {
        return this.account.Risk_Score__c ?? "-";
    }
    get brief() {
        return this.account.AI_Brief__c;
    }
    get quality() {
        return this.account && this.account.Brief_Quality__c;
    }
    get qualityIcon() {
        const q = this.quality || "";
        if (q.startsWith("Passed")) return "utility:success";
        if (q.startsWith("AI brief blocked")) return "utility:warning";
        return "utility:error";
    }
    get hasBrief() {
        return Boolean(this.account && this.account.AI_Brief__c);
    }
    get updatedAt() {
        const v = this.account.Signals_Updated_At__c;
        return v ? new Date(v).toLocaleString() : "never";
    }

    async handleRefresh() {
        this.refreshing = true;
        try {
            await requestRefresh({ accountId: this.recordId });
            this.dispatchEvent(new ShowToastEvent({ title: "Refresh requested", message: "The brief updates in a few seconds.", variant: "success" }));
            // Give the engine a moment, then re-read.
            // eslint-disable-next-line @lwc/lwc/no-async-operation
            setTimeout(() => refreshApex(this.wired), 6000);
        } catch (e) {
            this.dispatchEvent(new ShowToastEvent({ title: "Refresh failed", message: e.body ? e.body.message : String(e), variant: "error" }));
        } finally {
            this.refreshing = false;
        }
    }
}
