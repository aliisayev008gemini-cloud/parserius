# Parserius

**Parserius finds remote DevOps / Platform / SRE / MLOps jobs for you, checks with AI which ones you can really apply to, and writes a short cover letter for each good one. Everything lands in one Google Sheet.**

It never applies to anything. You stay in control.

![The Jobs tab of the Google Sheet, filled with jobs from the job boards](docs/screenshot.png)

```
Job boards (Remotive, RemoteOK, We Work Remotely, Himalayas) ──┐
                                                               ├──▶ Google Sheet ──▶ AI check ──▶ "Matches" tab
LinkedIn (Chrome extension, gentle, human-like) ───────────────┘                       + cover letter
```

---

## Contents

1. [What you need](#1-what-you-need)
2. [Download the files](#2-download-the-files)
3. [Create the Google Sheet and add the script](#3-create-the-google-sheet-and-add-the-script)
4. [Get an OpenRouter API key](#4-get-an-openrouter-api-key)
5. [Connect the sheet to the AI](#5-connect-the-sheet-to-the-ai)
6. [Put your CV into the sheet](#6-put-your-cv-into-the-sheet)
7. [First run of the job boards](#7-first-run-of-the-job-boards)
8. [Turn on the automatic schedule](#8-turn-on-the-automatic-schedule)
9. [Publish the sheet as a web app (for the extension)](#9-publish-the-sheet-as-a-web-app-for-the-extension)
10. [Install the Chrome extension](#10-install-the-chrome-extension)
11. [Run LinkedIn sessions](#11-run-linkedin-sessions)
12. [Everyday use](#12-everyday-use)
13. [How the AI decides](#13-how-the-ai-decides)
14. [Settings you can change](#14-settings-you-can-change)
15. [Updating to a new version](#15-updating-to-a-new-version)
16. [Troubleshooting](#16-troubleshooting)
17. [Safety and privacy](#17-safety-and-privacy)
18. [What's in this repository](#18-whats-in-this-repository)

---

## 1. What you need

- A **Google account** (Gmail).
- **Google Chrome** on your computer.
- An **OpenRouter account** with a few dollars of credit (step 4). One job check costs a fraction of a cent.
- A **LinkedIn account** (only for the LinkedIn part).
- About **30 minutes** for the first setup.

> ⚠️ **Read this first.** Automating LinkedIn is against LinkedIn's terms, even when it is slow and gentle. The extension is built to be careful (limits, pauses, it stops at any security check), but your account could still be restricted. Use it at your own risk, for personal use only. The job-board part does not touch LinkedIn at all and has no such risk.

---

## 2. Download the files

1. On this GitHub page, click the green **`<> Code`** button.
2. Click **Download ZIP**.
3. Find the downloaded file (usually in your **Downloads** folder) and **unzip** it:
   - Windows: right-click → **Extract All** → **Extract**.
   - Mac: double-click the ZIP.
   - Linux: right-click → **Extract Here**, or run `unzip parserius-main.zip`.
4. You now have a folder called **`parserius-main`** with two folders inside:
   - `apps-script` → the code for the Google Sheet
   - `extension` → the Chrome extension

Keep this folder somewhere you won't delete it, e.g. **Documents**. Chrome loads the extension from it.

---

## 3. Create the Google Sheet and add the script

1. Go to **https://sheets.new** (this creates a new, empty Google Sheet).
2. Click **"Untitled spreadsheet"** at the top left and give it a name, e.g. **Jobs**.
3. In the menu at the top, click **Extensions → Apps Script**. A new tab opens with a code editor.
4. In the editor you see a file called **`Code.gs`** with a few lines of code. Click inside the code, press **Ctrl+A** (Mac: **Cmd+A**) to select everything, and press **Delete**.
5. On your computer, open the file **`apps-script/Code.gs`** from the downloaded folder with a text editor (Notepad, TextEdit, gedit… any is fine).
6. Select everything in it (**Ctrl+A**), copy it (**Ctrl+C**), go back to the Apps Script tab, and paste it (**Ctrl+V**).
7. Click the **💾 Save** icon (or press **Ctrl+S**).
8. Go back to the tab with your Google Sheet and **reload the page** (press **F5**).
9. Wait about 5 seconds. A new menu called **Job Parser** appears at the top, next to **Help**.
10. Click **Job Parser → 1. Setup / repair tabs**.
11. Google asks for permission the first time:
    - Click **Continue** and choose your Google account.
    - You will see **"Google hasn't verified this app"**. This is normal: it's your own script, not a published app.
    - Click **Advanced** → **Go to (your project name) (unsafe)** → **Allow**.
12. If nothing happened after allowing, click **Job Parser → 1. Setup / repair tabs** again.
13. You get the message **"Setup done"**, and your sheet now has these tabs at the bottom: **Matches, Jobs, Profile, Settings, Log**.

✅ The sheet is ready.

---

## 4. Get an OpenRouter API key

OpenRouter lets the sheet talk to AI models (Gemini, Claude, GPT…) with one key.

1. Go to **https://openrouter.ai** and click **Sign in** (you can use your Google account).
2. Add credit: click your profile picture → **Credits** → **Add credits**. **$5** is plenty to start.
3. Create a key: click your profile picture → **Keys** → **Create key**.
   - Name: `parserius`
   - **Credit limit: set one, e.g. `5`.** Then even if the key leaked, nobody could spend more than that.
4. Click **Create** and **copy the key** (it starts with `sk-or-`).

> 🔒 **Never paste this key into a chat, an email, a GitHub file or a sheet cell.** You will paste it only into the sheet's private key box in the next step.

---

## 5. Connect the sheet to the AI

1. In your Google Sheet, click **Job Parser → 2. Set OpenRouter API key**.
2. Paste the key and click **OK**. You see **"Key saved"**. The key is now stored in the script's private settings, not in any cell.
3. Click **Job Parser → 3. Test OpenRouter models**.
4. You should see two green checkmarks ✅ (one for the "filter" model, one for the "letter" model).
   - If you see ❌: open the **Settings** tab, go to **https://openrouter.ai/models**, pick another model, copy its ID (e.g. `anthropic/claude-haiku-5.5`), paste it into the `filter_model` or `letter_model` row, and test again.

---

## 6. Put your CV into the sheet

The AI writes cover letters **only** from what you put here. It never invents experience.

1. Open the **Profile** tab.
2. Click cell **A2**. It contains a template.
3. Replace the template with your own CV as plain text: name, title, years of experience, jobs with what you built and results, skills, education, languages.
   - Tip: open your CV PDF, select all the text, copy, and paste it into A2. Then delete your phone number and address; the letters don't need them.
4. Open the **Settings** tab and change the `signature` row from `Your Name` to your real name.

---

## 7. First run of the job boards

1. Click **Job Parser → Fetch job boards now** and wait until it finishes (up to a minute).
2. Open the **Log** tab. The last line looks like:
   ```
   Remotive: 30 | RemoteOK: 32 | WeWorkRemotely: 32 | Himalayas: 40 → new 117 (pre-skipped 108, sent to AI 9), already known 17
   ```
   - The numbers per site = jobs downloaded. If a site shows `ERROR`, see [Troubleshooting](#16-troubleshooting).
   - **pre-skipped** = dropped for free by simple rules (Senior titles, USA-only, older than 7 days…). That's normal and usually most of them.
   - **sent to AI** = the jobs worth checking.
3. Click **Job Parser → Run AI on new jobs now** and wait (up to a few minutes).
4. Look at the **Jobs** tab:
   - **Green rows** = match: you can apply, and a cover letter is written.
   - **Grey text** = skipped by the rules, or the AI said no. The **Reason** column says why.
   - **White rows** = still waiting for the AI.
   - **Red rows** = an error; the reason is in the **Reason** column.
5. Look at the **Matches** tab: your to-do list with the cover letters.

---

## 8. Turn on the automatic schedule

1. Click **Job Parser → 4. Start automatic schedule**.
2. From now on, even with the sheet closed:
   - the AI checks new jobs **every 15 minutes**
   - the job boards are fetched **every 6 hours**

If you only want the job boards, you're done! Steps 9–11 add LinkedIn.

---

## 9. Publish the sheet as a web app (for the extension)

The Chrome extension sends LinkedIn jobs to your sheet through a private web address.

1. Go to the **Apps Script** tab (if you closed it: in the sheet, **Extensions → Apps Script**).
2. Top right: click the blue **Deploy** button → **New deployment**.
3. Next to "Select type", click the **⚙️ gear** → choose **Web app**.
4. Fill in:
   - Description: `parserius`
   - **Execute as: Me**
   - **Who has access: Anyone**
5. Click **Deploy**. If Google asks for permission again, allow it like in step 3.
6. You now see a **Web app URL** that ends with **`/exec`**. Click **Copy** and paste it somewhere temporary (e.g. a Notepad file you delete later).
7. **Check it:** open a **private/incognito window** (Ctrl+Shift+N), paste the URL, and press Enter. You should see:
   ```
   {"ok":true,"service":"job-parser"}
   ```
   If you see "Sorry, unable to open the file", **Who has access** is not set to **Anyone**: go to **Deploy → Manage deployments → ✏️ Edit**, fix it, choose **Version: New version**, and click **Deploy**.
8. Get the token: in the sheet, click **Job Parser → Show extension token & URL**. Copy the long **token**.

> 🔒 "Who has access: Anyone" only means the address can be reached. Without your token, the sheet rejects everything, and the address can never reveal your OpenRouter key.

---

## 10. Install the Chrome extension

1. Open Chrome and type **`chrome://extensions`** in the address bar, then press Enter.
2. Top right: turn on **Developer mode**.
3. Click **Load unpacked** (top left).
4. Choose the **`extension`** folder inside the `parserius-main` folder you downloaded, and click **Select**.
5. **Job Parser (personal)** appears in the list.
6. Click the **🧩 puzzle icon** in Chrome's toolbar → click the **📌 pin** next to **Job Parser**, so its icon stays visible.
7. Click the **Job Parser** icon → **Settings**:
   - **Web app URL:** paste the URL from step 9 (ends with `/exec`).
   - **Extension token:** paste the token from step 9.
   - Click **Save**, then **Test connection**.
   - You should see **✔ Connected to your sheet**.
8. Now delete the temporary note with the URL and token.

---

## 11. Run LinkedIn sessions

1. In Chrome, log in to **LinkedIn**.
2. Stay on a LinkedIn tab and click the **Job Parser** icon → **Start session**.
3. The tab opens the first job search (Cyprus). **Don't touch that page** from now on.
4. A small panel appears at the **bottom-left** of the page and shows what's happening, e.g.:
   ```
   Cyprus, page 1: 25 jobs, 16 skipped by rules, 0 already in sheet, 9 to open
   ```
5. It opens the promising jobs one by one, with random human-like pauses, reads each description, and sends it to your sheet. The AI checks them within 15 minutes.
6. Rules while it runs:
   - **Keep the tab visible.** It can be in its own window or on a second monitor, but not minimized. Hidden = paused.
   - **Touching the page pauses it** (mouse movement, click, scroll, keyboard). Click **Resume** in the panel to continue.
   - You can use **other windows and tabs** normally.
7. A session ends by itself after **40–70 jobs**. After a **10–25 minute** break, the next one **starts by itself** in the same tab (keep it open).
8. To stop: click **Stop session** in the panel, or **Stop** in the popup.

**It stops immediately, and does nothing for 24 hours, if LinkedIn shows a captcha, a security check or a login page.** Don't try to work around it; just wait.

---

## 12. Everyday use

1. Open the **Matches** tab. Each row is a job you can apply to, with a ready cover letter.
2. Read the job (click the link), adjust the letter if you like, and apply **yourself**.
3. In the **Jobs** tab, set **My status** for that job: `applied`, `skip`, `interview`, `rejected` or `offer`. Jobs marked `applied`, `skip` or `rejected` disappear from **Matches**.
4. Check the **Log** tab now and then for errors.

---

## 13. How the AI decides

A job becomes a **MATCH** (green, with a cover letter) only if **all** of this is true:

- **Role:** DevOps, Platform Engineering, SRE or MLOps.
- **Level:** middle (about 2–5 years), or not stated. Senior / Lead / Junior are excluded.
- **Location:** the posting must **say** that someone in Azerbaijan can work for them remotely:
  - "worldwide", "work from anywhere", "any country"
  - "anywhere in EMEA" (without an EU/UK work-permit requirement)
  - a list of countries that includes Azerbaijan
  - only a timezone requirement that UTC+4 fits
- **If the posting doesn't say, the answer is no.** The AI must quote the sentence that proves it (the **Evidence** column). No quote = no match.
- **Not:** gambling or defense companies, or a required language other than English/Russian.

**Before the AI** (free, no cost), simple rules drop jobs that clearly can't work: older than 7 days, On-site/Hybrid, Senior/Lead/Junior titles, other roles, USA-only and similar locations.

> Want to use it for another country, languages or roles? Edit the rules in the **Settings** tab, and the `CLASSIFY_SYSTEM` text in `Code.gs`.

---

## 14. Settings you can change

### In the sheet's **Settings** tab

| Setting | What it does | Default |
|---|---|---|
| `filter_model` | Cheap AI model that checks every job | `anthropic/claude-haiku-5.5` |
| `letter_model` | Better AI model for cover letters (matches only) | `anthropic/claude-sonnet-5.5` |
| `batch_size` | Jobs the AI checks per run (every 15 min) | `15` |
| `letter_max_words` | Cover letter length | `170` |
| `letter_extra_points` | Extra instructions for every letter | empty |
| `signature` | Name under the letter | `Your Name` |
| `max_age_days` | Older jobs are skipped | `7` |
| `title_include` / `title_exclude` | Which job titles are kept / dropped (regex) | DevOps-type titles / Senior, Lead, Junior… |
| `location_deny` / `location_allow` | Locations dropped / always kept (regex) | USA, India… / worldwide, EMEA, Azerbaijan |
| `workplace_deny` | On-site / Hybrid are dropped | `on-site`, `hybrid` |
| `location_priority` | Locations always sent to the AI | Cyprus, Serbia and their cities |
| `sources_enabled` | Which job boards to fetch | all four |

Tip: you can use the same model for both: put the same ID in `filter_model` and `letter_model`.

### In the extension popup → **Settings → Limits**

| Limit | Default |
|---|---|
| Jobs per session | 40–70 |
| Max minutes per session | 0 (no limit) |
| Break between sessions | 10–25 min |
| Sessions per day | 6 |
| Jobs per day | 250 |
| Active hours | 0–24 (any time) |
| Max pages per search | 0 (all pages) |
| Start the next session by itself | on |
| Newest jobs first | on |
| Move to the next search once a page has nothing new | on (only after one full pass of that search that day) |

**Searches** (popup → Settings) are in priority order, one per line: `Label | LinkedIn search URL`. To add one: search on LinkedIn with your filters, copy the URL from the address bar, and add a line.

---

## 15. Updating to a new version

**Sheet code:**
1. Download the new `apps-script/Code.gs`, open **Extensions → Apps Script**, replace all the code, and click **Save**.
2. In the sheet, run **Job Parser → 1. Setup / repair tabs** (adds new settings and keeps yours).
3. **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy.** Without this, the web app keeps running the old code. The URL stays the same.

**Extension:**
1. Replace the files in your `extension` folder with the new ones.
2. Go to `chrome://extensions` → click **↻** on Job Parser.
3. Reload your LinkedIn tab. Your URL, token and settings are kept.

---

## 16. Troubleshooting

| Problem | Fix |
|---|---|
| No **Job Parser** menu | Reload the sheet and wait 5–10 s. Check that the code is saved in Apps Script. |
| ❌ in "Test OpenRouter models" | Wrong model ID or no credit. Pick a model from openrouter.ai/models and put its ID in Settings. Check your credit. |
| A job board shows `ERROR` in the Log | The site was down or changed. It usually works next time. If it keeps failing, remove it from `sources_enabled`. |
| Red `ERROR` rows | Read the Reason column. Then **Job Parser → Retry jobs with errors**. |
| Extension: "isn't JSON (HTTP 404)" | The web app URL is wrong or not public. Copy it again from **Deploy → Manage deployments** and check it in incognito (step 9.7). |
| Extension: "bad token" | Copy the token again from **Job Parser → Show extension token & URL**. |
| Popup: "Outside active hours" | Change **Active hours** in popup → Settings → Limits (`0`–`24` = any time). |
| Panel: "Paused: tab not visible" | Bring the LinkedIn window back on screen (not minimized). |
| Panel: "Job details did not load 3 times" | LinkedIn changed its page. Save a LinkedIn job search page (**Ctrl+S → Webpage, HTML only**) and use it to update `content.js`. |
| Popup: "Paused after a security check" | LinkedIn showed a captcha or login page. Wait the 24 hours. Then use lower limits. |
| A match that shouldn't be one | Read the **Evidence** column. You can tighten the rules in Settings or in the `CLASSIFY_SYSTEM` text in `Code.gs`. |
| An old job is still green | Run **Job Parser → Re-apply rules to existing rows** after changing rules. |

---

## 17. Safety and privacy

- **No secrets are stored in this repository.** Your OpenRouter key lives only in your script's private properties. The extension token and web app URL live only in your Chrome.
- **Set a credit limit** on your OpenRouter key (step 4).
- **Share the sheet view-only, never with edit access.** Editors can open Apps Script and see the private settings, including the key.
- **If the token ever leaks:** Apps Script → ⚙️ **Project Settings → Script Properties** → delete `EXT_TOKEN`. Then use **Show extension token & URL** to get a new one, and paste it into the extension.
- **If the OpenRouter key leaks:** delete it on openrouter.ai → Keys, create a new one, and set it with **Job Parser → 2. Set OpenRouter API key**.
- The extension **never clicks Apply, Easy Apply, Save or Dismiss**. It only clicks job titles in the list and the "Next" page button.
- Don't commit your exported sheets, CV or saved LinkedIn pages to GitHub. The `.gitignore` blocks the common ones.

---

## 18. What's in this repository

```
apps-script/
  Code.gs          Google Sheet back end: job boards, free rules, AI check, cover letters, web app for the extension
extension/
  manifest.json    Chrome extension definition
  common.js        Limits, rules and shared helpers
  content.js       Runs on LinkedIn: reads job cards and descriptions, human-like pacing, safety stops
  background.js    Sends jobs to your sheet
  popup.html/.js   The popup: start/stop, status, settings, limits
```
