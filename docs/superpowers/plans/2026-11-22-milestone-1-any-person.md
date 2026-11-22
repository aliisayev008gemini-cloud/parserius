# Milestone 1 — "It works for anyone we know" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Parserius from a one-person tool into one that any person we know can set up for any kind of role, controlled from a dashboard in the Chrome extension, with a daily AI budget and a shared update path.

**Architecture:**
- **Sheet side:** the Apps Script code moves into a library (`apps-script/lib/*.gs`) whose every entry point takes a `ctx` object. A ~40-line stub in each person's sheet passes its own storage, lock and trigger service, so nothing is shared between people. The rules, the AI prompt and the job-board queries are generated from per-person preferences stored in the `Settings` tab. `doPost` becomes an action router that the dashboard uses.
- **Extension side:** gains a full-tab dashboard (`dashboard.html` + `extension/dash/*.js`) and reads its LinkedIn card rules from the sheet.

**Tech Stack:** Google Apps Script (V8), Chrome extension MV3, plain JavaScript (no framework, no bundler), Node 20+ built-in test runner (`node --test`, no npm dependencies) for tests.

**Spec:** `docs/superpowers/specs/2026-11-22-personal-profiles-and-dashboard-design.md` (milestone 1 = spec §8.1). Read the spec before any task.

## Global Constraints

- Work on branch `feature/m1-any-person`, never on `main`.
- No build step, no bundler, no npm runtime dependencies. `package.json` exists only to hold `"test": "node --test tests/"`.
- Node ≥ 20 for tests only (built-in `node:test`, `node:assert/strict`, `node:vm`).
- **Library code** (`apps-script/lib/*.gs`) never references `PropertiesService`, `ScriptApp`, `LockService` or `SpreadsheetApp.getActive` anywhere except inside `function defaultCtx_()`. It uses `ctx.props`, `ctx.script`, `ctx.lock()`, `ctx.ss`, `ctx.ui()` instead. (Spec §7.12: inside a library these globals point at storage shared by every user.)
- **No load-time references across files:** no top-level statement in one `.gs` file may use a value from another `.gs` file (Apps Script file load order). Cross-file use happens only inside function bodies.
- Jobs tab: existing column order is unchanged; milestone 1 adds **no** Jobs columns.
- **The OpenRouter key is write-only.** No action, log line or error message ever returns it.
- `CODE_VERSION = 2` (sheet). Extension `manifest.json` version `2.0.0`, and `EXPECTED_SHEET_VERSION = 2`.
- The extension never clicks Apply, Easy Apply, Save or Dismiss (unchanged rule).
- **Dashboard text:** all job text (titles, companies, locations, descriptions, letters, log lines) is inserted with `textContent` or `escapeHtml()`. It is never put into `innerHTML` raw.
- Plain-language UI copy, same tone as the README ("Paused: tab not visible.").
- Connect code format: `PRS1.` + base64url(JSON `{"u": webAppUrl, "t": token}`), padding allowed.
- LinkedIn default search location: Worldwide `geoId=92000000`, `f_TPR=r604800`.

## Review Focus

1. **Job text containing HTML or script:**
   - **Example input:** a title like `<img src=x onerror=…>`.
   - **Expected:** the dashboard shows it as text. An extension page that runs it could steal the token.
   - **Tests:** Task 13 (`escapeHtml` test + a source scan that forbids interpolated `innerHTML`).
2. **Preference values containing regex characters:**
   - **Example inputs:** `C++`, `U.S.`, `Node.js`, `(Remote)`, `.NET`.
   - **Expected:** they match literally and never throw.
   - **Tests:** Task 2.
3. **A trigger passes an event object as the first argument:**
   - **Example:** a time-driven trigger calls `processNewJobs(e)` in pasted-code mode.
   - **Expected:** the code ignores the event object and uses `defaultCtx_()`.
   - **Tests:** Task 1.
4. **A hand-edited Settings tab:**
   - **Example inputs:** blank keys, spaces around keys, numbers stored as numbers, an invalid override regex.
   - **Expected:** no crash. An invalid override falls back to the generated rule and logs it, instead of silently skipping every job.
   - **Tests:** Task 3.
5. **The dashboard talks to old sheet code:**
   - **What happens:** the old `doPost` treats unknown actions as `add` and answers `{ok:true, added:0}`.
   - **Expected:** the dashboard says "Your sheet code is out of date" and never treats that answer as success.
   - **Tests:** Task 13 (`checkCompat`).

---

## File structure

```
package.json                         test script only
version.json                         { "sheet": 2, "extension": "2.0.0", "notes": "..." } — read by dashboards
apps-script/
  lib/core.gs                        constants, ctx, sheet/log/text helpers
  lib/settings.gs                    DEFAULT_SETTINGS, getSettings_, saveSettings_, list parsing, prefs check
  lib/roles.gs                       ROLE_CATALOG, LEVEL_WORDS, ALWAYS_EXCLUDE_WORDS, selectedRoles_
  lib/rules.gs                       listToRegex_, generateRules_, effectiveRules_, prefilter_
  lib/ai.gs                          prompt template, classify_, decideMatch_, writeLetter_, callLLM_, cost + budget
  lib/boards.gs                      boardQueries_, the four fetchers, fetchBoards
  lib/jobs.gs                        addJobs_, toRow_, processNewJobs, retry/reapply cores, job queries
  lib/api.gs                         doGet, doPost router, action handlers
  lib/menu.gs                        onOpen, setup + migrate_, menu wrappers, schedule, runOnce, connect code
  Stub.gs                            the template sheet's bound script (calls the library)
  stub-appsscript.json               manifest for the stub project (library dependency)
extension/
  manifest.json                      v2.0.0, options page, raw.githubusercontent.com host
  common.js                          + compileRules, cardSkipReason, rules cache, parseConnectCode, versions, searches
  background.js                      + request timeout
  content.js                         uses sheet rules via common.js
  popup.html / popup.js              slimmed: status, Start, Stop, Dashboard
  dashboard.html / dashboard.css     shell
  dashboard.js                       nav, status bar, api(), checklist
  dash/util.js                       escapeHtml, el(), checkCompat, buildChecklist, fmt helpers (pure)
  dash/connection.js  dash/matches.js  dash/jobs.js  dash/preferences.js
  dash/cv.js  dash/linkedin.js  dash/log.js
docs/maintainer.md                   library/template/release how-to + spike results
tests/
  helpers/gas.js                     loads lib/*.gs into a vm with Apps Script fakes
  helpers/ext.js                     loads common.js / dash/util.js into a vm with a chrome fake
  fixtures/jobs.js                   legacy-behaviour fixtures
  *.test.js                          one file per task area (named in each task)
```

---

### Task 0: Prerequisites and the library spike

**Files:**
- Create: `docs/maintainer.md`

This task is manual and has no code tests. Tasks 1–9 don't depend on its outcome; Task 10 does.

