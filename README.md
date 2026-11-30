# Parserius

**Parserius finds jobs that fit what *you* want, for any kind of role: remote jobs you can do from where you live, and, if you want to move abroad, on-site or hybrid jobs in that country whose employer sponsors a visa. AI checks which ones you can really apply to, and writes a short cover letter for each good one. Everything lands in your own Google Sheet, and you control it all from a dashboard in Chrome.**

It never applies to anything. You stay in control.

![The Jobs tab of the Google Sheet, filled with jobs from the job boards](docs/screenshot.png)

```
Job boards (Remotive, RemoteOK, WWR, Himalayas, Jobicy, Jobgether) ┐
Spain & relocation (InfoJobs, Adzuna, Relocate.me) ──────────────┤
Company career boards (Greenhouse, Lever, Ashby) ──────────────┤
                                                               ├──▶ your Google Sheet ──▶ free rules ──▶ AI check ──▶ Matches
LinkedIn (Chrome extension, gentle, human-like) ───────────────┘                                                    + cover letter
                                   ▲
                     Dashboard (Chrome extension): preferences, CV, matches, jobs, LinkedIn, costs
```

Each person runs **their own copy**: their own sheet, their own AI key, their own Chrome profile. Nobody sees anyone else's jobs, CV or keys.

**New here?** Follow the [step-by-step setup guide](docs/setup-guide.md), which has a check after every step. More docs are in [docs/](docs/README.md): [architecture](docs/architecture.md), [web app API](docs/api.md), [development](docs/development.md).

---

## Contents

