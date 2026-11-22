/**
 * Parserius — the small script inside your own Google Sheet.
 *
 * All the logic lives in the shared "Parserius" library (Extensions → Apps Script → Libraries).
 * This file only passes YOUR sheet's storage to it, so your key, token and jobs stay yours.
 * Don't change it; updates come from the library (bump its version under Libraries).
 */

function ctx_() {
  return {
    __parserius: true,
    ss: SpreadsheetApp.getActive(),
    props: PropertiesService.getScriptProperties(),
    script: ScriptApp,
    lock: () => LockService.getScriptLock(),
    ui: () => SpreadsheetApp.getUi(),
  };
}

// sheet menu and web app
function onOpen(e) { Parserius.onOpen(e, ctx_()); }
function doGet(e) { return Parserius.doGet(e, ctx_()); }
function doPost(e) { return Parserius.doPost(e, ctx_()); }

// menu items
function setup() { Parserius.setup(ctx_()); }
function setApiKey() { Parserius.setApiKey(ctx_()); }
function testOpenRouter() { Parserius.testOpenRouter(ctx_()); }
function installTriggers() { Parserius.installTriggers(ctx_()); }
function removeTriggers() { Parserius.removeTriggers(ctx_()); }
function retryErrors() { Parserius.retryErrors(ctx_()); }
function reapplyRules() { Parserius.reapplyRules(ctx_()); }
function showConnectCode() { Parserius.showConnectCode(ctx_()); }

// menu items and time triggers (a trigger's event argument is ignored)
function fetchBoards() { Parserius.fetchBoards(ctx_()); }
function processNewJobs() { Parserius.processNewJobs(ctx_()); }
function runOnce() { Parserius.runOnce(ctx_()); }
