# Architecture

How Parserius is built: the parts, how data flows between them, where everything is stored,
and why the code is shaped the way it is.

## The parts

```
                ┌────────────────────────── Chrome (one profile per person) ──────────────────────────┐
                │                                                                                      │
 LinkedIn tab ──┤ content.js ──(chrome.runtime message)──┐                                             │
                │                                        ▼                                             │
 Dashboard tab ─┤ dashboard.js + dash/*.js ──────▶ background.js ──── HTTPS POST (JSON, token) ────────┼──┐
 Popup ─────────┤ popup.js ──────────────────────────────┘     │                                       │  │
                │                                              └── GET version.json (GitHub, public) ──┼─▶ raw.githubusercontent.com
                └──────────────────────────────────────────────────────────────────────────────────────┘  │
                                                                                                          ▼
                ┌──────────────────────── Google (the person's own account) ───────────────────────────────┐
                │  Apps Script web app (doPost / doGet)  ──▶  lib/*.gs  ──▶  Google Sheet tabs             │
                │  Time triggers: processNewJobs (15 min), fetchBoards (6 h), runOnce (on demand)          │
                │      fetchBoards ──▶ Remotive, RemoteOK, WWR, Himalayas, Jobicy, Adzuna, company boards  │
                │      processNewJobs ──▶ OpenRouter (AI screening + cover letters)                        │
                └──────────────────────────────────────────────────────────────────────────────────────────┘
```

There is **no server** of ours. Each person has:

- **A Google Sheet** with the Apps Script code. It stores the jobs and settings, runs on a schedule,
  calls the job boards and the AI, and answers the extension through a web app URL.
- **The Chrome extension.** It reads LinkedIn job pages (optional), and its dashboard is the main
  way to see and control everything. It only ever talks to that person's own web app and, to check
  for updates, to this repository's public `version.json`.
- **An OpenRouter key**, stored only in the sheet's private script properties.

Nothing is shared between people. Two people means two sheets, two keys, two Chrome profiles.

## Job lifecycle

Every job, whatever its source, ends up as one row in the **Jobs** tab and moves through the
`AI status` column:

```
            ┌─ free rules fail ─────────────────▶ SKIPPED   (Reason says why; no AI cost)
 added ─────┤
            └─ free rules pass ─▶ NEW ─▶ AI ──┬─▶ MATCH     (+ Evidence quote + cover letter)
                                              ├─▶ CHECKED   (AI said no; Reason says why)
                                              └─▶ ERROR     (AI call failed; "Retry errors" → NEW)
```

