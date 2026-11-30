# Web app API

The sheet's web app (`apps-script/lib/api.gs`) is the only interface between the extension and the
sheet. Anything that can send HTTP can use it, as long as it has the token.

## Request and response

```
POST <web app URL ending in /exec>
Content-Type: text/plain;charset=utf-8      ← not application/json: avoids a CORS preflight

{ "token": "<EXT_TOKEN>", "action": "<name>", ...params }
```

- Apps Script answers with a **302 redirect** to `script.googleusercontent.com`. Follow it.
- Every answer is JSON:
  - success: `{ "ok": true, ... }`
  - failure: `{ "ok": false, "error": "message" }`
- Errors without an action:
  - wrong or missing token: `bad token`
  - body isn't JSON: `bad request: not JSON`
  - unknown name: `unknown action: <name>`
- A **missing `action`** means `add`, for compatibility with the first extension version.
- `GET <url>` needs no token and returns `{ "ok": true, "service": "job-parser", "version": 3 }`.
  Open it in an incognito window to check that a deployment is reachable.
- A web app runs the **deployed version** of the code. After changing the code, use **Deploy →
  Manage deployments → ✏️ → Version: New version → Deploy**. The URL stays the same.

## Actions

### Used by the LinkedIn content script

| Action | Params | Returns |
|---|---|---|
| `add` | `jobs: [{source, id, title, company, location, url, applyType, posted, description}]`, `meta?: {search, page}` | `added`, `skipped` (by free rules), `dupes` |
| `check` | `ids: ['li:123', …]`, `keys: ['company\|title', …]` | `known` (ids already in the sheet), `knownKeys` |
| `getRules` | none | `rules` (the effective regex strings), `maxAgeDays` |

### Dashboard: read

| Action | Params | Returns |
|---|---|---|
| `info` | none | `version`, `counts` per AI status, `openMatches`, `lastFetch`, `lastAi`, `schedule` (bool), `keySet`, `adzunaSet`, `infojobsSet`, `prefsComplete`, `costToday`, `budget`, `sources` (health per job board) |
| `listJobs` | `limit` (1–200, default 50), `offset`, `status`, `source`, `myStatus` (`open` = not applied/skip/rejected), `q` (search in title/company/location), `sort` (`score` = best fit first, employers in a relocation country first among equals) | `total`, `jobs` (newest first unless sorted, without description or letter; with `score`, `employer`, `salary`, `fitNotes`, `statusDate`) |
| `getJob` | `id` | `job`, including `letter` and `description` |
| `getLog` | `limit` (1–1000, default 200) | `lines: [{time, fn, message}]`, newest first |
| `getCost` | `days` (1–365, default 30) | `days: [{date, cost, calls}]`, `today`, `budget` |
| `getPreferences` | none | `prefs`, `settings`, `overrides`, `help` (text per key), `generated` (rules from preferences), `catalog` (role families), `companySuggestions` (`[{country, board, name}]` for the relocation countries) |
| `applications` | none | `counts` (`applied`, `interview`, `offer`, `rejected`), `followUps` (applied jobs older than `follow_up_days`, oldest first), `followUpDays` |
| `getProfile` | none | `cv` |

### Dashboard: write

| Action | Params | Returns / notes |
|---|---|---|
| `updateJob` | `id`, and any of `myStatus` (`''`, `applied`, `skip`, `interview`, `rejected`, `offer`), `notes`, `letter`, `followedUp` (true = restart the follow-up clock and note it) | `{ok}`. A changed `myStatus` stamps `Status date`. |
| `regenerateLetter` | `id` | `letter`. Refused when the daily budget is reached. |
| `savePreferences` | any of `prefs`, `settings`, `overrides` (objects of key → value) | `generated`. Validates everything first and writes nothing if any key is unknown, a number field isn't a number ≥ 0, or an override isn't a valid regex, or `needs_visa_sponsorship` / `visa_not_mentioned_ok` isn't `yes` or `no` (`field` names the bad one). |
| `saveProfile` | `cv` (≤ 50 000 chars) | `{ok}` |
| `setKey` | `key` (must start with `sk-or-`) | `{ok}`. Write-only: no action ever returns the key. |
| `setSourceKeys` | `adzunaAppId` + `adzunaAppKey`, or `infojobsClientId` + `infojobsClientSecret` (a pair sent empty = remove) | `adzunaSet` or `infojobsSet`. Write-only, like `setKey`. |
| `testModels` | none | `results: [{name, model, ok, message}]` for `filter_model` and `letter_model` |
| `retryErrors` | none | `count` of ERROR rows set back to NEW |
| `reapplyRules` | none | `changed`: rows now failing the free rules, marked SKIPPED (rows with a My status are left alone) |
| `rotateToken` | none | `token` (the new one; the old one stops working at once) |
| `runNow` | `what`: `fetch` or `ai` | `scheduled`. Runs in about a minute through a one-off trigger, because web requests must answer quickly. |
| `schedule` | `set?` (bool) | `on`. `true` installs `processNewJobs` every 15 min and `fetchBoards` every 6 h. |

## Versioning

`CODE_VERSION` in `api.gs` (now **3**) must equal `EXPECTED_SHEET_VERSION` in
`extension/common.js` and `"sheet"` in `version.json`. `tests/stub.test.js` checks this. Bump
all three together whenever an action is added or changes meaning.
