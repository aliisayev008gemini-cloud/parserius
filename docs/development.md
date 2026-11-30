# Development

How to work on Parserius: running the tests, the conventions the code follows, and the traps that
have already caught us.

## Layout

```
apps-script/lib/*.gs        Sheet back end (one global scope in Apps Script, loaded alphabetically)
apps-script/Stub.gs         Library mode only: the per-sheet stub that passes ctx to the library
apps-script/stub-appsscript.json   Library mode only: the stub's manifest
extension/                  Chrome MV3 extension (no build step, no dependencies)
tests/                      Node built-in test runner
  helpers/gas.js            Fake Apps Script: SpreadsheetApp, PropertiesService (9 KB value limit),
                            UrlFetchApp, Utilities, triggers, UI. Loads lib/*.gs with new Function.
  helpers/ext.js            Fake chrome.* (storage, runtime messages) to load extension files.
  fixtures/jobs.js          Sample jobs and preference sets (legacy author, Georgia, PM in Germany)
docs/                       This documentation; superpowers/ has the design spec and milestone plans
version.json                Latest sheet/extension versions, read by every dashboard from GitHub
```

There's nothing to install. Node 20 or newer is enough.

```sh
npm test            # = node --test tests/
```

On Windows Git Bash, if `node` isn't found: `export PATH="$PATH:/c/Program Files/nodejs"`.

## Testing approach

- **The sheet code runs in Node.** `tests/helpers/gas.js` concatenates `apps-script/lib/*.gs` in
  alphabetical order and evaluates it with fakes for every Google service, so the real files are
  tested, not copies. Use `loadLib({ props, serviceUrl, … })`, then `lib.call('setup')`,
  `lib.g('someGlobal')`, `lib.props`, `lib.ui.alerts` / `promptAnswers` / `dialogs`.
- **The extension runs in Node too.** `loadExt([...files], storage, { globals, onMessage })` gives
  `g(name)`, `sent` (messages to the background), and `listeners`.
- **Write the failing test first**, then the fix. Every bug fixed so far has a test named after the
  behaviour it protects.
- **Structural tests** guard the rules below: no top-level use of another file's constants, no
  Apps Script globals outside `defaultCtx_`, no interpolated `innerHTML` in the dashboard, and
  versions that agree across `api.gs`, `common.js`, `manifest.json` and `version.json`.

## Rules for sheet code

1. **Every entry point takes `ctx` and calls `ctx = resolveCtx_(ctx)` first.** Triggers, menu
   items and `doPost`/`doGet` receive an event object as the first argument; `resolveCtx_`
   replaces it with the real ctx.
2. **Never use `PropertiesService`, `ScriptApp`, `LockService`, `SpreadsheetApp.getActive()` or
   `getUi()` outside `defaultCtx_()`.** Use `ctx.props`, `ctx.script`, `ctx.lock()`, `ctx.ss`,
   `ctx.ui()`. (`SpreadsheetApp.newDataValidation()` and similar builders are fine.)
3. **No top-level code may depend on another file**, because the load order is alphabetical.
   Constants that use other constants must be computed inside functions.
4. **Unique function names across all files.** A duplicate silently replaces the other one.
5. **Anything written to a cell goes through `safe_()`**, so text starting with `=`, `+`, `-` or `@`
   isn't run as a formula.
6. **Web requests must answer fast** (about 30 s at most). Long work (fetching boards, AI runs) is
   queued with `runNowCore_` and runs from a one-off trigger.
7. **Script property values are limited to 9 KB.** Keep caches small: `estimateCost_` caches only
   the prices of models actually used.
8. **AI runs stop themselves at 4.5 minutes.** Apps Script kills a run at 6.

## Rules for the extension

1. **Only `background.js` calls the sheet** (`postToSheet`). Everything else sends
   `{type: 'sheet', body}` with `chrome.runtime.sendMessage`. Dashboard code uses `api(action, params)`.
2. **No Google cookies** on sheet requests (`credentials: 'omit'`). With several Google accounts
   signed in, cookies make Apps Script answer 404.
