# Maintainer guide

This guide is for the person who publishes Parserius for friends: the shared Apps Script library,
the template sheet, and releases. Friends don't need it.

## Library behaviour (verification pending)

The sheet code runs as an Apps Script **library**, and each friend's sheet has a small **stub**
(`apps-script/Stub.gs`). Inside a library, `PropertiesService.getScriptProperties()`,
`LockService.getScriptLock()` and triggers can point at the *library's* shared storage instead
of the friend's own. That would leak OpenRouter keys and tokens between people. So all library
code uses a `ctx` object passed in by the stub.

Run this 15-minute spike once, in your own Google account, and fill in the results below.

### Spike steps

1. Go to https://script.google.com and create a project named **ParseriusSpike-Lib**. Paste:

   ```js
   function put(ctx, v) { ctx.props.setProperty('SPIKE', v); }
   function get(ctx) { return ctx.props.getProperty('SPIKE'); }
   function getDirect() { return PropertiesService.getScriptProperties().getProperty('SPIKE'); }
   function mkTrigger(ctx) { ctx.script.newTrigger('spikeTick').timeBased().after(60 * 1000).create(); }
   function url(ctx) { return ctx.script.getService().getUrl(); }
   function lockHold(ctx) { const l = ctx.lock(); l.waitLock(1000); Utilities.sleep(20000); l.releaseLock(); }
   function lockTry(ctx) { const l = ctx.lock(); return l.tryLock(1000); }
   function ui(ctx) { SpreadsheetApp.newDataValidation(); HtmlService.createHtmlOutput('x'); return !!ctx.ui(); }
   ```

   Then click **Deploy → New deployment → Library** and copy the **Script ID** (Project Settings).
2. Create two spreadsheets, **Spike A** and **Spike B**. In each one, open **Extensions → Apps
   Script**, click **Libraries +**, paste the Script ID, choose the latest version, and set the
   identifier to `Lib`. Paste:

   ```js
   const ctx_ = () => ({ __parserius: true, ss: SpreadsheetApp.getActive(),
     props: PropertiesService.getScriptProperties(), script: ScriptApp,
     lock: () => LockService.getScriptLock(), ui: () => SpreadsheetApp.getUi() });
   function spikeTick() { SpreadsheetApp.getActive().getSheets()[0].appendRow([new Date(), 'tick']); }
   function t1() { Lib.put(ctx_(), 'from-' + SpreadsheetApp.getActive().getName()); }
   function t2() { Logger.log('ctx: ' + Lib.get(ctx_()) + ' | direct: ' + Lib.getDirect()); }
   function t3() { Lib.mkTrigger(ctx_()); }
   function t4() { Logger.log(Lib.url(ctx_())); }
   function t5() { Lib.lockHold(ctx_()); }
   function t6() { Logger.log(Lib.lockTry(ctx_())); }
   function t7() { Logger.log(Lib.ui(ctx_())); }
   function doGet() { return ContentService.createTextOutput('ok'); }
   ```
3. Run these and note what happens:
   - **Check 1:** run `t1` in A, then `t2` in B. Expected if safe: `ctx: null` in B. `direct:`
     shows whether the hazard is real.
   - **Check 2:** run `t3` in A. Look at A's **Triggers** page and, after 1–2 minutes, at A's
     sheet. Expected: a trigger in A, and a `tick` row in A's sheet.
   - **Check 3:** deploy A as a **Web app** (Execute as me, Anyone), then run `t4` in A. Note
     whether it logs the `/exec` URL, a `/dev` URL, or `null`.
   - **Check 4:** run `t5` in A, and within 20 s run `t6` in A (expected: `false`) and `t6` in B
     (expected: `true`).
   - **Check 5:** open sheet A, then run `t7` from the menu or the editor. Expected: `true` and
     no error.

### Results

| Check | Result | Date |
|---|---|---|
| 1 Script properties isolated via ctx | pending | |
| 2 Trigger via ctx.script lands in the friend's project | pending | |
| 3 `getService().getUrl()` returns `/exec` | pending | |
| 4 Lock via ctx is per sheet | pending | |
| 5 SpreadsheetApp builders, HtmlService, getUi work in library | pending | |

### What the code does when a check fails

- **Check 1 or 4 fails:** stop. The library approach is unsafe; ship the pasted-code version only.
- **Check 2 fails:** move trigger creation into `Stub.gs`. The library would still list and
  delete triggers via `ctx.script`.
- **Check 3 fails:** nothing to change. "Connect extension" already asks for the web app URL once
  when it can't read an `/exec` URL by itself.
- **Check 5 fails:** pass `SpreadsheetApp` and `HtmlService` in `ctx` as well.
