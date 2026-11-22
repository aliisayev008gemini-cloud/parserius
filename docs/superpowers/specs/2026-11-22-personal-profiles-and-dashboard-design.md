# Parserius for people you know — design

Date: 2026-11-22
Status: v2. v1 (personal profiles + dashboard) was approved; v2 widens it to "an app the
people we know can set up and use for any kind of job". Awaiting approval of the v2
additions (marked **[v2]**).

## 1. Intent

Parserius was written for one person: the AI prompt, the free rules, the job-board
queries and the LinkedIn searches all describe one candidate (DevOps/MLOps, middle level,
living in Azerbaijan, English/Russian).

The goal is **an app that people we know can use to get a list of jobs parsed and checked
against their own requirements**:
- They tell it what they want (roles, level, where they can work, salary, languages,
  deal-breakers) and give it their CV.
- It collects jobs from job boards and LinkedIn, drops what clearly doesn't fit, has an
  AI check the rest, ranks what's left, and writes cover letters.
- Everything is seen and controlled from one simple dashboard.

**Who it is for (decided):** people we know, each running **their own copy** in their own
Google account and Chrome. It is not a hosted website for strangers. A hosted version may
come later as a separate project; nothing here should block it, but nothing here builds
toward it either.

**End goal: automated applying.** It is not built in this design (milestone 4 gets its own
design). Everything here must make it possible later without rework: applicant data, CV
file, apply links, and an "apply" queue in the UI.

## 2. Goals

1. **Nothing person-specific in code.** Target roles, level, country, languages, excluded
   industries, salary, years of experience, job-board queries and LinkedIn searches all
   come from the person's own preferences.
2. **Any kind of role [v2]**, not just DevOps: a catalog of role families (7.13) plus free
   text.
3. **Preferences as a form**, in plain words. The regexes the rules use are generated from
   the form; advanced users can still override them.
4. **One dashboard** in the Chrome extension that shows and controls everything.
5. **Setup a friend can do in ~10 minutes [v2]** without pasting code. Updates reach
   everyone without each person re-pasting code (7.12).
6. **A useful list, not just yes/no [v2]:** a fit score with ranking, salary filtering,
   a daily email digest, and an application tracker (section 8).
7. **Spending stays under control [v2]:** per-person daily AI budget, cost shown in the
   dashboard.
8. **One set of rules.** The extension uses the free rules from the person's sheet.
9. **Groundwork for applying:** CV file (PDF), contact details, standard answers, apply
   link and apply type per job.
10. **The existing install keeps working.** The current sheet's data and settings survive
    the upgrade.

## 3. Non-goals

- A hosted service, sign-up, accounts, or a server of our own.
- One shared sheet for several people.
- A phone/mobile UI. The email digest is the mobile touchpoint.
- Submitting applications (milestone 4, own design).
- Browsers other than Chrome.
- A build step, bundler or framework. Plain JS, loaded as-is. Vendored single-file
  libraries are allowed where noted.

## 4. Anti-goals (failure even if it "works")

- One person can see another's OpenRouter key, CV, contact details or jobs. This includes
  through a shared code library (7.12).
- A secret travels anywhere other than that person's own Google account, OpenRouter, or
  their own Chrome storage.
- Setting basic preferences requires writing a regex.
- An upgrade loses rows, statuses, letters or custom settings.
- The dashboard reveals the OpenRouter key (it may set it, never read it back).
- A friend's copy silently spends AI money with no cap, or on someone else's profile.
- The author can push code that reads friends' data back to the author. Updates are code
  the friend runs in their own account; the code must never send data anywhere except
  OpenRouter, the job boards and the friend's own extension.

## 5. Constraints

- **Apps Script:**
  - 6 min per run; `UrlFetchApp` and `MailApp` daily quotas (consumer `MailApp`: 100
    recipients/day — enough for one digest).
  - A sheet cell holds at most 50,000 characters.
  - The web app is deployed "Execute as me / Anyone"; the token is the only protection.
  - Copying a spreadsheet copies its bound script, but **not** its web-app deployment.
    Each person must click Deploy once.