1. **Collect.**
   - `fetchBoards` runs every 6 hours. It builds search queries from the person's roles
     (`boardQueries_`, at most 4 per board) and fetches the job boards: Remotive, RemoteOK, We Work
     Remotely, Himalayas, Jobicy (remote, by country), Jobgether (its documented jobs API; list data
     only, no descriptions), Adzuna (local job sites in the relocation countries; only with an API key),
     InfoJobs (official API, when Spain is involved; only with an existing InfoJobs app; registration may be closed), Relocate.me (job
     sitemap + the pages' JobPosting data, relocation countries only) and the company career boards
     listed in `company_boards`
     (Greenhouse, Lever and Ashby public APIs; only titles matching your roles are kept, up to 25
     boards per run).
   - The extension adds LinkedIn jobs one at a time with the `add` action.
   Each source is saved to the sheet as soon as it is fetched. Company boards stop after a 4-minute
   budget and the next run continues from the board that was left (`BOARD_CURSOR`). Greenhouse lists
   are fetched without descriptions; only jobs whose title passes `title_include` are fetched in full.
   The Log line breaks the pre-skipped jobs down by reason (too old, level, not your role, …).
2. **De-duplicate.** The job ID (`li:123`, `remotive:456`, …) must be new, and the same company +
   title (`sameJobKey_`: legal suffixes and gender tags ignored) must not have come from another source
   in the last 30 days. A known job that the free rules **skipped** (and you didn't mark) is revived as NEW
   when it passes them now, e.g. after you loosened the levels or the age limit. The extension also asks
   the sheet (`check`) which cards are already known by ID or by `company|title`, so it doesn't
   open them.
3. **Free rules** (`prefilter_` in `rules.gs`). Regexes generated from the preferences:
   age (not for company boards, whose jobs stay listed while open) → title must be one of your roles →
   title level/type not excluded → **in a relocation country? then it goes to the AI** → not on-site/hybrid →
   location allowed / priority / denied / "maybe" → description mentions somewhere you qualify.
   A job that fails gets `SKIPPED`, and its description isn't stored, which keeps the sheet small.
4. **AI screening** (`processNewJobs`). This runs every 15 minutes, takes up to `batch_size` NEW rows,
   and stops at 4.5 minutes because Apps Script allows 6. For each job:
   1. The free rules run again, so rule changes also apply to jobs still waiting.
   2. `classify_` sends the job and a prompt built from the preferences (`buildClassifyPrompt_`) to
      `filter_model`. The answer is JSON.
   3. `decideMatch_` decides. MATCH requires all of these: eligible (remote from the person's country
      with a quote, **or** a job in a relocation country whose visa answer is acceptable: `offered`, or
      `not_mentioned` when `visa_not_mentioned_ok`, or anything when `needs_visa_sponsorship` is no),
      role match, an allowed level, no excluded industry, and no required language the person doesn't
      speak. The **Eligible** column says `yes` (remote), `relocate` or `no`.
   4. For a MATCH, `assessFit_` asks `filter_model` to compare the full CV with the job (Score,
      Fit notes; a failure there never fails the job), then `writeLetter_` asks `letter_model`
      for a cover letter in the posting's language, using only the CV (Profile tab).
   5. Every checked job also gets `Employer` (the hiring company's country) and `Salary` when stated;
      `min_salary` turns a lower stated EUR salary into a blocker.
   6. After the batch, `maybeSendDigest_` emails the day's new matches once a day after
      `digest_hour`, when `digest_email` is set.
5. **Budget.** Every AI call adds a row to the **Cost** tab (OpenRouter returns the exact cost; if
   not, `estimateCost_` uses the model's price list). Once today's total reaches
   `daily_ai_budget_usd`, AI work stops until tomorrow (in the spreadsheet's timezone).
6. **You decide.** In the dashboard you read matches, edit or regenerate letters, apply yourself,
   and set `My status` (applied / skip / interview / rejected / offer). The app **never applies**.

## Where things are stored

| What | Where | Notes |
|---|---|---|
| Jobs, statuses, letters | Sheet → **Jobs** tab | 25 columns, see `COLS` in `core.gs`. `Description` is hidden. Columns added later (`Score`, `Employer`, `Salary`, `Fit notes`, `Status date`) come after it, so older sheets keep their data in place; `setup` writes their headers. |
| Open matches | Sheet → **Matches** tab | A `FILTER` formula over Jobs. It's only a view. |
| Preferences, settings, rule overrides | Sheet → **Settings** tab | Key / Value / What it does. `DEFAULT_SETTINGS` in `settings.gs`. |
| CV | Sheet → **Profile** tab, cell A2 | Plain text, up to 50 000 characters. |
| Activity | Sheet → **Log** tab | One row per run or event. |
| AI spend | Sheet → **Cost** tab | One row per AI call. Kept to about 5 000–6 000 rows. |
| OpenRouter key | Script properties `OPENROUTER_KEY` | Write-only from the dashboard. Never sent back. |
| InfoJobs app (optional) | Script properties `INFOJOBS_CLIENT_ID`, `INFOJOBS_CLIENT_SECRET` | Write-only (`setSourceKeys`), sent as HTTP Basic auth, never logged. |
| Adzuna key (optional) | Script properties `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Write-only (`setSourceKeys`). Never logged: Adzuna errors don't include the URL. |
| Extension token | Script properties `EXT_TOKEN` | Every request must carry it. |
| Web app URL | Script properties `WEB_APP_URL` | Only remembered. The connect code always uses the URL the person pastes. |
| Run state | Script properties `LAST_FETCH`, `LAST_AI`, `SOURCE_HEALTH`, `BUSY_UNTIL`, `RUN_ONCE`, `BUDGET_LOGGED`, `MODEL_PRICES`, `SHEET_ID`, `PREFS_SCHEMA`, `SOURCES_SCHEMA`, `DIGEST_DAY`, `DIGEST_SINCE` | |
| Web app URL + token (copy) | Chrome `storage.local` → `settings` | Set by the connect code. |
| LinkedIn searches and limits | Chrome `storage.local` → `settings.searches`, `settings.limits` | |
| LinkedIn session state | Chrome `storage.local` → `state` | Counters per day, cooldown, current session. |
| Cached free rules | Chrome `storage.local` → `rulesCache` | Used when the sheet can't be reached. |
| Checklist ticks | Chrome `storage.local` → `checklist` | "Models tested", "CV saved". |

## The sheet code (`apps-script/lib/`)

| File | Responsibility |
|---|---|
| `core.gs` | Tab names, the Jobs column layout (`COLS`, `C`), AI statuses (`ST`), `ctx` handling (`defaultCtx_`, `resolveCtx_`, `claimSheet_`), small helpers (`log_`, `safe_`, `getJson_`, `htmlToText_`, …). |
| `settings.gs` | `DEFAULT_SETTINGS` (every setting, its default and help text), `PREF_KEYS`, `RULE_KEYS`, reading and writing Settings and Profile, the upgrade from the first version (`migrate_`). |
| `roles.gs` | `ROLE_CATALOG`: 27 role families (title words, exclusions, job-board keywords and categories, LinkedIn query). `LEVEL_WORDS`, `ALWAYS_EXCLUDE_WORDS`, `selectedRoles_`. |
| `rules.gs` | The free rules: `COUNTRY_PLACES` (cities and regions per relocation country; Spain today), `generateRules_` (from preferences), `effectiveRules_` (a filled-in override wins if it's a valid regex), `prefilter_`. |
| `ai.gs` | `buildClassifyPrompt_`, `classify_`, `decideMatch_`, `writeLetter_`, `callLLM_` (OpenRouter, 3 tries on 429/5xx), cost and budget. |
| `boards.gs` | `boardQueries_`, `parseCompanyBoards_` and the fetchers (seven sources). `fetchBoards` records the health of each source. |
| `jobs.gs` | Adding jobs (`addJobs_`, lock-protected), `processNewJobs`, `retryErrors`, `reapplyRules`, the dashboard's job views. |
| `api.gs` | The web app: `doPost` routes `{token, action, …}` to the `ACTIONS` map. `doGet` is a health check. `CODE_VERSION`. See [api.md](api.md). |
| `menu.gs` | The `onEdit` simple trigger (stamps `Status date` when `My status` is edited by hand), the **Job Parser** sheet menu, `setup`, key and model test, schedule (triggers), "run now", **Connect extension**. |

Apps Script loads every `.gs` file into **one global scope**, in alphabetical order. So:

- Any file can call functions from any other file, at run time.
- **Top-level code must not use another file's constants**, because that file may not be loaded
  yet. `tests/structure.test.js` checks this.
- Function names must be unique across all files. If two files define the same function (for
  example an old `Code.gs` next to the new files), the one loaded last silently wins.

### `ctx`: why every entry point takes it

Every public function takes a `ctx`:

```js
{ __parserius: true, ss, props, script, lock(), ui() }
```

It's designed so the code can run as a shared **Apps Script library**. Inside a library,
`PropertiesService.getScriptProperties()`, `LockService.getScriptLock()` and `ScriptApp` can point
at the *library's* storage, which every user shares. That would leak keys and tokens between
people. So:

- Only `defaultCtx_()` in `core.gs` touches those globals.
- In library mode, the small `apps-script/Stub.gs` in each person's sheet builds the ctx from *that
  sheet's* storage and passes it to every `Parserius.<function>(…, ctx_())`.
- In **pasted-code mode** (all `lib/*.gs` files pasted straight into the sheet's Apps Script,
  which is how most people run it today), there's no stub. Triggers, menu items and the web app call
  `processNewJobs(e)`, `doPost(e)` and so on directly. `resolveCtx_(x)` sees that `x` isn't a ctx
  (it's a trigger or request event) and uses `defaultCtx_()`.

The library spike in [maintainer.md](maintainer.md) (checks 1–6) is still pending, so library mode
is not yet verified. **Pasted-code mode is the supported way to run Parserius.**

### Copies of a sheet

"File → Make a copy" also copies script properties. `claimSheet_` stores the sheet's own ID in
`SHEET_ID`. When the ID doesn't match (this sheet is a copy), it deletes the inherited token, key,
web app URL and run state, so a copy never uses someone else's secrets.

## The extension (`extension/`)

Manifest V3. Permissions: `storage`, plus host access to linkedin.com, script.google.com,
script.googleusercontent.com (where Apps Script redirects responses) and raw.githubusercontent.com.

| File | Role |
|---|---|
| `manifest.json` | Popup = `popup.html`, options page (opens in a tab) = `dashboard.html`, content script on `linkedin.com/jobs/*`. |
| `common.js` | Shared by everything: LinkedIn limits (`LIMITS`), the free rules on a LinkedIn card (`compileRules`, `cardSkipReason`, `getRules`), the connect code (`parseConnectCode`), versions, LinkedIn search helpers, session state. |
| `background.js` | Service worker. The **only** place that calls the sheet (`postToSheet`). Content scripts can't, because of CORS. Sends no Google cookies (`credentials: 'omit'`) and gives up after 60 s. Also fetches `version.json` and sets the badge. |
| `content.js` | Runs on LinkedIn job search pages. Reads cards, skips the ones the free rules reject or the sheet already has, opens the rest one by one with human-like pacing, reads the description and sends each job to the sheet. It **only** clicks job cards and the "Next page" button. It stops for 24 h on any captcha, security check or login page. |
| `popup.html/.js` | Status, Start, Stop, open the Dashboard. |
| `dashboard.html/.js/.css` | The dashboard shell: navigation, status bar, the "Getting started" checklist, and `api(action, params)`, which sends through `background.js`. |
| `dash/*.js` | One file per section: `matches`, `jobs`, `preferences`, `cv`, `linkedin`, `connection`, `log`. `dash/util.js` has the shared helpers (`el`, `safeUrl`, the checklist, form ↔ preferences). |

**Dashboard safety rules:**

- Everything is drawn with `el()`, which creates text nodes, never HTML from data.
- Links go through `safeUrl` (http/https only).
- `tests/dash-safety.test.js` fails if anyone uses `innerHTML` with interpolated values.

**Version check:** `info` returns the sheet's `CODE_VERSION`. If it isn't `EXPECTED_SHEET_VERSION`,
the dashboard shows a banner and `api()` refuses every action except `info`. This matters because
old sheet code treats an unknown action as an `add` and answers `{ok:true}`.

## Security model

- **The web app is public ("Anyone"), but useless without the token.** `doPost` rejects any request
  whose `token` isn't `EXT_TOKEN`. `doGet` only returns `{ok, service, version}`.
- **The connect code** (`PRS1.` + base64url of `{u: url, t: token}`) is the only secret the
  extension holds. **Dashboard → Connection → Make a new token** invalidates the old one.
- **The OpenRouter key** goes from the dashboard to the sheet with `setKey` and is never returned
  by any action.
- **Requests are sent as `text/plain`** to avoid a CORS preflight, which Apps Script can't answer.
- **Sharing:** anyone with *edit* access to the sheet can open Apps Script and read the script
  properties. Share the sheet view-only, or not at all.
- **This repository contains no secrets.** `.gitignore` blocks backups
  (`parserius-backup-*.json` holds the token), exports and saved pages.
