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
   - **Check 6:** in sheet A run `t1`, then **File → Make a copy** of sheet A, open the copy's Apps
     Script and run `t2`. Note whether the copy still sees `from-Spike A`, i.e. whether script
     properties are copied along with the sheet. Parserius handles either case: each sheet stores its own
     ID, and a copy drops the inherited token, key and web app URL on its first run.

### Results

| Check | Result | Date |
|---|---|---|
| 1 Script properties isolated via ctx | pending | |
| 2 Trigger via ctx.script lands in the friend's project | pending | |
| 3 `getService().getUrl()` returns `/exec` | pending | |
| 4 Lock via ctx is per sheet | pending | |
| 5 SpreadsheetApp builders, HtmlService, getUi work in library | pending | |
| 6 Script properties are copied with "Make a copy" | pending | |

### What the code does when a check fails

- **Check 1 or 4 fails:** stop. The library approach is unsafe; ship the pasted-code version only.
- **Check 2 fails:** move trigger creation into `Stub.gs`. The library would still list and
  delete triggers via `ctx.script`.
- **Check 3 fails:** nothing to change. "Connect extension" never relies on `getUrl()`: it always
  asks for the URL from Manage deployments, because `getUrl()` was seen returning an `/exec` URL
  that gives a 404.
- **Check 5 fails:** pass `SpreadsheetApp` and `HtmlService` in `ctx` as well.

## Publish the library

1. Create an Apps Script project named **Parserius** at https://script.google.com.
2. Create one script file per file in `apps-script/lib/` (`ai`, `api`, `boards`, `core`, `jobs`,
   `menu`, `roles`, `rules`, `settings`) and paste each file's content. Keep the alphabetical order.
3. In **Project Settings**, tick *Show "appsscript.json"* and make sure `"runtimeVersion": "V8"`.
4. Click **Deploy → New deployment → Library**, add a description such as `v2`, then **Deploy**.
5. Click **Share** and give friends **Viewer** access, or "Anyone with the link: Viewer". A library
   can only be used by people who can view it. Viewers can't change it.
6. Copy the **Script ID** from Project Settings. The template stub needs it.

## Make the template sheet

1. Create a new sheet named **Parserius (template)**.
2. Open **Extensions → Apps Script**. Replace `Code.gs` with `apps-script/Stub.gs`.
3. Show `appsscript.json` (Project Settings) and replace it with `apps-script/stub-appsscript.json`,
   putting the library's Script ID in `libraryId`. Alternatively, add the library through
   **Libraries +** with the identifier `Parserius`.
4. Back in the sheet, reload and run **Job Parser → 1. Setup** (this creates the tabs). **Don't** set an
   OpenRouter key, run **Connect extension** or deploy a web app on the template: it's a blank starting
   point. (If you did, copies drop that token, key and URL on their first run anyway.)
5. Share the template as "Anyone with the link: Viewer". Hand out its link with `/edit…` replaced
   by `/copy`: opening that link offers **Make a copy**, which copies the stub too.

Each friend's copy then needs one **Deploy → New deployment → Web app** (Execute as: Me, Who has
access: Anyone). Copies don't carry deployments.

## Release an update

**Sheet code:**
1. Change `apps-script/lib/*.gs`, run `npm test`, and bump `CODE_VERSION` in `lib/api.gs`.
2. Paste the changed files into the library project and **Deploy → Manage deployments → Edit →
   New version**.
3. Bump `"sheet"` in `version.json` and write one line of `notes`, then push to `main`. Friends'
   dashboards read this file and show "Update available".
4. Friends update in **Extensions → Apps Script → Libraries → Parserius → Version → (new number)
   → Save**. Their web app URL stays the same.

**Extension:**
1. Bump `"version"` in `extension/manifest.json` and `"extension"` in `version.json`.
2. Upload a ZIP of the `extension/` folder to the Chrome Web Store (if listed), or attach it to a
   GitHub release.

`tests/stub.test.js` fails if `version.json` and the code disagree.

## Chrome Web Store (unlisted)

- It costs a one-time $5 for a developer account (https://chrome.google.com/webstore/devconsole).
- Choose **Visibility: Unlisted**. Only people with the link can install it, and it updates
  automatically.
- Privacy-practices answers:
  - The extension sends data only to the user's own Google Apps Script web app.
  - It reads `version.json` from this repository.
  - It does not use remote code.
  - It does not sell or transfer data.
- Review can reject an extension that automates LinkedIn. If that happens, ship ZIP releases
  instead: friends use **chrome://extensions → Developer mode → Load unpacked**, and the dashboard
  tells them when a new ZIP is out.

## Pasted-code fallback (no library)

If the library is unavailable (for example, the maintainer's account is gone), a friend can run the
code directly:
1. In their sheet's Apps Script, delete the stub.
2. Remove the Parserius library under **Libraries**.
3. Create one script file per `apps-script/lib/*.gs` file, in alphabetical order, and paste each one.
4. Save, reload the sheet, and run **Setup**.

The code detects that it isn't running as a library and uses the sheet's own storage. The web app
deployment and token keep working.