- **Chrome MV3:** no remote code; the background is a service worker;
  `chrome.storage.local` is ~10 MB unless `unlimitedStorage` is added. Outside the Chrome
  Web Store, unpacked extensions do not auto-update.
- **Calls are slow:** every web-app call takes ~1–3 s. The dashboard must load data in
  few calls and show progress.
- **LinkedIn:** reading it from each person's own logged-in browser is the only workable
  way, and it is against LinkedIn's terms whatever the pace. Each person accepts that risk
  for their own account; the README says so.

## 6. Approaches considered

### 6.1 How several people run it

| Option | What it is | Trade-off |
|---|---|---|
| **A. Separate copies (picked)** | Each person has their own sheet, Apps Script, OpenRouter key, Chrome profile with the extension. | Full separation of data and secrets for free; least work. Job boards are fetched once per person (cheap). |
| B. One shared sheet, profile per person | One Jobs list, per-person verdicts. | One fetch, one view — but a new data layout, and secrets can't be kept apart in one Apps Script. |
| C. Separate copies + shared job feed | A plus a shared feed sheet. | Only worth it if double fetching becomes a problem. |
| D. Hosted website [v2] | Accounts, server, shared job DB. | For strangers; much bigger, a separate project. Rejected for now ("people we know"). |

**Picked: A** (user's choice).

### 6.2 Where the "see and control everything" UI lives

| Option | Trade-off |
|---|---|
| **1. Dashboard page in the extension (picked)** | Only option that controls both the sheet and LinkedIn (and later applying). Chrome only. |
| 2. Web page served by the Apps Script | Any device; can't control LinkedIn → two control panels. |
| 3. Sidebar inside Google Sheets | Least work; cramped, can't control LinkedIn. |

**Picked: 1** (user's choice).

### 6.3 How friends get the sheet code and its updates [v2]

| Option | What it is | Trade-off |
|---|---|---|
| Paste `Code.gs` (today) | README steps. | Every update = every friend re-pastes and redeploys. Error-prone. |
| **Template sheet + shared library (picked)** | Author publishes a template sheet whose bound script is a small *stub*; all logic lives in an Apps Script **library** the author owns and shares view-only. Friends "Make a copy" of the template. | Setup has no code pasting. An update = author publishes a new library version; each friend bumps one number. Their web-app URL stays the same. Needs care so library code never uses the library's own shared storage (7.12). |
| Template sheet only | Copy includes the whole code. | Easy setup, but updates still mean re-pasting. |
| clasp / Apps Script API push | Command-line deploy into each copy. | Needs every friend's script ID and OAuth; too technical. |

**Picked: template + library.** My call: this is the only option where updates don't
depend on friends handling code.

### 6.4 How friends get the extension and its updates [v2]

| Option | Trade-off |
|---|---|
| **Chrome Web Store, unlisted (picked, with fallback)** | Install by link, automatic updates, no developer mode. Needs a one-time $5 developer account and store review; a LinkedIn-reading extension may be rejected. |
| Unpacked from a ZIP (today; fallback) | No review, no fee; developer mode; updates are manual. The dashboard shows "update available" (7.12). |

**Picked:** try unlisted Web Store; if review rejects it, ship ZIP releases. Both are
built from the same folder, so nothing in the design depends on the outcome.

## 7. Design

### 7.1 Where each kind of data lives

| Data | Where | Why |
|---|---|---|
| Jobs, verdicts, scores, letters, my status, log, cost log | Person's sheet | As today. |
| Preferences (form values) | Person's sheet, `Settings` tab (7.2) | The sheet's AI and rules need them. |
| CV as text | Person's sheet, `Profile!A2` | Used by the AI. |
| OpenRouter key, extension token | The person's **own** Script Properties, accessed only through the stub (7.12) | Set from the dashboard via a write-only action; never returned. |
| Web app URL + token (extension side) | `chrome.storage.local` | As today. |
| LinkedIn searches + session limits | `chrome.storage.local` | LinkedIn-specific. |
| Applicant details + CV PDF | `chrome.storage.local` (+ `unlimitedStorage`) | Auto-apply will run in the browser. Keeps contact details out of a possibly view-shared sheet. |

**Export / Import** in the dashboard backs up all extension data as one JSON file. The
export includes the token; the dashboard warns about that.

**Two people on one computer:** one Chrome profile each. No profile switcher inside the
extension.

### 7.2 Preferences (new `Settings` keys)

| Key | Form field | Example |
|---|---|---|
| `candidate_country` | I live in | `Georgia` |
| `candidate_city` **[v2]** | My city (for hybrid/on-site) | `Tbilisi` |
| `candidate_timezone` | My timezone | `UTC+4` |
| `candidate_years` | Years of experience | `4` |
| `candidate_summary` | One line about me (for the AI) | `Backend engineer, Python/Go` |
| `target_roles` | Roles (catalog checkboxes + free text, 7.13) | `Backend, Data engineering` |
| `allowed_levels` | Levels I apply for | `middle, senior, unclear` |
| `work_modes` **[v2]** | Remote / hybrid in my city / on-site in my city | `remote, hybrid` |
| `work_languages` | Languages I work in | `English, Georgian` |
| `employment_types` **[v2]** | Full-time / contract / part-time / freelance | `full-time, contract` |
| `min_salary` **[v2]** | Minimum salary + currency + period, if stated | `40000 USD year` |
| `excluded_industries` | Industries to avoid | `gambling` |
| `company_blocklist` **[v2]** | Companies to never show | `Acme` |
| `must_have` / `deal_breakers` **[v2]** | Words or skills that must / must not appear | `python` / `php, on-call 24/7` |
| `regions_include_me` | Regions whose remote jobs include me | `EMEA, worldwide` |
| `places_exclude_me` | Locations that never include me | `USA, Canada, India` |
| `priority_locations` | Always check jobs located in | `Germany, Netherlands` |
| `board_keywords` | Extra job-board search words | `django` |
| `letter_language` **[v2]** | Language of cover letters | `English` |
| `letters_mode` **[v2]** | Write letters automatically / only on request | `auto` |
| `daily_ai_budget_usd` **[v2]** | Stop AI work for the day after this | `0.50` |
| `digest_email` **[v2]** | Daily email of new matches (empty = off) | `me@example.com` |

**Generated rules.** The existing regex keys (`title_include`, `title_exclude`,
`location_allow`, `location_deny`, `location_priority`, `description_allow`,
`workplace_deny`, …) stay. **Empty = generated from the preferences; filled = manual
override.**

- `title_include`: title words of the selected role families + free-text roles.
- `title_exclude`: words for levels *not* in `allowed_levels` (level word lists in
  code), plus title words of the role families' declared "not this" words.
- `workplace_deny` **[v2]**: from `work_modes`. Hybrid/on-site jobs are allowed only when
  their location matches `candidate_city`.
- `location_allow`, `location_deny`, `location_priority`, `description_allow`: as in v1,
  from country, regions, places and priority lists.
- `company_blocklist` and `deal_breakers` are cheap rules too: no AI needed to drop
  those. `must_have` is left to the AI, because skills are often phrased differently.

List values are escaped before they go into a regex. The dashboard's Advanced section
shows the generated regex next to each override box.

### 7.3 AI check becomes a template, with a score [v2]

The screening prompt is built per run from the preferences. Eligibility keeps its
strictness: default "no", and an exact quote from the posting is required.
- The country and timezone come from preferences.
- `work_modes` and `candidate_city` add "hybrid/on-site in {city}" as an eligible case
  when selected.
- The `role_match` rule is built from `target_roles`.
- The fixed list of excluded role types is dropped.

The JSON answer gains fields:

```
eligible: "yes" | "no"                 (renamed from azerbaijan_eligible)
role_match, seniority, years_required, positive_evidence,
excluded_industry, required_other_language, reason     (as today)
fit_score: 0–100                       how well the CV matches the requirements
missing_must_haves: string[]           must_have items not found in the posting
salary: { min, max, currency, period } | null   only if the posting states it
employment_type: "full-time" | "contract" | "part-time" | "freelance" | "unclear"
```

The fit score needs the CV. The CV goes to the cheap screening model as a short summary,
not the full text: a `cv_summary` (~150 words) is generated once whenever the CV changes
and stored in `Profile!A4`. This keeps screening cheap.

**MATCH** = all of the following:
- eligible = yes
- role_match
- seniority in `allowed_levels`
- no blockers
- employment type allowed (or unclear)
- the stated salary max is ≥ `min_salary` (when both are known; an unknown salary passes)
- no missing must-haves

Matches are **ranked by fit score** in the dashboard and the digest. A new **Score**
column holds it.

**Guard:** while `candidate_country` or `target_roles` is empty, AI work and job-board
fetching do nothing and log "Finish your preferences in the dashboard".

**Budget [v2]:** every OpenRouter call records its cost in a `Cost` tab (date, model,
tokens, cost). Use OpenRouter's usage accounting in the response; if the cost is absent,
estimate from tokens × the model's price. When today's total reaches
`daily_ai_budget_usd`, AI work stops until tomorrow and the dashboard shows it.

### 7.4 Job sources [v2: more boards, role-aware]

Each source is an **adapter**: `{ name, fetch(prefs) → jobs[] }`, with queries derived
from the selected role families (7.13) + `board_keywords`. Sources:

- **Remotive:** category per role family + `search=` per keyword.
- **RemoteOK:** tag per keyword.
- **We Work Remotely:** RSS per role family's WWR category.
- **Himalayas:** `q=` per keyword.
- **Jobicy [v2]:** public remote-jobs API, tag/industry per role family.
- **Arbeitnow [v2]:** public job-board API (Europe-heavy, includes on-site/hybrid;
  useful with `work_modes`).

Keep each board's request count small (~≤ 4 per run) with sleeps. Adapters that fail are
logged and shown in the dashboard's health line; they don't stop the other sources. The
builder checks each new API's terms and current format before adding it.

**Cross-source duplicates [v2]:** `addJobs_` also skips a job whose company + title key
already exists from the last 30 days (today it only checks IDs).

**Archiving [v2]:** rows older than `archive_after_days` (default 45) with no `My status`
move to an `Archive` tab weekly, keeping `Jobs` fast.

### 7.5 Sheet API for the dashboard (new `doPost` actions)

All actions require the token; write actions take the script lock.

| Action | Returns / does |
|---|---|
| `info` | Code version, latest available version, counts per status, open matches, last fetch/AI run, schedule on/off, key set yes/no, preferences complete, today's AI cost vs budget, source health |
| `listJobs` | Filter by AI status / my status / source / text / min score; sort by score or date; paged (≤ 200); no description |
| `getJob` | One row incl. description, letter, salary, missing must-haves |
| `updateJob` | Set my status (+ the date of that status change), notes, edited letter |
| `regenerateLetter` | Rewrite one letter |
| `getPreferences` / `savePreferences` | Form values + overrides + advanced settings; save validates and returns generated rules |
| `getProfile` / `saveProfile` | CV text; saving regenerates `cv_summary` |
| `importCv` **[v2]** | PDF (base64) → text into `Profile!A2` (7.6) |
| `suggestPreferences` **[v2]** | AI suggests roles, level, years, skills from the CV, for the person to confirm |
| `setKey` | Write-only OpenRouter key |
| `testModels` | As the menu test |
| `runNow` | `fetch` / `ai` / `digest`: a one-off trigger ~1 min out; the handler deletes itself; a repeat request while one is pending is a no-op |
| `schedule` | Get / on / off for all triggers |
| `getLog`, `getCost` | Last N lines; cost per day for the last 30 days |
| `stats` **[v2]** | Applications per week, by status, response rate |
| `retryErrors`, `reapplyRules`, `rotateToken`, `getRules` | As in v1 |
| `check`, `add` | Unchanged; `add` also stores the apply URL |

Menu functions are split into a core function (returns a result) and a thin menu wrapper
(shows the alert).

`CODE_VERSION` is returned by `doGet` and `info`. The dashboard compares it with the
extension's expected version, and with the latest released version from the repo (7.12).

### 7.6 The dashboard

Opened from a **Dashboard** button in the popup and as the extension's options page.
Files: `extension/dashboard.html`, `dashboard.js`, `dashboard.css`; plain JS; it calls
the sheet through `background.js`.

```
┌──────────────┬─────────────────────────────────────────────────────────┐
│ Parserius    │ Matches (12 open) · sorted by fit    [Fetch now][AI now]│
│              │ ┌─────────────────────────────────────────────────────┐ │
│ ▸ Matches    │ │ 86  Backend Engineer · Acme · Remote (EMEA)   2 d   │ │
│   Jobs       │ │     $55–70k · full-time                             │ │
│   Tracker    │ │     "open to candidates anywhere in EMEA"           │ │
│   Preferences│ │     [Open] [Letter ▾] [Applied] [Skip] [👍][👎] [Notes]│ │
│   CV & me    │ └─────────────────────────────────────────────────────┘ │
│   LinkedIn   │  …                                                      │
│   Connection │                                                         │
│   Log & cost │                                                         │
│              │                                                         │
│ ● Sheet OK   │                                                         │
│ ● Schedule on│                                                         │
│ ● AI $0.12/0.50│                                                       │
└──────────────┴─────────────────────────────────────────────────────────┘
```

Sections:

- **Matches:**
  - Open matches ranked by fit score, showing salary and type when known.
  - Per job: open link, view/edit/copy/regenerate letter (or "Write letter" when
    `letters_mode` = on request), status buttons, notes.
  - 👍/👎 per job [v2] (8.3).
  - Buttons: Fetch now, Run AI now.
- **Jobs:**
  - Full table with filters (status, source, score, text).
  - Row details: reason, evidence, description, salary.
  - Buttons: Retry errors, Re-apply rules, Export CSV [v2].
- **Tracker [v2]:**
  - Jobs with a `My status`, in columns: applied → interview → offer / rejected.
  - Shows days since each status change, and a "follow up?" mark after
    `follow_up_days` (default 10) with no change.
  - Weekly counts and response rate.
- **Preferences:**
  - The 7.2 form, with the role catalog as grouped checkboxes.
  - "Suggest from my CV" [v2] fills the form for review.
  - *Advanced:* models, batch size, letter length, signature, extra letter points, max
    age, sources, archive and follow-up days, regex overrides with their generated
    values.
- **CV & me:**
  - CV text, with "Import from PDF" [v2].
  - CV PDF kept for applying.
  - Applicant details and standard answers. These are stored for milestone 4 and not
    used yet.
- **LinkedIn:**
  - Status, start/stop, counters, limits.
  - Searches, with a **search builder** [v2]: keywords + location chosen from a built-in
    list of LinkedIn location IDs (countries, EMEA, Europe, Worldwide) + date range →
    URL.
  - Pasting a URL from LinkedIn still works.
- **Connection:**
  - Connect code or URL + token, Test connection.
  - OpenRouter key (set only), Test models, Schedule on/off, Rotate token, Export /
    Import.
  - Versions + "update available" with instructions (7.12).
- **Log & cost:** last 200 log lines; AI cost per day (simple table plus a total);
  budget.

**First run:** a checklist at the top walks through connect → key → test models → CV →
preferences (with "Suggest from my CV") → digest email → turn on schedule. Each step
shows done or not done.

### 7.7 Extension uses the sheet's rules

- **Shared rules:** at session start `content.js` asks the sheet `getRules`, caches the
  answer with a timestamp, and falls back to the cache or to the `common.js` defaults.
- **Matching order:** the card check uses the same order as `prefilter_` (allow/priority
  before deny), plus the company blocklist and deal-breakers in titles.
- **Default searches for a new person:** one per selected role family, Worldwide
  (`geoId=92000000`) or the person's country, last week. Existing searches are kept.

### 7.8 Groundwork for applying (data only)

- New Jobs column **Apply URL** (appended at the end): the external application link when
  known.
- **Apply type** keeps `easy` / `external` / `unknown`.
- Applicant details + CV PDF as in 7.6.
- The extension's "never clicks Apply / Easy Apply" rule stays in force through
  milestone 3.

### 7.9 Migration of the existing install

Running **Setup / repair** with the new code:

1. **New settings:** adds the new `Settings` keys. If the sheet already has jobs, fills
   them with the original author's current values, so the upgrade keeps their behaviour.
   In a fresh sheet they stay empty, and the guard applies.
2. **Regex settings:** clears every regex key whose value equals the old built-in default,
   so it becomes generated. Changed values stay as overrides.
3. **New columns:** appends `Apply URL`, `Score`, `Salary`, `Type`, `Status changed`;
   adds the `Cost` and `Archive` tabs.
4. **Keeps** every row, status, letter and the token.
5. **Code location:** the existing install moves to the stub + library layout (7.12)
   with one guided step. Until then, a pasted full `Code.gs` keeps working: the library
   code also runs as a plain script (7.12).

The extension migrates by itself.

### 7.10 Tests

Add dev-only Node tests (`node --test`, no dependencies) in `tests/`. They load the
library code and `common.js` into a `vm` context with stubs. Cover:
- rule generation (escaping, levels, work modes, city)
- `prefilter_` for three different people
- prompt templating
- the match decision table (eligibility × level × salary × type × must-haves)
- cost and budget accounting
- `ageDays_`, `parseJson_`
- cross-source duplicates
- `doPost` routing
- migration

### 7.11 Docs

- **README** is rewritten around "get your own copy":
  1. open the template link → Make a copy
  2. authorize
  3. Deploy once
  4. install the extension
  5. paste the connect code
  6. follow the dashboard checklist
- **"For the maintainer"** section: releasing a new library version and extension
  version, and the template.
- **"Two people / privacy"** section.
- **"LinkedIn risk"** section.

### 7.12 Setup, connection and updates [v2]

**Code layout:**

- **Library (`apps-script/Code.gs`, owned by the maintainer, shared view-only):** all
  logic, exposing `onOpen`, `doGet`, `doPost`, menu handlers and trigger handlers as
  library functions that take a **context** argument.
- **Stub (`apps-script/Stub.gs`, inside the template sheet):** ~30 lines. Defines the
  same global functions and passes its context:

  ```js
  const ctx = () => ({ props: PropertiesService.getScriptProperties(),
                       ss: SpreadsheetApp.getActive(), script: ScriptApp });
  function doPost(e) { return Parserius.doPost(e, ctx()); }
  function onOpen()  { Parserius.onOpen(ctx()); }
  // …one line per menu item / trigger handler
  ```

- **No shared storage:** library code uses only `ctx.props` / `ctx.ss` / `ctx.script`,
  never `PropertiesService` / `ScriptApp` directly. Inside a library those refer to the
  library's own storage, shared by every user, which would leak secrets between friends.
  A test (7.10) fails if `Code.gs` references them outside a single `defaultCtx()` used
  when the code runs as a plain script. The builder confirms this scoping with a small
  spike before building on it.
- **Triggers:** the stub's handlers are the trigger targets; the library creates the
  triggers via `ctx.script`.

**Setup for a friend:**

1. Open the template link → File → Make a copy.
2. Reload → Job Parser menu → Setup. Authorize; this is the only Google warning screen.
3. Deploy → New deployment → Web app (Me / Anyone). The menu's **Connect extension**
   item then shows a **connect code**: one string with URL + token, plus copy button.
   If the URL can't be read automatically, it asks the person to paste it once and
   stores it.
4. Install the extension and paste the connect code.
5. The dashboard checklist does the rest.

**Updates:**

- **Sheet code:** the maintainer publishes a new library version and bumps `LATEST`
  in a small `version.json` in the repo. Each friend's dashboard reads `version.json`
  from the public repo (read-only GET, sends nothing) and shows "Update available:
  Extensions → Apps Script → Libraries → Parserius → version N", with what's new.
  Updating the library does not change the web-app URL.
- **Extension:** Chrome Web Store auto-update; for the ZIP fallback, the same
  `version.json` drives an "update available" notice with a download link.

If the maintainer's Google account disappears, the library goes with it. The template and
README document how a friend switches to a pasted `Code.gs` (which runs as a plain script,
via `defaultCtx()`).

### 7.13 Role catalog [v2]

A data table in the library. Each role family has:
- a label and a group
- title words, and "not this" title words
- job-board mappings: Remotive category, RemoteOK tags, WWR category, Jobicy industry,
  Himalayas queries
- a LinkedIn keyword string

Initial families:

| Group | Families |
|---|---|
| Engineering | Backend, Frontend, Full-stack, Mobile, Embedded, Game |
| Infrastructure | DevOps, Platform, SRE, Cloud / Infrastructure, Security engineering |
| Data & AI | Data engineering, Data science, ML engineering / MLOps, Data / BI analyst |
| Quality | QA / Test automation |
| Product & design | Product management, Product / UX design |
| Business | Customer support / success, Sales, Marketing, Project / delivery management, HR / recruiting, Finance |
| Other | Technical writing, IT support / sysadmin |

Free-text roles add their words to the title rule and board keywords. The builder fills
in exact words and board mappings and checks them against each board.

## 8. Features (what a person gets)

### 8.1 Milestone 1 — "it works for anyone we know"

1. Preferences form (7.2) with the role catalog, generated rules, overrides.
2. Templated AI check, guard, generic skip reasons.
3. Role-aware job boards (existing four).
4. Dashboard: Matches, Jobs, Preferences, CV & me (text only), LinkedIn, Connection, Log.
5. Sheet API (7.5, minus v2 actions not listed here) and extension using the sheet's
   rules.
6. Daily AI budget + cost log.
7. Template + library + stub, connect code, version check.
8. Migration of the existing install; tests; README.

### 8.2 Milestone 2 — "a list worth reading"

1. Fit score, ranking, salary, employment type, must-haves, deal-breakers, company
   blocklist, work modes (hybrid/on-site in my city).
2. Daily email digest:
   - top new matches with score, salary and link
   - sent at a set hour by a daily trigger, only when there's something new
3. Tracker section with status dates, follow-up marks, weekly stats.
4. CV import from PDF and "Suggest preferences from my CV". PDF → text by sending the
   PDF to OpenRouter's file input; the builder confirms it works with the chosen model.
   Fallback: Drive's PDF-to-Doc conversion.
5. Letters on request vs automatic; letter language.
6. Cross-source duplicates; archiving; CSV export.
7. New sources: Jobicy, Arbeitnow.
8. LinkedIn search builder.

### 8.3 Milestone 3 — "it learns what I like"

1. 👍/👎 on jobs, stored per row.
2. The latest ~10 liked and ~10 disliked jobs (title, company, one-line reason) are added
   to the screening prompt as examples.
3. A "why this score" line.
4. Applicant details + CV PDF storage, Apply URL capture (7.8).

### 8.4 Milestone 4 — automated applying (separate design)

Decisions it must make:
- **What to fill:** LinkedIn Easy Apply vs external application sites (Greenhouse,
  Lever, Workday, …) vs both.
- **How automatic:** fully automatic vs a review queue with one-click "apply" per job.
- **Limits and account risk:** limits per day, and how LinkedIn account risk is handled.
- **Unknown questions:** how answers to unknown form questions are produced and checked.
- **Records:** what was sent, per job.

Each milestone leaves the tool working end to end. Milestone 1 alone lets a second person
run it for any role.

## 9. Left to the builder

- Visual style of the dashboard (simple and readable; the sketch is layout, not look).
- Exact paging, filtering and caching in the dashboard.
- Exact word lists per level and role family, and board mappings (verified against each
  board).
- Exact JSON shapes of the actions.
- Test stub details.
- The digest email's layout.
- Whether `Code.gs` is split into several files inside the library project. Friends never
  paste it, so splitting is free once the library exists.