3. **Dashboard DOM only through `el()`** (text nodes) and `safeUrl()` for links.
4. **The content script never clicks Apply, Easy Apply, Save or Dismiss**, and stops for 24 h on any
   challenge or login page. Keep it that way.
5. **Line endings:** some files have CRLF. Scripts that edit files should normalise to LF first
   and write back carefully.

## Known traps (learned the hard way)

| Trap | What happens | What we do |
|---|---|---|
| `ScriptApp.getService().getUrl()` | It often returns an `/exec` URL whose deployment ID doesn't exist, so every request gets a 404. | **Connect extension** always asks the person to paste the URL from Manage deployments. |
| Web app versions | `/exec` runs the *deployed* version, not the saved code. | After changing code: Manage deployments → ✏️ → New version. Same URL. |
| "New deployment" vs "edit deployment" | Every New deployment gets a new URL. | Connect again after a new deployment. |
| Multiple Google accounts in Chrome | Requests carrying cookies get a 404. | `credentials: 'omit'`. |
| Old `Code.gs` left next to the new files | Duplicate `doPost`/`onOpen`; the last one loaded wins. | The README and setup guide say to delete it. |
| Old sheet code + new extension | Old code answers unknown actions as `add` with `{ok:true}`. | Version check; `api()` blocks everything but `info` when out of date. |
| "Make a copy" of a sheet | Script properties (token, key) are copied. | `claimSheet_` wipes them in the copy. |
| `replaceChildren(null)` | Shows the text "null". | Filter out empty items first. |

## Releasing

See [maintainer.md](maintainer.md): bump `CODE_VERSION` / `EXPECTED_SHEET_VERSION` /
`version.json` together for sheet changes, and `manifest.json` / `version.json` for the extension.

## Branches and commits

- One branch per milestone (`feature/m<N>-…`). Push it when the milestone is done.
- **The repository is public.** Never commit keys, tokens, connect codes, web app URLs, CVs,
  exported sheets or `parserius-backup-*.json`. Scan the diff before every push, for example:

  ```sh
  git diff main..HEAD | grep -nEi 'sk-or-|AKfycb|PRS1\.[A-Za-z0-9_-]{20}|-----BEGIN'
  ```

## Roadmap

From the design spec (section 8):

1. **Milestone 1, "it works for anyone we know" (built, branch `feature/m1-any-person`):**
   - preferences with the role catalog and generated rules
   - AI check built from the preferences
   - role-aware job boards
   - the dashboard and the sheet API
   - daily budget and cost log
   - connect code and version check
   - upgrade of the first install

   Still open: the library spike and template (see [maintainer.md](maintainer.md)). Until then,
   pasted code is the supported setup.
2. **Milestone 2, "a list worth reading":**
   - **built (branch `feature/m2-relocation`):**
     - relocation countries: on-site and hybrid jobs there count, with a visa-sponsorship check
     - data science and AI roles: an AI / LLM family, Spanish titles
     - new sources: Jobicy, Adzuna (optional key) and company career boards (Greenhouse, Lever, Ashby)
     - LinkedIn searches per relocation country
     - suggested Spain employers (verified company boards), fit score and CV tips, ranking,
       employer country and salary with a salary floor, letters in the posting's language,
       application tracker with follow-ups, daily email digest, cross-source duplicates
       (see [the plan](superpowers/plans/2026-11-30-spain-offer.md))
     - Arbeitnow was checked and dropped: almost all of its jobs are German-language DACH roles.
   - employment type; must-haves, deal-breakers and a company blocklist
   - CV import from PDF
   - letter language and on-request letters
   - CSV export
   - more sources: InfoJobs (Spain; needs an approved developer app), EURES
   - a LinkedIn search builder
3. **Milestone 3, "it learns what I like":**
   - 👍/👎 on jobs, used as examples in the AI prompt
   - a "why this score" line
   - applicant details for later
4. **Milestone 4, automated applying:** it gets its own design first. Today the app never applies.

The design behind milestone 1 is in
[superpowers/specs/2026-11-22-personal-profiles-and-dashboard-design.md](superpowers/specs/2026-11-22-personal-profiles-and-dashboard-design.md).
