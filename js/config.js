/* config.js - settings the app owner can change without touching the code. */
window.APP_CONFIG = {
  appName: "IBD-Sentinel",
  version: "1.0.0",
  brand: "#1B4F72",
  // Shared Microsoft Form used to evaluate all the ABH 2027 AI agent apps; this app is pre-selected.
  // Add "IBD-Sentinel" as a choice in the form's "Which app" question so the pre-selection works.
  msFormsUrl: "https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=avQQIp-I0UecSYeCHmv1UQ3bz4pAts1IrL2vItohW7FUM1FKN0JERjNON0lPSEpMWU5CSFVDSzY1VS4u&r2f3eb0c5080a474b989b28d08591d169=%22IBD-Sentinel%22",
  feedbackEmail: "muthu.ramachandran@forti5.tech",
  disclaimer: "IBD-Sentinel is a research prototype for evaluation only. It is not a medical device, does not diagnose, and must not be used for real care decisions. Local IBD, stoma and shared-care protocols always take priority.",
};