- [ ] **Step 1: Install Node 20 LTS** (ask the user first; it installs software). Run `winget install OpenJS.NodeJS.LTS`, open a new shell, then run `node --version`. Expected: `v20.x` or newer.
- [ ] **Step 2: Create the branch.** Run `git checkout -b feature/m1-any-person`.
- [ ] **Step 3: Run the library spike** in the maintainer's Google account:
  - **Setup:**
    - Create Apps Script project **ParseriusSpike-Lib** containing one file. Its functions are `put(ctx, v)`, `get(ctx)`, `mkTrigger(ctx)` and `url(ctx)`:
      - `put` and `get` read and write `ctx.props`.
      - `mkTrigger` creates a 1-minute one-off trigger for handler `spikeTick` via `ctx.script`.
      - `url` returns `ctx.script.getService().getUrl()`.
    - Also give `get` a second, *bad* variant `getDirect()` that reads `PropertiesService.getScriptProperties()` directly.
    - Deploy a library version.
    - Create two spreadsheets, A and B. Each gets a bound stub that includes the library. Each stub has a `ctx_()` like Stub.gs (Task 10) and a `spikeTick()` that appends a row to the sheet.
  - **Record answers to these five checks:**
    1. Does `put` from A and then `get` from B return empty (isolated) — and does `getDirect` show shared values (the hazard is real)?
    2. Does the trigger created by `mkTrigger(ctx)` in A appear in A's triggers and fire A's `spikeTick`?
    3. After deploying A as a web app, does `url(ctx)` return the `/exec` URL? Or `/dev`, or null?
    4. Does `ctx.lock()` (stub's `LockService.getScriptLock()`) used inside the library block a second execution in A but not in B?
    5. Does `SpreadsheetApp.newDataValidation()`, `HtmlService` and `getUi()` work from library code?
- [ ] **Step 4: Write `docs/maintainer.md`.** Section "Library behaviour (verified YYYY-MM-DD)" holds the five answers and the decisions they force:
  - If check 2 fails, Stub.gs creates the triggers itself, and `ctx.script` is only used for `getProjectTriggers`/`deleteTrigger`.
  - If check 3 fails, the connect-code flow always asks for the URL once.
- [ ] **Step 5: Commit**

```bash
git add docs/maintainer.md
git commit -m "docs: record Apps Script library spike results"
```

---

### Task 1: Test harness and splitting `Code.gs` into a ctx-based library (no behaviour change)

**Files:**
- Create: `package.json`, `tests/helpers/gas.js`, `tests/fixtures/jobs.js`, `tests/core.test.js`, `tests/structure.test.js`, `tests/prefilter-legacy.test.js`
- Create: `apps-script/lib/{core,settings,roles,rules,ai,boards,jobs,api,menu}.gs` (roles.gs may start empty)
- Delete: `apps-script/Code.gs` (use `git mv` to `lib/core.gs` first, then split, so history follows)

**Interfaces:**
- Produces:
  - `defaultCtx_() → Ctx`, where `Ctx = { __parserius: true, ss, props, script, lock: () => Lock, ui: () => Ui }`.
  - `resolveCtx_(x) → Ctx`: returns `x` if `x && x.__parserius === true`, else `defaultCtx_()`.
  - **Signature changes:** `getSettings_(ctx)`, `getProfile_(ctx)`, `ensureToken_(ctx)`, `sheet_(ctx, name)`, `log_(ctx, fn, msg)`, `addJobs_(ctx, list)`, `classify_(job, s, key, ctx)`, `writeLetter_(job, profile, s, key, ctx)`, `callLLM_(ctx, key, model, system, user, opts)`, `countStatus_(sh, status)`, `idColumn_(sh)`.
  - **Entry points that may receive a ctx:**
    - `processNewJobs(ctx?)`, `fetchBoards(ctx?)`
    - `doPost(e, ctx?)`, `doGet(e, ctx?)`, `onOpen(e, ctx?)`
    - `setup(ctx?)`, `setApiKey(ctx?)`, `testOpenRouter(ctx?)`, `installTriggers(ctx?)`, `removeTriggers(ctx?)`
    - `retryErrors(ctx?)`, `reapplyRules(ctx?)`, `showToken(ctx?)`

    Each one starts with `ctx = resolveCtx_(ctx)`. For `doPost`, `doGet` and `onOpen`, the ctx is the 2nd argument.
  - **Test helper:**
    - `loadLib({ sheets?, props?, routes? }) → { ctx, ss, props, fetches, g(name), call(fn, ...args), values(sheetName) }`.
    - `sheets` maps tab name → 2-D array including the header row.
    - `routes` maps a URL prefix → `{ code?, body }`, or `(url, params) => ({code, body})`.
    - `g(name)` evaluates a top-level name in the vm. Top-level `const`s are not context properties; use `vm.runInContext(name, context)`.

**File mapping** (move code as-is except for the signature changes above):

| File | Gets |
|---|---|
| `core.gs` | `TABS`, `COLS`, `C`, `ST`, `defaultCtx_`, `resolveCtx_`, `sheet_`, `getOrCreate_`, `log_`, `safe_`, `re_`, `colLetter_`, `json_`, `htmlToText_`, `parseJson_`, `ageDays_`, `dupKey_`, `idColumn_`, `countStatus_`, `getJson_`, `ensureToken_` |
| `settings.gs` | `DEFAULT_SETTINGS`, `DEFAULT_PROFILE`, `getSettings_`, `getProfile_` |
| `rules.gs` | `prefilter_` |
| `ai.gs` | `CLASSIFY_SYSTEM`, `classify_`, `writeLetter_`, `callLLM_` |
| `boards.gs` | `fetchBoards`, `fetchRemotive_`, `fetchRemoteOK_`, `fetchWWR_`, `fetchHimalayas_` |
| `jobs.gs` | `addJobs_`, `toRow_`, `processNewJobs`, `retryErrors`, `reapplyRules`, `normalizeExternal_` |
| `api.gs` | `doPost`, `doGet` |
| `menu.gs` | `onOpen`, `setup`, `setApiKey`, `testOpenRouter`, `installTriggers`, `removeTriggers`, `removeTriggers_`, `showToken` |

- [ ] **Step 1: Write `package.json`** with `{"private": true, "scripts": {"test": "node --test tests/"}}`.
- [ ] **Step 2: Write `tests/helpers/gas.js`.**
  - **Loading:** reads every `apps-script/lib/*.gs` in alphabetical order and runs them as one script in a `vm` context.
  - **Fake globals:** `SpreadsheetApp` (builders `newDataValidation`, `newConditionalFormatRule`, `WrapStrategy`), `PropertiesService`, `ScriptApp`, `LockService`, `UrlFetchApp`, `Utilities`, `XmlService`, `ContentService`, `HtmlService`, `Logger`, `Session`.
    - `XmlService` is a minimal RSS parser that is enough for `fetchWWR_`.
    - `Utilities` covers `getUuid`, a no-op `sleep`, `formatDate` for `yyyy-MM-dd` / `HH:mm` / `yyyy-MM-dd HH:mm`, `base64EncodeWebSafe` and `base64DecodeWebSafe`.
  - **Fake sheets:** a `FakeSheet` implements `getRange(row, col, nRows=1, nCols=1)` and `getRange('A2')` with `getValues`/`setValues`/`getValue`/`setValue`/`setFormula`, plus `getLastRow`, `getMaxRows` (= max(1000, lastRow)), `appendRow`, `deleteRows`, `clear` and `getName`.
  - **Chainable no-ops:** any other method on a sheet, a range or a builder returns its receiver. Use a `Proxy`.
  - **`ctx` returned by `loadLib`:** uses the same fakes, has `__parserius: true`, and `lock()` returns `{waitLock(){}, releaseLock(){}}`.
  - **Fake spreadsheet:** `getSheetByName`, `insertSheet`, `getSheets`, `deleteSheet`, `setActiveSheet`, and `getSpreadsheetTimeZone()` → `'UTC'`.
- [ ] **Step 3: Write `tests/fixtures/jobs.js`.** It exports `LEGACY_CASES`: `{ name, job: {title, location, description?, posted?}, skip: boolean }[]`. Use exactly these cases, all checked against the current `DEFAULT_SETTINGS`. `posted` for "old" is an ISO date 10 days before now.

| name | title | location | description | skip |
|---|---|---|---|---|
| worldwide | DevOps Engineer | Worldwide | | false |
| senior | Senior DevOps Engineer | Worldwide | | true |
| other-role | Frontend Developer | Worldwide | | true |
| usa | Platform Engineer | USA | | true |
| usa-or-ww | Platform Engineer | USA or Worldwide | | false |
| onsite | SRE | Limassol, Cyprus (On-site) | | true |
| priority | Site Reliability Engineer | Nicosia, Cyprus | | false |
| maybe | MLOps Engineer | Europe | | false |
| desc-allow | Cloud Engineer | Toronto, Ontario | We hire anywhere in EMEA | false |
| desc-none | Cloud Engineer | Toronto, Ontario | Office based role | true |
| old | DevOps Engineer | Remote | (posted 10 days ago) | true |
| lead | Lead SRE | EMEA | | true |
| junior | Junior Platform Engineer | Azerbaijan | | true |
| no-loc | Kubernetes Engineer | (empty) | | false |
| india | DevOps Engineer | India | | true |

- [ ] **Step 4: Write the failing tests.**

```js
// tests/prefilter-legacy.test.js
for (const c of LEGACY_CASES) test(`legacy prefilter: ${c.name}`, () => {
  const { g, ctx } = loadLib({ sheets: { Settings: [['Key','Value','What it does']] } });
  const s = g('getSettings_')(ctx);
  assert.equal(!!g('prefilter_')(c.job, s), c.skip);
});

// tests/core.test.js
test('ageDays_ parses relative and ISO dates', () => {
  assert.equal(g('ageDays_')('3 days ago'), 3);
  assert.equal(g('ageDays_')('2 weeks ago'), 14);
  assert.equal(g('ageDays_')(''), null);
  assert.ok(Math.abs(g('ageDays_')(isoDaysAgo(5)) - 5) < 1);
});
test('parseJson_ strips code fences', () => assert.deepEqual(g('parseJson_')('```json\n{"a":1}\n```'), { a: 1 }));
test('safe_ escapes formula starts', () => assert.equal(g('safe_')('=1+1'), "'=1+1"));
test('trigger event object is not treated as ctx', () => {
  const { g } = loadLib({});
  assert.equal(g('resolveCtx_')({ authMode: 'FULL', triggerUid: '1' }).__parserius, true); // came from defaultCtx_
  const mine = { __parserius: true, marker: 1 };
  assert.equal(g('resolveCtx_')(mine), mine);
});
test('setup creates all tabs', () => {
  const { call, ss } = loadLib({});
  call('setup');               // no ctx → defaultCtx_ (fakes)
  for (const t of ['Jobs','Matches','Profile','Settings','Log']) assert.ok(ss.getSheetByName(t));
});

// tests/structure.test.js
test('library never touches shared Apps Script storage', () => {
  const src = readAllLib().replace(/function defaultCtx_\(\)\s*\{[\s\S]*?\n\}/, '');
  assert.doesNotMatch(src, /\b(PropertiesService|ScriptApp|LockService)\b|SpreadsheetApp\.getActive/);
});
test('no load-time cross-file references', () => {
  // each lib file alone must load in an empty vm (functions may reference others, top level may not)
  for (const f of libFiles()) assert.doesNotThrow(() => runAlone(f));
});
```

- [ ] **Step 5: Run the tests.** Run `node --test tests/`. Expected: FAIL (lib files don't exist yet).
- [ ] **Step 6: Split the code.** `git mv apps-script/Code.gs apps-script/lib/core.gs`, then move functions per the mapping table and apply the signature changes. Replace every `PropertiesService.getScriptProperties()` with `ctx.props`, `ScriptApp` with `ctx.script`, `LockService.getScriptLock()` with `ctx.lock()`, `SpreadsheetApp.getActive()` with `ctx.ss`, and `SpreadsheetApp.getUi()` with `ctx.ui()`. Thread `ctx` through every caller.
- [ ] **Step 7: Run the tests.** Run `node --test tests/`. Expected: PASS, with all 15 legacy cases green.
- [ ] **Step 8: Commit**

```bash
git add -A package.json tests apps-script
git commit -m "refactor: split sheet code into ctx-based library files with tests"
```

---

### Task 2: Role catalog and rule generation

**Files:**
- Modify: `apps-script/lib/roles.gs`, `apps-script/lib/rules.gs`
- Test: `tests/rules.test.js`

**Interfaces:**
- Produces:
  - **`ROLE_CATALOG: RoleFamily[]`.** `RoleFamily = { id, label, group, titleWords: string[], notWords: string[], allowWords: string[], keywords: string[], remotive: string[], wwr: string[], linkedin: string }`.
    - `keywords`: search words for the Remotive search, RemoteOK tags and Himalayas `q`.
    - `remotive`: Remotive category slugs.
    - `wwr`: WWR category slugs.
    - `linkedin`: keyword string for LinkedIn.
  - **`LEVEL_WORDS`:**
    - `junior: ['junior','jr','jr.','intern','internship','trainee','graduate','entry level','entry-level']`
    - `senior: ['senior','sr','sr.','staff','principal']`
    - `lead: ['lead','head of','manager','director','vp','vice president']`
  - **`ALWAYS_EXCLUDE_WORDS`** = `['architect','sales','recruit','recruiter','recruiting','account exec','account executive','support specialist']`.
  - **`selectedRoles_(s) → { families: RoleFamily[], free: string[] }`.** Splits `s.target_roles` with `listSetting_`. Each item matches a family by `id` or by `label`, case-insensitive. Unmatched items go to `free`. Families keep the order the user listed.
  - **`listToRegex_(items: string[]) → string`.**
    - Escapes regex specials in each item and turns runs of spaces into `\s+`.
    - Returns `(?<![a-z0-9])(?:a|b|…)(?![a-z0-9])`.
    - An empty list returns `(?!)` (never matches).
  - **`generateRules_(s) → Rules`.** `Rules = { title_include, title_exclude, location_allow, location_deny, location_priority, location_maybe, description_allow, workplace_deny }` (all regex strings).
    - `title_include` = all `titleWords` of the selected families + `free`.
    - `title_exclude` is built from:
      - `LEVEL_WORDS[l]` for each of `junior`/`senior`/`lead` that is **not** in `allowed_levels`
      - `ALWAYS_EXCLUDE_WORDS`
      - all `notWords`

      Then it removes all `allowWords` and every word that appears in `title_include`'s word list.
    - `location_allow` = `['worldwide','anywhere','global', ...regions_include_me, candidate_country]`.
    - `location_deny` = `places_exclude_me`.
    - `location_priority` = `priority_locations`.
    - `location_maybe` = `['remote','utc','gmt','time zone','timezone','cet','cest','eet','europe','eu','european','emea', ...regions_include_me, candidate_country]`.
    - `description_allow` = `['worldwide','anywhere', ...regions_include_me, candidate_country]`.
    - `workplace_deny` = the fixed string `\bon-?site\b|\bhybrid\b|in[- ]office` (work modes come in milestone 2).
  - `listSetting_(v) → string[]`, in `settings.gs`: splits on commas and newlines, trims, drops empties, and accepts non-strings.

**Catalog content (pinned):**
- **The 26 ids, in this order:** `backend, frontend, fullstack, mobile, embedded, game, devops, platform, sre, cloud-infra, security, data-eng, data-science, ml-eng, data-analyst, qa, product-management, design, support, sales, marketing, project-management, hr, finance, tech-writing, it-support`.
- **Families whose words are pinned (they reproduce the current author's behaviour):**
  - `devops`:
    - `titleWords ['devops','dev ops','kubernetes']`
    - `keywords ['devops']`
    - `remotive ['devops']`
    - `wwr ['remote-devops-sysadmin-jobs']`
    - `linkedin 'devops'`
  - `platform`:
    - `titleWords ['platform']`
    - `keywords ['platform engineer']`
    - `remotive ['devops']`
    - `wwr ['remote-devops-sysadmin-jobs']`
    - `linkedin '"platform engineer"'`
  - `sre`:
    - `titleWords ['sre','site reliability','reliability engineer']`
    - `keywords ['sre','site reliability']`
    - `remotive ['devops']`
    - `wwr ['remote-devops-sysadmin-jobs']`
    - `linkedin 'SRE'`
  - `ml-eng`:
    - `titleWords ['mlops','ml ops','ml platform','ml infrastructure','machine learning engineer','ml engineer']`
    - `keywords ['mlops']`
    - `remotive []`
    - `wwr []`
    - `linkedin 'mlops'`
  - `cloud-infra`:
    - `titleWords ['infrastructure engineer','cloud engineer']`
    - `keywords ['cloud engineer']`
    - `remotive ['devops']`
    - `wwr ['remote-devops-sysadmin-jobs']`
    - `linkedin '"cloud engineer"'`
  - `backend`: `titleWords` include `'backend'` and `'back-end'`.
  - `product-management`: `titleWords` include `'product manager'` and `'product owner'`; `allowWords ['manager']`.
  - `sales`, `hr` and `support` put the matching `ALWAYS_EXCLUDE_WORDS` in their `allowWords`.
  - `project-management` and `marketing` include `'manager'` in their `allowWords`.
- **The remaining families:** the builder fills them in and checks them against each board's current categories.

- [ ] **Step 1: Write the failing tests.**

```js
test('catalog ids are the 26 pinned ids in order', () => assert.deepEqual(g('ROLE_CATALOG').map(f => f.id), IDS));
test('every family has titleWords and at least one search route', () => {
  for (const f of g('ROLE_CATALOG')) { assert.ok(f.titleWords.length); assert.ok(f.keywords.length || f.remotive.length || f.wwr.length); }
});
test('listToRegex_ matches literally and never throws', () => {
  const re = new RegExp(g('listToRegex_')(['C++', 'U.S.', 'Node.js', '(Remote)', '.NET']), 'i');
  for (const t of ['C++ dev', 'U.S. only', 'node.js engineer', '(remote)', '.net developer']) assert.match(t, re);
  assert.doesNotMatch('cpp dev', re);
  assert.doesNotMatch('internal tools', new RegExp(g('listToRegex_')(['intern']), 'i'));
});
test('empty list never matches', () => assert.doesNotMatch('anything', new RegExp(g('listToRegex_')([]), 'i')));
test('levels: allowing senior removes senior words only', () => {
  const r = g('generateRules_')(prefs({ target_roles: 'backend', allowed_levels: 'middle, senior, unclear' }));
  const ex = new RegExp(r.title_exclude, 'i');
  assert.doesNotMatch('Senior Backend Engineer', ex); assert.match('Lead Backend Engineer', ex); assert.match('Junior Backend Engineer', ex);
});
test('allowWords: product manager is not excluded by "manager"', () => {
  const r = g('generateRules_')(prefs({ target_roles: 'Product management', allowed_levels: 'middle, senior, unclear' }));
  assert.doesNotMatch('Senior Product Manager', new RegExp(r.title_exclude, 'i'));
  assert.match('Product Director', new RegExp(r.title_exclude, 'i'));
});
test('free-text roles join title_include', () => {
  const r = g('generateRules_')(prefs({ target_roles: 'backend, Odoo developer' }));
  assert.match('Odoo Developer', new RegExp(r.title_include, 'i'));
});
```

(`prefs(over)` is a test helper returning `DEFAULT_SETTINGS` values merged with `over`.)

- [ ] **Step 2: Run the tests.** Run `node --test tests/rules.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement `ROLE_CATALOG`, `LEVEL_WORDS`, `ALWAYS_EXCLUDE_WORDS` and `selectedRoles_` in `roles.gs`; `listToRegex_` and `generateRules_` in `rules.gs`; `listSetting_` in `settings.gs`.**
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS (the legacy tests are still green).
- [ ] **Step 5: Commit** `git commit -m "feat: role catalog and rule generation from preferences"`

---

### Task 3: Preferences in Settings, effective rules, generic skip reasons, guard

**Files:**
- Modify: `apps-script/lib/settings.gs`, `apps-script/lib/rules.gs`, `apps-script/lib/jobs.gs`, `apps-script/lib/boards.gs`
- Test: `tests/prefs.test.js`; update `tests/prefilter-legacy.test.js` (see Step 1)

**Interfaces:**
- Consumes: `generateRules_`, `listSetting_`, `selectedRoles_` (Task 2).
- Produces:
  - **`PREF_KEYS`** = `['candidate_country','candidate_timezone','candidate_years','candidate_summary','target_roles','allowed_levels','work_languages','excluded_industries','regions_include_me','places_exclude_me','priority_locations','board_keywords']`.
  - **`RULE_KEYS`** = `['title_include','title_exclude','location_allow','location_deny','location_priority','location_maybe','description_allow','workplace_deny']`.
  - **`DEFAULT_SETTINGS`**:
    - **Order:** the `PREF_KEYS` rows first.
    - **Pref defaults:** `allowed_levels 'middle, unclear'`, `work_languages 'English'`, `regions_include_me 'worldwide'`; all other prefs `''`.
    - **Rule keys:** every `RULE_KEYS` default is `''`, with help text "Empty = generated from your preferences. Fill in to override."
    - **Existing non-rule settings:** keep their defaults.
    - **New:** `daily_ai_budget_usd '0.50'`.
  - **`getSettings_(ctx)`:** as before, but it also trims keys, skips blank keys, and turns non-string values into strings.
  - **`effectiveRules_(s, ctx?) → Rules`:** a non-empty override wins if `new RegExp(v,'i')` compiles. Otherwise it uses the generated value, and logs `Invalid override for <key>, using generated rule` via `log_` when `ctx` is given.
  - **`prefilter_(j, rules, s) → string`** (new signature):
    - Same order as today; age comes from `s.max_age_days`.
    - **Skip reasons:**
      - `Posted N days ago (limit M)`
      - `Title is not one of your roles`
      - `Title level/type excluded`
      - `Not remote: <loc>`
      - `Location excludes <candidate_country or "you">: <loc>`
      - `Location is a specific place and the description doesn't say you can apply: <loc>`
  - **`preferencesComplete_(s) → boolean`:** `candidate_country` and `target_roles` are both non-empty.
  - **`saveSettings_(ctx, obj)`:** updates the value cell of existing key rows and appends missing keys with empty help text.
  - **Guard:** `processNewJobs` and `fetchBoards` return early with log `Finish your preferences in the dashboard (country and roles).` when `!preferencesComplete_(s)`.

- [ ] **Step 1: Write the failing tests.**
  - **Shared fixtures:** the person fixtures `GEORGIA` and `PM_DE` below, and `AUTHOR` (the same values as Task 4's `AUTHOR_PREFS`), go in `tests/fixtures/jobs.js`, because later tasks reuse them. `settingsWith(p)` (defaults merged with `p`) goes in `tests/helpers/gas.js`.
  - **Legacy test change:** `tests/prefilter-legacy.test.js` now uses the *old* default values. Move the exact old `DEFAULT_SETTINGS` regex strings into `tests/fixtures/jobs.js` as `OLD_RULE_SETTINGS`. Run `prefilter_(job, effectiveRules_(s), s)`, with `s` = defaults + `OLD_RULE_SETTINGS` as overrides. Expected: the same 15 results.
  - **New tests:**

```js
const GEORGIA = { candidate_country: 'Georgia', target_roles: 'backend', allowed_levels: 'middle, senior, unclear',
  regions_include_me: 'EMEA, worldwide', places_exclude_me: 'USA, Canada' };
const PM_DE = { candidate_country: 'Germany', target_roles: 'Product management', allowed_levels: 'middle, senior, unclear',
  regions_include_me: 'Europe, EU, worldwide', places_exclude_me: 'USA' };
for (const [p, title, loc, skip] of [
  [GEORGIA, 'Senior Backend Engineer', 'Worldwide', false],
  [GEORGIA, 'Backend Developer', 'Tbilisi, Georgia', false],
  [GEORGIA, 'DevOps Engineer', 'Worldwide', true],
  [GEORGIA, 'Lead Backend Engineer', 'Worldwide', true],
  [GEORGIA, 'Backend Engineer', 'USA', true],
  [PM_DE, 'Senior Product Manager', 'Berlin, Germany', false],
  [PM_DE, 'Product Director', 'Remote', true],
]) test(`prefilter ${p.candidate_country}: ${title} @ ${loc}`, () => {
  const s = settingsWith(p);
  assert.equal(!!g('prefilter_')({ title, location: loc }, g('effectiveRules_')(s), s), skip);
});
test('skip reason names the person country', () => {
  const s = settingsWith(GEORGIA);
  assert.equal(g('prefilter_')({ title: 'Backend Engineer', location: 'USA' }, g('effectiveRules_')(s), s), 'Location excludes Georgia: USA');
});
test('invalid override falls back to generated and logs', () => { /* title_include '(' → still matches 'Backend Engineer'; Log tab has 'Invalid override for title_include' */ });
test('hand-edited Settings: blank keys, spaced keys, numeric values', () => {
  /* Settings rows: ['', 'x'], ['  max_age_days ', 3], ['candidate_country', 'Georgia'] → s.max_age_days === '3', s.candidate_country === 'Georgia' */
});
test('guard: no AI or fetch without country and roles', () => {
  const { call, fetches, values } = loadLib({ props: { OPENROUTER_KEY: 'sk-or-x' } });
  call('setup'); call('processNewJobs'); call('fetchBoards');
  assert.equal(fetches.length, 0);
  assert.match(values('Log').at(-1)[2], /Finish your preferences/);
});
```

- [ ] **Step 2: Run the tests.** Run `node --test tests/`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement the interfaces above.** Update every `prefilter_` caller (`addJobs_`, `processNewJobs`, `reapplyRules`) to compute `const rules = effectiveRules_(s, ctx)` once per run.
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: per-person preferences drive the free rules"`

---

### Task 4: Migration of an existing sheet

**Files:**
- Modify: `apps-script/lib/menu.gs` (in `setup`), `apps-script/lib/settings.gs`
- Test: `tests/migrate.test.js`

**Interfaces:**
- Consumes: `OLD_RULE_SETTINGS` values (the same strings must live in `settings.gs` as `LEGACY_RULE_DEFAULTS`), `PREF_KEYS`, `saveSettings_`.
- Produces:
  - **`migrate_(ctx) → { filledPrefs: boolean, cleared: string[] }`**, called by `setup` after the tabs exist.
    1. **Fill preferences:** if the Jobs tab has ≥ 1 data row and `candidate_country` is empty, write `AUTHOR_PREFS`.
    2. **Clear old defaults:** for each key in `['title_include','title_exclude','location_allow','location_deny','location_priority','description_allow']`, if the stored value equals `LEGACY_RULE_DEFAULTS[key]` exactly, set it to `''`. `location_maybe` and `workplace_deny` keep their stored values.
    3. **Add the Cost tab** with header `['Date','Time','Model','Purpose','Prompt tokens','Completion tokens','Cost USD']` if missing.
  - **`AUTHOR_PREFS`:**
    - `candidate_country 'Azerbaijan'`
    - `candidate_timezone 'UTC+4'`
    - `candidate_years '2.5'`
    - `candidate_summary 'DevOps/MLOps engineer'`
    - `target_roles 'devops, sre, ml-eng, platform, cloud-infra'`
    - `allowed_levels 'middle, unclear'`
    - `work_languages 'English, Russian'`
    - `excluded_industries 'gambling, defense'`
    - `regions_include_me 'worldwide, EMEA'`
    - `places_exclude_me 'USA, US, U.S., United States, US only, Canada, North America, LATAM, Latin America, Americas, Brazil, Mexico, India, Philippines, Australia, New Zealand, UK only, Japan, Singapore'`
    - `priority_locations 'Cyprus, Serbia, Limassol, Nicosia, Larnaca, Paphos, Belgrade, Novi Sad'`
    - `board_keywords ''`

- [ ] **Step 1: Write the failing tests.**

```js
test('existing sheet keeps its behaviour after migration', () => {
  const { call, g, ctx } = loadLib({ sheets: { Jobs: [COLS_ROW, someRow()], Settings: oldSettingsRows() } });
  call('setup');
  const s = g('getSettings_')(ctx), rules = g('effectiveRules_')(s);
  for (const c of LEGACY_CASES) assert.equal(!!g('prefilter_')(c.job, rules, s), c.skip, c.name);
});
test('customised regex survives as override', () => { /* title_exclude changed by user → unchanged after setup */ });
test('old defaults are cleared to generated', () => { /* title_include === '' after setup */ });
test('fresh sheet stays empty and guarded', () => { /* no Jobs rows → candidate_country === '' */ });
test('setup twice is a no-op the second time', () => { /* migrate_ returns {filledPrefs:false, cleared:[]} */ });
test('Cost tab created with header', () => { /* values('Cost')[0] deepEquals header */ });
```

- [ ] **Step 2: Run the tests.** Run `node --test tests/migrate.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement `migrate_`, `LEGACY_RULE_DEFAULTS` and `AUTHOR_PREFS`, and call `migrate_` from `setup`.**
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: migrate existing sheets to preferences without behaviour change"`

---

### Task 5: Templated AI check and match decision

**Files:**
- Modify: `apps-script/lib/ai.gs`, `apps-script/lib/jobs.gs`
- Test: `tests/ai.test.js`

**Interfaces:**
- Consumes: `selectedRoles_`, `listSetting_`.
- Produces:
  - **`buildClassifyPrompt_(s) → string`.**
    - **Opening line:** "You screen job postings for one candidate: a {candidate_summary or 'professional'} with {years}+ years of experience, living in {country}, working in {languages joined with ' and '}." Drop "with … years" if `candidate_years` is empty.
    - **JSON keys:** `role_match, seniority, years_required, eligible, positive_evidence, excluded_industry, required_other_language, reason`.
    - **`role_match`:** "true only if the job is mainly one of: {family labels + free roles}".
    - **Seniority:** the same rules as today.
    - **Eligibility:** today's text with "Azerbaijan" → `{country}`, "UTC+4" → `{timezone}` (omit the timezone bullet if empty), plus "a list of allowed countries that includes {country}". The "default no / exact quote" rules stay word-for-word. The "Cyprus, Serbia" example becomes "(e.g. a specific city or country)".
    - **`excluded_industry`:** `"" | "<i1>" | "<i2>"…` from `excluded_industries`. With none configured, it reads `""` only.
    - **`required_other_language`:** "a language other than {languages} that is REQUIRED".
  - **`classify_(job, s, key, ctx) → Verdict`.** `Verdict = { role_match, seniority, eligible: 'yes'|'no', positive_evidence, excluded_industry, required_other_language, reason }`.
    - It reads `r.eligible ?? r.azerbaijan_eligible`.
    - "No quote → no" stays.
    - `required_other_language` is cleared if it is in `work_languages` (case-insensitive) or is none/no/n/a.
    - `excluded_industry` is kept only if it is in `excluded_industries`.
  - **`decideMatch_(v, s) → { isMatch: boolean, blockers: string }`:** `isMatch = eligible==='yes' && role_match && allowed_levels includes seniority && !blockers`.
  - **`processNewJobs`:**
    - Uses `buildClassifyPrompt_` and `decideMatch_`.
    - Writes `v.eligible` into the `Eligible` column. The column name is unchanged.
    - Writes `allowed_levels` (not the fixed list) into the decision.

- [ ] **Step 1: Write the failing tests.**

```js
test('prompt is about the person, not the author', () => {
  const p = g('buildClassifyPrompt_')(settingsWith(GEORGIA));
  assert.match(p, /living in Georgia/); assert.doesNotMatch(p, /Azerbaijan|UTC\+4|azerbaijan_eligible/);
  assert.match(p, /"eligible": "yes" \| "no"/); assert.match(p, /Backend/);
});
test('prompt omits timezone bullet when empty', () => { /* no 'timezone requirement that' line */ });
test('excluded industries enum from prefs', () => {
  assert.match(g('buildClassifyPrompt_')(settingsWith({ ...GEORGIA, excluded_industries: 'gambling, tobacco' })), /"" \| "gambling" \| "tobacco"/);
});
test('author prompt keeps strict eligibility wording', () => {
  const p = g('buildClassifyPrompt_')(settingsWith(AUTHOR));
  assert.match(p, /STRICT, default "no"/); assert.match(p, /exact quote/); assert.match(p, /UTC\+4/);
});
test('classify_ accepts legacy key and enforces quote', () => { /* route OpenRouter → {"azerbaijan_eligible":"yes","positive_evidence":""} → eligible 'no' */ });
test('decideMatch_ table', () => {
  const s = settingsWith(GEORGIA); // allowed: middle, senior, unclear
  const base = { eligible: 'yes', role_match: true, seniority: 'senior', excluded_industry: '', required_other_language: '' };
  assert.equal(g('decideMatch_')(base, s).isMatch, true);
  assert.equal(g('decideMatch_')({ ...base, seniority: 'lead' }, s).isMatch, false);
  assert.equal(g('decideMatch_')({ ...base, eligible: 'no' }, s).isMatch, false);
  assert.equal(g('decideMatch_')({ ...base, required_other_language: 'German' }, s).blockers, 'requires German');
});
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Delete the `CLASSIFY_SYSTEM` constant.
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: AI screening prompt built from the person's preferences"`

---

### Task 6: Cost log and daily AI budget

**Files:**
- Modify: `apps-script/lib/ai.gs`, `apps-script/lib/jobs.gs`, `apps-script/lib/menu.gs` (`testOpenRouter` uses the new return)
- Test: `tests/cost.test.js`

**Interfaces:**
- Produces:
  - **`callLLM_(ctx, key, model, system, user, opts) → { text, cost, promptTokens, completionTokens }`.**
    - The request body adds `usage: { include: true }`.
    - `cost = data.usage.cost` when it is a number. Otherwise it is `estimateCost_(ctx, model, data.usage)`.
  - **`estimateCost_(ctx, model, usage) → number`.**
    - Prices come from `GET https://openrouter.ai/api/v1/models` (`data[].id`, `pricing.prompt`, `pricing.completion`, USD per token as strings).
    - They are cached in `ctx.props['MODEL_PRICES']` as `{date:'yyyy-MM-dd', prices:{id:{prompt,completion}}}` and refreshed once per day.
    - An unknown model → `0`, and a log line `No price for <model>`.
  - **`recordCost_(ctx, purpose, model, res)`:**
    - Appends a row to `Cost`; `purpose` is one of `'classify'|'letter'|'test'`.
    - Trims to the newest 5000 rows when the tab exceeds 6000.
  - **`todaysCost_(ctx) → number`:** sums `Cost USD` where `Date` = today (spreadsheet timezone).
  - **`dailyBudget_(s) → number`:** `parseFloat(s.daily_ai_budget_usd)`; invalid or ≤ 0 → `0.5`.
  - **`processNewJobs`:**
    - Before each job: if `spent >= budget`, log `Daily AI budget reached ($<spent> of $<budget>). AI resumes tomorrow.` and stop. Log this at most once per day, tracked by `ctx.props['BUDGET_LOGGED'] = date`.
    - `spent` starts at `todaysCost_` and adds each call's cost.
    - Sets `ctx.props['LAST_AI']` = ISO now.
  - `writeLetter_` and `classify_` return their text as before; they record cost internally via `recordCost_`.

- [ ] **Step 1: Write the failing tests.**

```js
test('cost recorded from usage.cost', () => { /* route returns usage {cost:0.0012, prompt_tokens:900, completion_tokens:80} → Cost row with 0.0012, 'classify' */ });
test('cost estimated from model prices when usage.cost missing', () => {
  /* models route: pricing prompt '0.0000003', completion '0.0000025'; usage 1000/100 → 0.00055 (±1e-9); second call same day does not refetch models */
});
test('budget stops the batch and logs once', () => {
  /* budget 0.001, each classify costs 0.0006, 5 NEW rows → exactly 2 classified, 3 still NEW; one budget line in Log after two runs same day */
});
test('invalid budget falls back to 0.50', () => assert.equal(g('dailyBudget_')({ daily_ai_budget_usd: 'abc' }), 0.5));
test('testOpenRouter costs are logged as test', () => { /* purpose 'test' rows */ });
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement the interfaces above.**
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: cost log and daily AI budget"`

---

### Task 7: Role-aware job boards and source health

**Files:**
- Modify: `apps-script/lib/boards.gs`
- Test: `tests/boards.test.js`

**Interfaces:**
- Consumes: `selectedRoles_`, `listSetting_`.
- Produces:
  - **`boardQueries_(s) → { remotive: Array<{category}|{search}>, remoteok: string[], wwr: string[], himalayas: string[] }`.**
    - **Keyword order:** round-robin over the families in the user's order. Take the 1st keyword of each family, then the 2nd of each, and so on. Then append `free` roles and `board_keywords`, and dedupe.
    - **Remotive:** the deduped categories of the families come first. Then `{search}` for each keyword of families that have **no** Remotive category, then for the free roles and `board_keywords`. Cap at 4.
    - **RemoteOK:** the first 4 keywords, slugified (lowercase, spaces → `-`).
    - **Himalayas:** the first 4 keywords.
    - **WWR:** the deduped `wwr` categories, capped at 4.
  - **Fetchers:** `fetchRemotive_(q)`, `fetchRemoteOK_(tags)`, `fetchWWR_(categories)`, `fetchHimalayas_(queries)`. Each takes its query list. WWR URL: `https://weworkremotely.com/categories/<slug>.rss`.
  - **`fetchBoards(ctx?)`:**
    - Stores `ctx.props['SOURCE_HEALTH']` = JSON `{name: 'ok' | 'error: <msg ≤120>'}` and `ctx.props['LAST_FETCH']` = ISO now.
    - A source with an empty query list is skipped and marked `'no matching queries'`.

- [ ] **Step 1: Write the failing tests.**

```js
test('author queries reproduce today', () => {
  assert.deepEqual(g('boardQueries_')(settingsWith(AUTHOR)), {
    remotive: [{ category: 'devops' }, { search: 'mlops' }],
    remoteok: ['devops', 'sre', 'mlops', 'platform-engineer'],
    wwr: ['remote-devops-sysadmin-jobs'],
    himalayas: ['devops', 'sre', 'mlops', 'platform engineer'],
  });
});
test('free roles and board_keywords are searched', () => { /* target_roles 'Odoo developer', board_keywords 'erp' → remotive [{search:'Odoo developer'},{search:'erp'}] */ });
test('caps at 4 per board', () => { /* 6 families → each list length ≤ 4 */ });
test('one failing board does not stop the others and is recorded', () => {
  /* remoteok route 500 → SOURCE_HEALTH.RemoteOK starts 'error', Remotive rows added */
});
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement the interfaces above.**
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: job-board queries from the person's roles, source health"`

---

### Task 8: Sheet API — router and read actions

**Files:**
- Modify: `apps-script/lib/api.gs`, `apps-script/lib/jobs.gs`, `apps-script/lib/core.gs` (`CODE_VERSION`)
- Test: `tests/api-read.test.js`

**Interfaces:**
- Produces:
  - **`CODE_VERSION = 2`.**
  - **`doGet(e, ctx?)`:** returns `{ok:true, service:'job-parser', version: 2}`.
  - **`doPost(e, ctx?)`:**
    - Parses the body. A bad token returns `{ok:false, error:'bad token'}`.
    - `action = body.action || 'add'`.
    - Dispatches through `ACTIONS[action](body, ctx)`. Unknown actions return `{ok:false, error:'unknown action: <a>'}`.
    - A thrown error returns `{ok:false, error}` and is logged.
  - **`jobView_(row) → JobView`.** `JobView = { id, source, added (ISO string), posted, title, company, location, url, applyType, status, eligible, seniority, roleMatch, blockers, evidence, reason, hasLetter: boolean, myStatus, notes }`.
  - **Read actions** (exact response keys):
    - **`info`:**
      - `{ ok, version, counts:{NEW,SKIPPED,CHECKED,MATCH,ERROR}, openMatches, lastFetch, lastAi, schedule: boolean, keySet: boolean, prefsComplete: boolean, costToday, budget, sources: {name: health} }`
      - `openMatches` = MATCH rows whose `myStatus` is not in applied/skip/rejected.
      - `schedule` = a trigger for `processNewJobs` exists.
    - **`listJobs {status?, myStatus?, source?, q?, offset=0, limit=50}`:**
      - Returns `{ ok, total, jobs: JobView[] }`, newest row first.
      - `limit` is clamped to 1..200.
      - `myStatus:'open'` = not in applied/skip/rejected.
      - `q` is a case-insensitive substring search over title, company and location.
    - **`getJob {id}`:** `{ ok, job: JobView & { letter, description } }`, or `{ok:false, error:'not found'}`.
    - **`getLog {limit=200}`:** `{ ok, lines: [{time, fn, message}] }`, newest first.
    - **`getCost {days=30}`:** `{ ok, days: [{date, cost, calls}], today, budget }`, newest first.
    - **`getRules`:** `{ ok, rules: Rules (effective), maxAgeDays: number }`.
    - **`getPreferences`:** `{ ok, prefs: {PREF_KEYS…}, settings: {other non-rule keys…}, overrides: {RULE_KEYS: stored}, generated: Rules, catalog: [{id, label, group, linkedin}] }`.
    - **`getProfile`:** `{ ok, cv }`.
    - **`check` and `add`:** unchanged.

- [ ] **Step 1: Write the failing tests.** Use a helper `post(body)` that calls `doPost({postData:{contents: JSON.stringify(body)}}, ctx)` and parses `getContent()`.

```js
test('bad token rejected for every action', () => { for (const a of ['info','listJobs','getPreferences']) assert.equal(post({ action: a, token: 'x' }).error, 'bad token'); });
test('unknown action is an error, not an add', () => assert.equal(post({ action: 'nope', token: T }).error, 'unknown action: nope'));
test('info reports version and counts', () => { const r = post({ action: 'info', token: T }); assert.equal(r.version, 2); assert.equal(r.counts.MATCH, 2); assert.equal(r.keySet, false); });
test('info never contains the OpenRouter key', () => { /* props OPENROUTER_KEY 'sk-or-secret' → JSON.stringify(info) has no 'sk-or-secret' */ });
test('listJobs filters, pages, newest first', () => { /* 5 rows: status MATCH x2, open filter, q, offset/limit, limit 999 → 200 cap */ });
test('getJob returns letter and description', () => {});
test('getPreferences returns generated rules and catalog', () => {});
test('old extension add/check still work', () => {});
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement the router, `jobView_` and the read actions.**
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: sheet API router and read actions for the dashboard"`

---

### Task 9: Sheet API — write actions, run-now, schedule, menu split

**Files:**
- Modify: `apps-script/lib/api.gs`, `apps-script/lib/jobs.gs`, `apps-script/lib/menu.gs`
- Test: `tests/api-write.test.js`

**Interfaces:**
- Consumes: `saveSettings_`, `effectiveRules_`, `writeLetter_`, `dailyBudget_`, `todaysCost_`.
- Produces:
  - **Core functions that return results (menu wrappers show alerts):**
    - `retryErrorsCore_(ctx) → number`
    - `reapplyRulesCore_(ctx) → number`
    - `testModelsCore_(ctx) → [{name, model, ok, message}]`
    - `scheduleCore_(ctx, on: boolean) → boolean`: `on` creates `processNewJobs` every 15 min and `fetchBoards` every 6 h, after deleting both.
    - `scheduleOn_(ctx) → boolean`
  - **`runOnce(ctx?)`:**
    - Reads `ctx.props['RUN_ONCE']` (JSON array of `'fetch'|'ai'`), clears it, deletes all `runOnce` triggers, then runs `fetchBoards` and then `processNewJobs` for the requested items.
  - **Write actions:**
    - **`updateJob {id, myStatus?, notes?, letter?}`:**
      - `myStatus` ∈ `['', 'applied', 'skip', 'interview', 'rejected', 'offer']`; anything else → `{ok:false, error:'bad status'}`.
      - `letter` goes through `safe_`.
      - Returns `{ok}`.
    - **`regenerateLetter {id}`:** `{ok, letter}`. When `todaysCost_ >= dailyBudget_` it returns `{ok:false, error:'Daily AI budget reached'}`.
    - **`savePreferences {prefs?, settings?, overrides?}`:**
      - **Validation:**
        - Keys must belong to `PREF_KEYS`, the existing non-rule settings, or `RULE_KEYS` respectively; otherwise → `{ok:false, error:'unknown setting: k', field:k}`.
        - Overrides must compile.
        - `candidate_years`, `daily_ai_budget_usd`, `batch_size`, `letter_max_words`, `max_age_days` and `description_max_chars` must be numbers ≥ 0 or empty.
      - Returns `{ok, generated: Rules}`.
    - **`saveProfile {cv}`:** writes `Profile!A2`. The limit is 50000 chars; above that → `{ok:false, error:'CV is too long (max 50000 characters)'}`.
    - **`setKey {key}`:** the key must start with `sk-or-`; returns `{ok}` and never echoes the key.
    - **`testModels`:** `{ok, results}`.
    - **`retryErrors`:** `{ok, count}`. **`reapplyRules`:** `{ok, changed}`.
    - **`rotateToken`:** sets a new `EXT_TOKEN` and returns `{ok, token}` (the request used the old one).
    - **`runNow {what:'fetch'|'ai'}`:**
      - Adds to `RUN_ONCE`, creates a one-off trigger `runOnce` after 60 s unless one already exists, and returns `{ok, scheduled: boolean}`.
      - `scheduled: false` means the item was already pending.
    - **`schedule {set?: boolean}`:** `{ok, on}`.

- [ ] **Step 1: Write the failing tests.**

```js
test('updateJob sets status and notes by id', () => {});
test('updateJob rejects unknown status', () => assert.equal(post({ action: 'updateJob', token: T, id: 'remotive:1', myStatus: 'maybe' }).error, 'bad status'));
test('savePreferences validates and returns generated rules', () => {
  assert.equal(post({ action: 'savePreferences', token: T, overrides: { title_include: '(' } }).field, 'title_include');
  assert.equal(post({ action: 'savePreferences', token: T, prefs: { nope: 1 } }).field, 'nope');
  assert.ok(post({ action: 'savePreferences', token: T, prefs: { candidate_country: 'Georgia', target_roles: 'backend' } }).generated.title_include);
});
test('setKey stores but never returns the key', () => { /* response JSON has no 'sk-or-abc'; props has it; 'abc' rejected */ });
test('rotateToken: old token stops working', () => {});
test('runNow schedules one trigger and is idempotent', () => { /* two calls → one runOnce trigger; RUN_ONCE ['fetch','ai'] after fetch+ai */ });
test('runOnce runs and removes its trigger', () => {});
test('schedule on/off reflected in info', () => {});
test('regenerateLetter refuses over budget', () => {});
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement the cores, `runOnce` and the write actions.** Rewrite the menu functions as thin wrappers over the cores.
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: dashboard write actions, run-now and schedule"`

---

### Task 10: Stub, connect code, version file, maintainer guide

**Files:**
- Create: `apps-script/Stub.gs`, `apps-script/stub-appsscript.json`, `version.json`
- Modify: `apps-script/lib/menu.gs`, `docs/maintainer.md`
- Test: `tests/stub.test.js`

**Interfaces:**
- Consumes: Task 0 results.
- Produces:
  - **`makeConnectCode_(url, token) → string`:** `'PRS1.' + Utilities.base64EncodeWebSafe(JSON.stringify({u: url, t: token}))`.
  - **`showConnectCode(ctx?)`** (menu item "Connect extension", replaces "Show extension token & URL"):
    - `url = ctx.props.WEB_APP_URL || ctx.script.getService().getUrl()`, as Task 0 decided.
    - If `url` doesn't match `^https://script\.google\.com/macros/s/.+/exec$`, it prompts once, validates and stores `WEB_APP_URL`.
    - It shows a modal (`HtmlService`) with the code in a read-only textarea, a Copy button, and the text "Paste this into the extension: Dashboard → Connection."
  - **`Stub.gs`:**
    - `ctx_()` builds the same object as `defaultCtx_()`.
    - It defines one global per entry point, each calling `Parserius.<name>(…, ctx_())`: `onOpen(e)`, `doGet(e)`, `doPost(e)`, `setup`, `setApiKey`, `testOpenRouter`, `installTriggers`, `removeTriggers`, `fetchBoards`, `processNewJobs`, `retryErrors`, `reapplyRules`, `showConnectCode`, `runOnce`.
    - Trigger handlers ignore their event argument.
  - **`stub-appsscript.json`:**
    - Contains `dependencies.libraries[0] = {userSymbol:'Parserius', libraryId:'<LIBRARY_SCRIPT_ID>', version:'1'}`.
    - Also `runtimeVersion: 'V8'`, `webapp: {executeAs:'USER_DEPLOYING', access:'ANYONE_ANONYMOUS'}`.
  - **`version.json`:** `{"sheet": 2, "extension": "2.0.0", "notes": "Your own preferences, any kind of role, dashboard, daily AI budget."}`.
  - **`docs/maintainer.md`** adds these sections:
    - "Publish the library" (create a project from `lib/*.gs`, deploy a version, share view-only)
    - "Make the template sheet" (stub + manifest, Setup, share as "anyone with link can view", hand out the `/copy` link)
    - "Release an update" (new library version → bump `version.json.sheet` and `CODE_VERSION`; extension → bump manifest + `version.json.extension`; Web Store upload or ZIP)
    - "Chrome Web Store (unlisted)" (fee, privacy-practices answers: data stays in the user's Google account, no remote code; ZIP fallback)
    - "Pasted-code fallback" (create one script file per `lib/*.gs`, in alphabetical order)

- [ ] **Step 1: Write the failing tests.**

```js
test('connect code round-trips through the extension parser', () => {
  const code = gas.g('makeConnectCode_')('https://script.google.com/macros/s/AbC/exec', 'tok123');
  assert.match(code, /^PRS1\./);
  assert.deepEqual(ext.g('parseConnectCode')(code), { webAppUrl: 'https://script.google.com/macros/s/AbC/exec', token: 'tok123' });
});
test('stub defines every library entry point', () => {
  const names = ['onOpen','doGet','doPost','setup','setApiKey','testOpenRouter','installTriggers','removeTriggers','fetchBoards','processNewJobs','retryErrors','reapplyRules','showConnectCode','runOnce'];
  const stub = read('apps-script/Stub.gs');
  for (const n of names) { assert.match(stub, new RegExp(`function ${n}\\(`)); assert.equal(typeof gas.g(n), 'function'); }
});
test('version.json matches code', () => { assert.equal(json('version.json').sheet, gas.g('CODE_VERSION')); assert.equal(json('version.json').extension, json('extension/manifest.json').version); });
```

(`parseConnectCode` is written in Task 11. Write this test now and expect it to fail until Task 11 is done; the round-trip test is the last step of Task 11.)

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement `makeConnectCode_`, `showConnectCode`, `Stub.gs`, `stub-appsscript.json` and `version.json`, and finish `docs/maintainer.md`.** Bump `extension/manifest.json` version to `2.0.0` here so the version test can pass.
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS except the round-trip test (pending Task 11).
- [ ] **Step 5: Commit** `git commit -m "feat: template stub, connect code and release files"`

---

### Task 11: Extension shared helpers

**Files:**
- Modify: `extension/common.js`
- Create: `tests/helpers/ext.js`, `tests/ext-common.test.js`

**Interfaces:**
- Produces (globals in `common.js`, usable from popup, content and dashboard):
  - **`compileRules(strs: Rules, maxAgeDays) → CompiledRules`:**
    - `{ titleInclude, titleExclude, workplaceDeny, locationDeny, locationAllow, locationPriority, maxAgeDays }` as case-insensitive `RegExp`s.
    - A string that doesn't compile becomes `/(?!)/`; for `titleInclude` it falls back to the built-in default instead.
  - **`DEFAULT_RULES: CompiledRules`:** today's `RULES` values, kept as the offline fallback.
  - **`cardSkipReason(card, rules) → string`:** checks in order: age > max → `'too old'`; title include; title exclude; workplace; allow → `''`; priority → `''`; deny → `'location excluded'`; otherwise `''`.
  - **`getRules(sendSheet) → Promise<CompiledRules>`:**
    - Calls `sendSheet({action:'getRules'})` and stores `{at: Date.now(), rules, maxAgeDays}` in `chrome.storage.local.rulesCache`.
    - On failure it uses the cache; with no cache, `DEFAULT_RULES`.
  - **`parseConnectCode(code) → {webAppUrl, token}`:** throws `Error('That is not a Parserius connect code.')` on bad input. It accepts surrounding whitespace and missing padding.
  - **`compareVersions(a, b) → -1|0|1`:** numeric dotted comparison.
  - `EXPECTED_SHEET_VERSION = 2`.
  - `VERSION_URL = 'https://raw.githubusercontent.com/aliisayev008gemini-cloud/parserius/main/version.json'` (the maintainer changes it if the repo moves).
  - **`LEGACY_SEARCHES`:** the current `DEFAULT_SEARCHES` array, renamed.
  - **`defaultSearches(families: [{label, linkedin}]) → [{label, url}]`:** one per family, with url `https://www.linkedin.com/jobs/search-results/?keywords=<encodeURIComponent(linkedin)>&geoId=92000000&f_TPR=r604800`.
  - **`getSettings()` change:** when no searches are saved, `searches` = `LEGACY_SEARCHES` if `webAppUrl` is set (existing install), else `[]`. An existing install also persists them once.
  - The `RULES` constant is removed; its values move into `DEFAULT_RULES`.

- [ ] **Step 1: Write `tests/helpers/ext.js`.** `loadExt(files: string[], storage = {}) → { g(name), storage }`. It provides a `chrome` fake: `storage.local.get/set` (promise-based, in memory), `storage.onChanged.addListener`, `runtime.sendMessage`, `action.setBadgeText`.
- [ ] **Step 2: Write the failing tests.**

```js
test('cardSkipReason uses sheet order: allow before deny', () => {
  const r = ext.g('compileRules')({ ...GEN_AUTHOR_RULES }, 7);
  assert.equal(ext.g('cardSkipReason')({ title: 'Platform Engineer', location: 'USA or Worldwide', posted: '1 day ago' }, r), '');
  assert.equal(ext.g('cardSkipReason')({ title: 'Platform Engineer', location: 'USA', posted: '1 day ago' }, r), 'location excluded');
  assert.equal(ext.g('cardSkipReason')({ title: 'SRE', location: 'Nicosia, Cyprus', posted: '' }, r), '');
});
test('broken include rule falls back to default, not skip-everything', () => {});
test('getRules caches and falls back to cache', async () => {});
test('parseConnectCode rejects junk and accepts unpadded', () => {});
test('compareVersions', () => { assert.equal(ext.g('compareVersions')('2.0.0', '2.1.0'), -1); assert.equal(ext.g('compareVersions')('10.0.0', '9.9.9'), 1); });
test('existing install keeps legacy searches; new install has none', async () => {});
test('defaultSearches builds worldwide URLs', () => {});
```

(`GEN_AUTHOR_RULES` = the `generated` rules from the Task 8 `getPreferences` test, saved as a fixture.)

- [ ] **Step 3: Run the tests.** Run `node --test tests/`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement the helpers in `common.js`.**
- [ ] **Step 5: Run the tests.** Run `node --test tests/`. Expected: all PASS, including Task 10's connect-code round-trip.
- [ ] **Step 6: Commit** `git commit -m "feat: extension rule sync, connect code and version helpers"`

---

### Task 12: Content script uses sheet rules; slim popup; manifest; background timeout

**Files:**
- Modify: `extension/content.js`, `extension/popup.html`, `extension/popup.js`, `extension/manifest.json`, `extension/background.js`

**Interfaces:**
- Consumes: `getRules`, `cardSkipReason` (Task 11).
- Produces:
  - **`content.js`:**
    - `run()` calls `const rules = await getRules(sheet)` after `getSettings()`, and filters with `cardSkipReason(c, rules)`.
    - The local `skipReason` and `ageDays` are deleted.
    - The `__JP_TEST` export drops `skipReason`.
    - With `searches.length === 0`, the session ends with "No LinkedIn searches yet. Add them in the dashboard."
  - **Popup:**
    - Keeps the status `<pre>`, Start, Stop and a new **Dashboard** button (`chrome.runtime.openOptionsPage()`).
    - The settings `<details>` and its code move to the dashboard (Tasks 13 and 16).
    - Start is disabled with hint "Add LinkedIn searches in the dashboard." when there are no searches.
  - **Manifest:**
    - `name: 'Parserius'`, `version: '2.0.0'`.
    - `options_ui: {page: 'dashboard.html', open_in_tab: true}`.
    - `host_permissions` adds `https://raw.githubusercontent.com/*`.
  - **`background.js`:**
    - `postToSheet` aborts after 60 s via `AbortController` and returns `{ok:false, error:'The sheet did not answer within 60 s.'}`.
    - New message `{type:'version'}` fetches `VERSION_URL` and returns the parsed JSON or `{error}`. It sends no data.

- [ ] **Step 1: Make the changes above.**
- [ ] **Step 2: Run the tests.** Run `node --test tests/`. Expected: PASS (no regressions).
- [ ] **Step 3: Manual check.**
  1. Load unpacked at `chrome://extensions` and reload.
  2. Open the popup. Expected: status, Start/Stop, Dashboard.
  3. Click Dashboard. Expected: a tab opens for `dashboard.html` (blank page is fine until Task 13).
  4. On a LinkedIn jobs search with a running session, the panel line "N skipped by rules" appears, and DevTools shows a `getRules` request on the background page.
- [ ] **Step 4: Commit** `git commit -m "feat: extension reads rules from the sheet; popup slimmed to essentials"`

---

### Task 13: Dashboard shell, Connection section, first-run checklist

**Files:**
- Create: `extension/dashboard.html`, `extension/dashboard.css`, `extension/dashboard.js`, `extension/dash/util.js`, `extension/dash/connection.js`
- Create: `tests/dash-util.test.js`, `tests/dash-safety.test.js`

**Interfaces:**
- Consumes: `api` via background (`{type:'sheet', body}`), `parseConnectCode`, `compareVersions`, `EXPECTED_SHEET_VERSION`.
- Produces:
  - **`dash/util.js`** (pure, no DOM at load):
    - **`escapeHtml(s) → string`.**
    - **`el(tag, attrs?, ...children) → Element`.** Children that are strings become text nodes.
    - **`checkCompat(info) → {ok: true} | {ok: false, message}`:** a response without a numeric `version`, or with `version < EXPECTED_SHEET_VERSION`, gives `"Your sheet code is out of date. Update it (see Connection) — the dashboard needs version 2."`.
    - **`buildChecklist(info, ext) → [{id, label, done}]`:**
      - **Ids, in order:**
        - `connect` (`ext.webAppUrl && ext.token && info.ok`)
        - `key` (`info.keySet`)
        - `models` (`ext.modelsTested`)
        - `cv` (`ext.cvSaved`)
        - `prefs` (`info.prefsComplete`)
        - `schedule` (`info.schedule`)
      - `ext` holds `{webAppUrl, token, modelsTested, cvSaved}`. The flags are kept in `chrome.storage.local.checklist`.
    - **`fmtMoney(n) → '$0.12'`, `fmtAgo(iso) → '2 h ago'`.**
  - **`dashboard.js`:**
    - **Calls:** `api(action, params?) → Promise<object>` sends via background. A missing response → `{ok:false, error:'No answer from the extension background.'}`.
    - **Navigation:** sections `matches, jobs, preferences, cv, linkedin, connection, log`. Each section module registers `window.Sections[id] = { title, render(root, ctx) }`, where `ctx = { api, info, refreshInfo(), toast(msg, kind) }`.
    - **Status bar (left, bottom):** sheet OK/error, schedule on/off, `AI $today/$budget`, LinkedIn session state (from storage).
    - **On load:**
      1. If URL or token is missing, show Connection.
      2. Otherwise call `info`, then `checkCompat`. On failure show a red banner.
      3. Show the checklist strip while any item is not done.
      4. Read `{type:'version'}`. If `version.json.extension` > the manifest version, or `version.json.sheet` > `info.version`, show "Update available" in Connection.
  - **Connection section:**
    - Paste a connect code (or URL + token under "Enter manually"), Save, Test connection (`info`).
    - OpenRouter key: password input, Save (`setKey`), and a status line "Key: set / not set". The key is never displayed.
    - Test models (`testModels`, shows each result).
    - Schedule toggle (`schedule {set}`).
    - Rotate token (`rotateToken` → stores the new token, toast).
    - Export (downloads `parserius-backup-YYYY-MM-DD.json` with all `chrome.storage.local`, after a confirm: "This file contains your extension token. Keep it private.").
    - Import (file → validate it's an object with `settings` → replace storage → reload).
    - Versions: "Sheet code vN, extension vX, latest: …" with update steps from `docs/maintainer.md` in plain words.

- [ ] **Step 1: Write the failing tests.**

```js
test('escapeHtml', () => assert.equal(u.g('escapeHtml')(`<img src=x onerror="a">&'`), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;'));
test('checkCompat flags old sheet code that answers like an add', () => {
  assert.equal(u.g('checkCompat')({ ok: true, added: 0, skipped: 0, dupes: 0 }).ok, false);
  assert.equal(u.g('checkCompat')({ ok: true, version: 1 }).ok, false);
  assert.equal(u.g('checkCompat')({ ok: true, version: 2 }).ok, true);
});
test('checklist order and done flags', () => {});
// tests/dash-safety.test.js
test('no interpolated innerHTML in dashboard code', () => {
  for (const f of ['extension/dashboard.js', ...glob('extension/dash/*.js')])
    assert.doesNotMatch(read(f), /innerHTML\s*[+]?=\s*[^;]*(\$\{|\+\s*\w)/, f);
});
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement the shell, `util.js` and `connection.js`.** Layout as in spec §7.6: left navigation, content on the right, status bar at the bottom left. Plain, readable CSS in the same palette as the popup.
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Manual check** with a real sheet on the Task 1–10 code (pasted-code mode is fine):
  1. Paste the connect code from the sheet menu. Expected: Test connection ✔ and the checklist appears.
  2. Set the key. Expected: status "Key: set".
  3. Toggle the schedule. Expected: the triggers appear in Apps Script.
  4. Point the URL at old v1 code. Expected: the red "out of date" banner.
  5. Export, then Import. Expected: the settings survive.
- [ ] **Step 6: Commit** `git commit -m "feat: dashboard shell, connection and first-run checklist"`

---

### Task 14: Dashboard — Matches and Jobs

**Files:**
- Create: `extension/dash/matches.js`, `extension/dash/jobs.js`

**Interfaces:**
- Consumes: `listJobs`, `getJob`, `updateJob`, `regenerateLetter`, `runNow`, `retryErrors`, `reapplyRules`; `el`, `fmtAgo`.
- Produces:
  - **Matches:**
    - Shows `listJobs {status:'MATCH', myStatus:'open', limit:200}` as cards: title · company · location · age · evidence quote.
    - **Card actions:**
      - Open (new tab to `url`)
      - Letter (expands `getJob` letter in an editable textarea with Save (`updateJob {letter}`), Copy, Regenerate)
      - Applied / Skip / Interview (`updateJob {myStatus}`, after which the card leaves the list)
      - Notes (inline edit, `updateJob {notes}`)
    - **Header buttons:** Fetch job boards now / Run AI now (`runNow`; toast "Starts within about a minute.").
    - **Empty state:** "No open matches yet. New jobs are checked every 15 minutes."
  - **Jobs:**
    - **Filters:** AI status (all/NEW/MATCH/CHECKED/SKIPPED/ERROR), my status (any/open/applied/skip/interview/rejected/offer), source, text.
    - A table of 50 rows per page with Prev/Next.
    - Clicking a row shows details (reason, evidence, blockers, description from `getJob`).
    - Buttons: Retry errors, Re-apply rules (each shows a toast with the count).

- [ ] **Step 1: Implement both sections.** Text goes in only through `el()` / `textContent`.
- [ ] **Step 2: Run the tests.** Run `node --test tests/`. Expected: PASS (the safety scan covers the new files).
- [ ] **Step 3: Manual check** against a sheet with ≥ 1 MATCH:
  1. Edit a letter and Save, then reload. Expected: the letter persists.
  2. Mark Applied. Expected: the card leaves Matches and the sheet's `My status` = applied.
  3. Use the Jobs filters and paging. Expected: they match what the sheet holds.
  4. Insert a job whose title is `<b>x</b>`. Expected: it shows literally.
- [ ] **Step 4: Commit** `git commit -m "feat: dashboard matches and jobs"`

---

### Task 15: Dashboard — Preferences

**Files:**
- Create: `extension/dash/preferences.js`
- Modify: `extension/dash/util.js` (+ `prefsToForm`, `formToPrefs`)
- Test: `tests/dash-prefs.test.js`

**Interfaces:**
- Consumes: `getPreferences`, `savePreferences`.
- Produces:
  - **`prefsToForm(prefs, catalog) → FormModel`:** `{ country, timezone, years, summary, roles: {id: boolean}, freeRoles: string, levels: {junior, middle, senior, lead, unclear}, languages, industries, regions, excludes, priority, keywords }`.
    - List fields are comma-joined strings.
    - `roles` is checked by id or label match.
    - Unmatched `target_roles` items go to `freeRoles`.
  - **`formToPrefs(form) → prefs`:** the exact inverse, for the `PREF_KEYS` names. `target_roles` = checked ids in catalog order, then the free roles.
  - **Section layout:**
    - **About you:** country, timezone, years, one-line summary, languages.
    - **Roles:** the catalog grouped by `group` as checkboxes, plus "Other roles" free text.
    - **Levels:** checkboxes.
    - **Where you can work:** regions that include you, places that exclude you, priority locations.
    - **Avoid:** industries.
    - **Search words.**
    - **Advanced (collapsed):** every `settings` key with its help text, and each `RULE_KEYS` override box with the generated regex shown read-only beside it.
    - **Save:** calls `savePreferences`. Shows a field error next to `field`, or a toast "Saved. Rules updated." and refreshes the generated regexes. It also marks `prefs` done in the checklist.

- [ ] **Step 1: Write the failing tests.**

```js
test('prefs → form → prefs round-trips', () => {
  const p = { ...AUTHOR, target_roles: 'devops, sre, Odoo developer' };
  assert.deepEqual(u.g('formToPrefs')(u.g('prefsToForm')(p, CATALOG)), { ...p, target_roles: 'devops, sre, Odoo developer' });
});
test('role labels map to ids', () => { /* target_roles 'Product management' → roles['product-management'] true */ });
```

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement `prefsToForm` / `formToPrefs` and the section.**
- [ ] **Step 4: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 5: Manual check:**
  1. Fill the form for a different person (e.g. backend in Georgia) and Save. Expected: the sheet's Settings rows change.
  2. Run "Re-apply rules". Expected: DevOps jobs become SKIPPED with "Title is not one of your roles".
  3. Enter a bad override `(`. Expected: the error shows beside that field.
- [ ] **Step 6: Commit** `git commit -m "feat: dashboard preferences form"`

---

### Task 16: Dashboard — CV, LinkedIn, Log & cost

**Files:**
- Create: `extension/dash/cv.js`, `extension/dash/linkedin.js`, `extension/dash/log.js`

**Interfaces:**
- Consumes: `getProfile`, `saveProfile`, `getLog`, `getCost`, `getPreferences` (catalog for default searches); `getSettings`, `getState`, `canStart`, `newSession`, `finishSession`, `saveState`, `searchUrl`, `parseSearches`, `applyLimits`, `defaultSearches` from `common.js`.
- Produces:
  - **CV & me:**
    - A large textarea with the CV text, Save (`saveProfile`), and a character counter against 50000. Save marks `cv` done in the checklist.
    - A note: "PDF import, contact details and application answers come in a later version."
  - **LinkedIn:**
    - Status lines and Start/Stop. This is the popup's former logic moved here. Start opens or updates a LinkedIn tab like the popup did.
    - The searches textarea (`Label | URL`) with Save.
    - When the list is empty: a button "Create searches from my roles". It calls `getPreferences`, then `defaultSearches` of the selected families, and fills the textarea.
    - Limits: the same fields as the old popup, with the `readLimits` validation and a "Reset limits to defaults" button.
    - The safety text from README §11 (the account-risk sentence).
  - **Log & cost:**
    - The last 200 log lines (time · function · message) with Refresh.
    - A cost table for the last 30 days (date, calls, cost), with today vs the budget at the top.

- [ ] **Step 1: Implement the three sections.** Move the limit and search code out of `popup.js` (deleted from the popup in Task 12) into `linkedin.js` without changing its behaviour.
- [ ] **Step 2: Run the tests.** Run `node --test tests/`. Expected: PASS.
- [ ] **Step 3: Manual check:**
  1. Save a CV. Expected: `Profile!A2` updated and the checklist item done.
  2. Empty the searches, then "Create searches from my roles". Expected: worldwide URLs.
  3. Start a session from the dashboard. Expected: the LinkedIn tab runs and the panel appears.
  4. Expected: the log and cost tables load.
- [ ] **Step 4: Commit** `git commit -m "feat: dashboard CV, LinkedIn and log sections"`

---

### Task 17: README, final verification

**Files:**
- Modify: `README.md`
- Modify: `.gitignore` (+ `parserius-backup-*.json`)

- [ ] **Step 1: Rewrite README.md** per spec §7.11:
  - **Intro:** what it does, for any role.
  - **"Get your own copy":**
    1. Template link → Make a copy.
    2. Setup + authorize.
    3. Deploy (Web app, Me, Anyone).
    4. Install the extension (Web Store link or ZIP + Load unpacked).
    5. Job Parser → Connect extension → paste in Dashboard → Connection.
    6. Follow the checklist.
  - **"Everyday use":** in the dashboard.
  - **"How the AI decides":** generic, using the preference names.
  - **"Settings"** (pointing at the dashboard), "Updating", "Troubleshooting" (old rows kept, plus "out of date" banner, budget reached, "no LinkedIn searches"), "Two people on one computer", "Privacy", "LinkedIn risk", "What's in this repository" (new file tree).
  - Keep the screenshot.
  - Keep the "never applies" promise for this version.
- [ ] **Step 2: Run all tests.** Run `node --test tests/`. Expected: PASS with 0 failures; paste the summary line in the PR.
- [ ] **Step 3: End-to-end manual check (fresh person).**
  1. A second Google account copies the template.
  2. Setup, Deploy, then the connect code in a second Chrome profile.
  3. Expected: the checklist reaches all ✔ with preferences for a non-DevOps role.
  4. "Fetch now", then "Run AI now".
  5. Expected: within ~2 minutes, Jobs shows role-relevant rows and the Cost tab has rows.
  6. Expected: nothing from the first account is visible.
- [ ] **Step 4: End-to-end manual check (existing install).**
  1. Update the author's sheet code, run Setup.
  2. Expected: Settings show the author prefs filled in and old regexes cleared.
  3. Run "Re-apply rules". Expected: 0 rows change.
  4. Expected: the old extension token still works, and the LinkedIn searches are still Cyprus/Serbia/EMEA/Europe.
- [ ] **Step 5: Commit** `git commit -m "docs: README for setting up your own copy"`

---

## Later milestones (each gets its own plan when milestone 1 has shipped)

**Milestone 2 — "a list worth reading"** (spec §8.2):
- **New Jobs columns** appended at the end: `Score`, `Salary`, `Type`, `Status changed`, plus migration.
- **AI and ranking:**
  - The screening answer gains `fit_score`, `missing_must_haves`, `salary` and `employment_type`, using `cv_summary` in `Profile!A4`.
  - `decideMatch_` adds the salary, type and must-have checks.
  - The Matches section is ranked by score.
- **New preferences:**
  - `work_modes` + `candidate_city`: generated `workplace_deny` and a hybrid/on-site city exception.
  - `company_blocklist`, `deal_breakers` in prefilter.
  - `min_salary`, `employment_types`, `letter_language`, `letters_mode`.
- **New actions:** `importCv` (PDF → text via OpenRouter file input, Drive conversion as fallback), `suggestPreferences`, `stats`, `runNow digest`.
- **Daily digest email** (`MailApp`, daily trigger, only when there are new matches).
- **Tracker section** with follow-up marks.
- **Cross-source duplicates** (company+title, 30 days), `Archive` tab weekly, CSV export.
- **Jobicy and Arbeitnow adapters.**
- **LinkedIn search builder** with a country geoId table.

**Milestone 3 — "it learns what I like"** (spec §8.3):
- 👍/👎 per job, and a few-shot examples block in the prompt.
- A "why this score" line.
- An `Apply URL` column and capture.
- Applicant details + CV PDF in extension storage (`unlimitedStorage`), included in Export/Import.

**Milestone 4 — automated applying:** a new design first (spec §8.4 lists the decisions), then a plan.