1. [What you need](#1-what-you-need)
2. [Get your own copy of the sheet](#2-get-your-own-copy-of-the-sheet)
3. [Publish your sheet as a web app](#3-publish-your-sheet-as-a-web-app)
4. [Install the Chrome extension](#4-install-the-chrome-extension)
5. [Connect the extension and follow the checklist](#5-connect-the-extension-and-follow-the-checklist)
6. [Everyday use](#6-everyday-use)
7. [LinkedIn sessions](#7-linkedin-sessions)
8. [How the AI decides](#8-how-the-ai-decides)
9. [Settings](#9-settings)
10. [Updating](#10-updating)
11. [Troubleshooting](#11-troubleshooting)
12. [Two people on one computer](#12-two-people-on-one-computer)
13. [Safety and privacy](#13-safety-and-privacy)
14. [What's in this repository](#14-whats-in-this-repository)

---

## 1. What you need

- A **Google account**.
- **Google Chrome**.
- An **OpenRouter account** with a few dollars of credit (https://openrouter.ai). One job check costs a fraction of a cent, and the dashboard has a daily spending cap (default **$0.50**).
- A **LinkedIn account**, only if you want the LinkedIn part.
- About **15 minutes**.

> ⚠️ Automating LinkedIn is against LinkedIn's terms, even when it is slow and gentle. The extension is careful: it has limits, takes pauses, and stops at any security check. Your account could still be restricted. Use it at your own risk, for personal use only. The job-board part doesn't touch LinkedIn at all.

---

## 2. Get your own copy of the sheet

**With a template link (easiest).** Ask the person who shared Parserius with you for the template link.

1. Open the link and click **Make a copy**. Name it e.g. **Jobs**.
2. Reload the copy and wait about 5 seconds. A **Job Parser** menu appears next to **Help**.
3. Click **Job Parser → 1. Setup / repair tabs**.
4. Google asks for permission the first time:
   1. Click **Continue** and choose your account.
   2. You see **"Google hasn't verified this app"**. This is normal: it's your own copy, not a published app.
   3. Click **Advanced → Go to … (unsafe) → Allow**.
5. If nothing happened, run **1. Setup** again.
6. You see **"Setup done"**, and the tabs **Matches, Jobs, Profile, Settings, Log, Cost** appear.

**Without a template link (paste the code yourself):**
1. Go to https://sheets.new.
2. Open **Extensions → Apps Script** and delete the code in `Code.gs`.
3. For **each** file in [`apps-script/lib/`](apps-script/lib), click **+ → Script**, give it the same name, and paste the file's content. Keep the alphabetical order: `ai`, `api`, `boards`, `core`, `jobs`, `menu`, `roles`, `rules`, `settings`.
4. Save, reload the sheet, and continue at step 3 above.

---

## 3. Publish your sheet as a web app

The extension talks to your sheet through a private web address.

1. In the sheet, open **Extensions → Apps Script**.
2. Click **Deploy → New deployment**, click the **⚙️ gear**, and choose **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**, then click **Deploy**. Allow the permissions if asked.
4. Click **Copy** under **Web app → URL**. It ends with `/exec`. To check it, open it in an Incognito window: you should see `{"ok":true,"service":"job-parser","version":3}`.
5. Back in the sheet, click **Job Parser → Connect extension** and paste that URL when it asks. Always take the URL from **Deploy → Manage deployments**.
6. A window shows your **connect code** (it starts with `PRS1.`). Keep it open for step 5.

> 🔒 "Anyone" only means the address can be reached. Without your token, which is inside the connect code, the sheet refuses everything. The address can never reveal your OpenRouter key.

---

## 4. Install the Chrome extension

- **From a Chrome Web Store link** (if you were given one): click **Add to Chrome**. Updates come by themselves.
- **From the ZIP / this repository:**
  1. Unzip it somewhere you won't delete it.
  2. Open `chrome://extensions` and turn on **Developer mode**.
  3. Click **Load unpacked** and choose the **`extension`** folder.

Pin it: click the 🧩 puzzle icon, then the 📌 next to **Parserius**.

---

## 5. Connect the extension and follow the checklist

1. Click the **Parserius** icon, then **Dashboard**. A full tab opens.
2. In **Connection**, paste the connect code and click **Connect**. You should see **✔ Connected**.
3. Follow the **Getting started** checklist at the top:
   1. **Add your OpenRouter key.** On openrouter.ai, go to **Keys → Create key**. Set a **credit limit** (e.g. $5). Paste the key into **Connection** and click **Save key**. The key is stored in your sheet's private settings and is never shown again.
   2. **Test the AI models.** Both should show ✔.
   3. **Paste your CV** in **CV & me**, as plain text. The AI writes letters only from this.
   4. **Fill in your preferences:** where you live, the roles you want, your levels, the regions that include you, and anything to avoid.
   5. **Turn on the schedule** in **Connection**. From then on, the AI checks new jobs every 15 minutes and the job boards are fetched every 6 hours, even with everything closed.
4. To start right away, go to **Matches** and click **Fetch job boards now**, then **Run AI now**. Each starts within about a minute.

---

## 6. Everyday use

Open the **Dashboard**:

- **Matches** shows jobs you can apply to, **best fit first**, with a cover letter for each.
  - Each match has a **Fit** score (0–100) from your CV, and under **Fit** its strengths, gaps and
    **CV tips**: what to move up or name in your CV for this job.
  - It also shows where the employer is based and the salary, when the posting says.
  - Read the job, edit or regenerate the letter, and apply **yourself**. Letters are written in the
    posting's language (`letter_language`).
  - Then click **Applied** or **Skip**.
  - **Your applications** at the top counts applied / interview / offer / rejected, and lists
    applications with no news after `follow_up_days` (default 7) under **Follow up**.
- **Daily email (optional):** set `digest_email` in Preferences → Advanced to get the day's new
  matches by email, best fit first, after `digest_hour`. The first time, run **Job Parser → Setup**
  in the sheet and allow sending email.
- **Jobs** shows everything in your sheet, with filters.
  - Click a row to see why it was skipped or matched.
  - **Retry errors** and **Re-apply rules** are here too.
- **Log & cost** shows what happened and what the AI cost per day.

You can still open the Google Sheet directly. The dashboard just reads and writes it.

---

## 7. LinkedIn sessions

1. Log in to LinkedIn in Chrome.
2. In the dashboard's **LinkedIn** section:
   1. Click **Create searches from my roles**, or paste your own LinkedIn search URLs, one per line: `Label | URL`.
   2. Click **Save searches**.
   3. Click **Start session**.
3. A LinkedIn tab opens the first search. **Don't touch that page.**
   - A small panel at the bottom-left shows what's happening.
   - **Keep the tab visible.** A hidden or minimized tab pauses the session.
   - **Touching the page pauses it.** Click **Resume** in the panel to continue.
4. A session ends by itself after **40–70 jobs**. After a **10–25 minute** break, the next one starts by itself in the same tab.
5. **It stops at once, and does nothing for 24 hours, if LinkedIn shows a captcha, a security check or a login page.**

The extension **never clicks Apply, Easy Apply, Save or Dismiss**. It only clicks job titles and the "Next" page button.

---

## 8. How the AI decides

**First, free rules** (no AI cost) drop jobs that clearly don't fit:
- too old
- a title that isn't one of your roles, or is a level you don't want
- on-site or hybrid, **unless** it's in a country you want to move to
- a location that excludes you

They're generated from your preferences.

The same job found on two sources (e.g. LinkedIn and a company board) within 30 days is added once.

**Then the AI** marks a job **MATCH** (with a cover letter) only if **all** of this is true:

- **Role:** it's mainly one of your roles.
- **Level:** it's one of your levels. "Unclear" counts if you ticked it.
- **Location:** the posting **says** that someone living in your country can work for them. For example:
  - "worldwide" or "work from anywhere"
  - a region you said includes you (e.g. EMEA), without a work permit you don't have
  - a list of countries that includes yours
  - a timezone that yours fits
- **If the posting doesn't say, the answer is no.** The AI must quote the sentence that proves it, shown as **Evidence**. No quote means no match.
- **Not:** an industry you avoid, or a required language you don't work in.

**Moving abroad.** If you fill in **Countries I want to move to** (e.g. Spain), a job located there also
counts, whether it's on-site, hybrid or remote within that country. The AI reads what the posting says
about visas:

| The posting… | Visa | Match? |
|---|---|---|
| offers visa sponsorship, a relocation package or relocation help | offered | yes |
| says nothing about visas | not mentioned | yes, unless you untick **Keep jobs that say nothing about visas** |
| requires an existing work permit, residency or EU citizenship, or says it can't sponsor | refused | no (blocker "no visa sponsorship"), unless you untick **I need the employer to sponsor my work permit** |

These matches show **Eligible = relocate** and an Evidence line like `Spain · visa offered: "…"`. Their
cover letter says once that you're relocating, and never mentions visas. For Spain, the free rules
know its main cities and regions (Madrid, Barcelona, Cataluña, …). For other countries, they match the
country name, so add the cities you care about to **Always check jobs located in**.

**Salary.** If you set a minimum yearly salary (EUR), a job that states a lower EUR salary isn't a match.
Most postings state none, and those pass.

**After a match**, the cheap model compares the job with your whole CV and gives the **Fit** score
and notes. Only matches get this extra call.

**Companies to watch.** In Preferences, tick employers suggested for your relocation country
(for Spain: 24 companies whose career boards listed jobs there), or add any Greenhouse, Lever or
Ashby board.

---

## 9. Settings

Everything you normally need is in the dashboard's **Preferences**. **Preferences → Advanced** has:

| Setting | What it does | Default |
|---|---|---|
| `filter_model` | Cheap AI model that checks every job | `google/gemini-2.5-flash` |
| `letter_model` | Better model for cover letters (matches only) | `anthropic/claude-sonnet-4.5` |
| `daily_ai_budget_usd` | AI stops for the day after spending this | `0.50` |
| `batch_size` | Jobs the AI checks per run (every 15 min) | `15` |
| `letter_max_words` / `signature` / `letter_extra_points` | Cover letter length, name under it, extra instructions | `170` / `Your Name` / empty |
| `max_age_days` | Older jobs are skipped | `7` |
| `sources_enabled` | Which job boards to fetch | all ten: Remotive, RemoteOK, WeWorkRemotely, Himalayas, Jobicy, Jobgether, Adzuna, InfoJobs, RelocateMe, CompanyBoards. Adzuna and InfoJobs only run if you already have API access (Connection); without it they are skipped. |
| Rule overrides (`title_include`, `location_deny`, …) | Regexes; **empty = generated from your preferences** | empty |

The **LinkedIn** section has the session limits: jobs per session, breaks, sessions per day, jobs per day, active hours, pages per search, auto-continue, and newest first.

All these settings are also rows in the sheet's **Settings** tab.

---

## 10. Updating

- **Sheet (template copies):** when the dashboard shows **Update available**:
  1. Open **Extensions → Apps Script → Libraries → Parserius**.
  2. Pick the newest version and click **Save**.

  Your web app URL stays the same.
- **Sheet (pasted code):**
  1. Open **Extensions → Apps Script**. If you're coming from the first version, **delete `Code.gs`** (⋮ next to it → Delete). Its code now lives in the separate files, and keeping both breaks everything.
  2. Paste the new `apps-script/lib/*.gs` files, one script file each: create any that are missing, and replace the content of those you already have.
  3. Save, then run **Job Parser → 1. Setup** in the sheet.
  4. Click **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. Without this, the web app keeps running the old code. The URL stays the same.
- **Extension:**
  - Chrome Web Store installs update by themselves.
  - For a ZIP install, replace the folder and click **↻** on `chrome://extensions`.

**Upgrading from the first version (DevOps-only, Azerbaijan):** run **Job Parser → 1. Setup** once after updating. Your preferences are filled in from what the old version did, and your jobs, statuses, letters and custom rules are kept.

---

## 11. Troubleshooting

| Problem | Fix |
|---|---|
| No **Job Parser** menu | Reload the sheet and wait 5–10 s. |
| Dashboard: **"Your sheet code is out of date"** | Update the sheet code (section 10). For pasted code, also make a **new deployment version**. |
| Dashboard: "bad token" | In the sheet, click **Job Parser → Connect extension** and paste the new code in **Connection**. |
| Dashboard: "web app was not found (HTTP 404)" | The connect code points to a wrong URL. Copy the URL from **Deploy → Manage deployments**, check it in Incognito, run **Connect extension** again and paste the **new** code. |
| Dashboard: "isn't JSON" | **Who has access** isn't **Anyone**, or the code has an error. Open the URL in Incognito to see the page. |
| Changed the code, but nothing changed | The web app runs the deployed version: **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. |
| Log: **"Finish your preferences in the dashboard"** | Set at least your country and roles in **Preferences**. |
| Log: **"Daily AI budget reached"** | Wait until tomorrow, or raise `daily_ai_budget_usd` in **Preferences → Advanced**. |
| ✖ in **Test models** | Wrong model ID or no credit. Pick a model at openrouter.ai/models and put its ID in **Preferences → Advanced**. |
| A job board shows an error in the Log | The site was down or changed. It usually works next time. |
| Red **ERROR** rows | Read the Reason, then click **Jobs → Retry errors**. |
| LinkedIn: "No LinkedIn searches yet" | Add searches in the dashboard's **LinkedIn** section. |
| Panel: "Job details did not load 3 times" | LinkedIn changed its page. Wait for an extension update. |
| Panel: "Paused after a security check" | LinkedIn showed a captcha or login page. Wait the 24 hours, then use lower limits. |
| A match that shouldn't be one | Read its **Evidence**. Tighten your preferences, then click **Jobs → Re-apply rules**. |

---

## 12. Two people on one computer

Give each person **their own Chrome profile**: click the profile icon at the top right, then **Add**. Each profile has its own LinkedIn login, its own extension data and its own dashboard. Each person also has their own Google Sheet copy and OpenRouter key.

---

## 13. Safety and privacy

- **No secrets are stored in this repository.**
  - Your OpenRouter key lives only in your sheet's private script properties.
  - The connect code (web app URL + token) lives only in your Chrome.
- **Set a credit limit** on your OpenRouter key, and keep the daily budget low.
- **Share your sheet view-only, never with edit access.** Editors can open Apps Script and read the private settings.
- **If the connect code or token leaks:** open **Dashboard → Connection → Make a new token**.
- **If the OpenRouter key leaks:** delete it on openrouter.ai, create a new one, and save it in **Connection**.
- The extension sends your data only to **your own** sheet. The only other thing it reads is this repository's public `version.json`, to tell you when an update exists.
- Don't commit exported sheets, CVs, backups (`parserius-backup-*.json`) or saved LinkedIn pages to GitHub. `.gitignore` blocks the common ones.

---

## 14. What's in this repository

```
apps-script/
  lib/*.gs             The sheet's logic (published as the shared "Parserius" library):
                       roles catalog, free rules, AI check and letters, job boards, cost & budget, web app API
  Stub.gs              The small script inside each person's sheet; passes that sheet's own storage to the library
  stub-appsscript.json Manifest for the stub (library dependency, web app settings)
extension/
  manifest.json        Chrome extension definition
  common.js            Limits, rules, connect code, shared helpers
  content.js           Runs on LinkedIn: reads job cards and descriptions, human-like pacing, safety stops
  background.js        Sends requests to your sheet; checks for updates
  popup.html/.js       Small popup: status, start/stop, open the dashboard
  dashboard.html/.js/.css, dash/*.js   The dashboard
tests/                 Automated tests (run with: npm test, Node 20+)
docs/                  Setup guide, architecture, web app API, development notes (start at docs/README.md)
docs/maintainer.md     For whoever publishes the library, template and releases
version.json           Latest versions, read by the dashboard
```
