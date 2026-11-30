# Setup guide (step by step, with checks)

This is the setup that is known to work: the code is pasted straight into your own Google Sheet.
After each step there's a **✔ Check** line. Don't move on until it's true.

You need Google Chrome, a Google account, and an OpenRouter account with a few dollars of credit
(https://openrouter.ai). It takes about 20 minutes.

---

## Part A: The Google Sheet

### A1. Create the sheet and paste the code
1. Go to https://sheets.new and name the sheet, e.g. **Jobs**.
2. Click **Extensions → Apps Script**. A new tab opens with a file `Code.gs`.
3. For **each** file in [`apps-script/lib/`](../apps-script/lib), click **+ → Script** and type the
   name without `.gs`: `ai`, `api`, `boards`, `core`, `jobs`, `menu`, `roles`, `rules`, `settings`.
   Delete the sample text in each new file and paste the file's whole content.
4. **Delete `Code.gs`**: hover over it, click **⋮**, then **Delete**. Don't add `Stub.gs` either;
   it's only for the library setup.
5. Press **Ctrl+S**.

✔ **Check:** the left list shows exactly those 9 files (plus `appsscript.json` if it's shown), and
saving shows no red error.

### A2. Run Setup and allow access
1. Go back to the sheet tab and reload it (F5). After a few seconds a **Job Parser** menu appears
   next to **Help**.
2. Click **Job Parser → 1. Setup / repair tabs**.
3. Google asks for permission:
   1. Click **Continue** and choose your account.
   2. You see "Google hasn't verified this app". That's expected: it's your own script.
   3. Click **Advanced → Go to … (unsafe) → Allow**.
4. If nothing happened after allowing, run **1. Setup** once more.

✔ **Check:** a "Setup done" message, and the tabs **Matches, Jobs, Profile, Settings, Log, Cost**.

### A3. Deploy the web app
1. In Apps Script, click **Deploy → New deployment**.
2. Click the **⚙ gear** next to "Select type" and choose **Web app**.
3. Set **Execute as: Me** and **Who has access: Anyone**. Click **Deploy** and allow access if asked.
4. Click **Copy** under **Web app → URL**. It ends in **`/exec`**.

✔ **Check:** paste that URL into an **Incognito window** (Ctrl+Shift+N). You should see:

```
{"ok":true,"service":"job-parser","version":2}
```

If you see a Google error page, the deployment isn't right. Open **Deploy → Manage deployments**,
and check that the type is **Web app** and **Who has access** is **Anyone**.

> Only use the URL from **Manage deployments**. Each **New deployment** gets a new URL, so if you
> make another one, use the new URL and connect again (step A4).

### A4. Make the connect code
1. In the sheet, click **Job Parser → Connect extension**.
2. It asks for the web app URL. Paste the `/exec` URL from A3 and click **OK**.
3. A window shows a code that starts with `PRS1.`. Click **Copy**.

✔ **Check:** you have a `PRS1.…` code. It contains your web app URL and your private token,
so treat it like a password.

---

## Part B: The Chrome extension

### B1. Install it
1. Download this repository: on GitHub click **Code → Download ZIP**, then unzip it somewhere you
   won't delete. Or `git clone` it.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the **`extension`** folder, the one that contains
   `manifest.json`.
4. Pin it: click the 🧩 puzzle icon, then the 📌 next to **Parserius**.

✔ **Check:** a **Parserius** card on `chrome://extensions` with no red "Errors" button.

### B2. Connect
1. Click the Parserius icon, then **Dashboard**. A full tab opens.
2. In **Connection**, paste the `PRS1.` code and click **Connect**.

✔ **Check:** **✔ Connected**, and the status bar says "Sheet: connected".

---

## Part C: Getting started checklist

The dashboard shows a **Getting started** bar until all of these are done.

### C1. OpenRouter key
1. On https://openrouter.ai, open **Keys → Create key**. Give it a **credit limit** (e.g. $5).
2. In **Dashboard → Connection**, paste the key (it starts with `sk-or-`) and click **Save key**.

✔ **Check:** "Key saved". The key is stored in your sheet's private properties and is never shown again.

### C2. Test the AI models
In **Connection**, click **Test models**.

✔ **Check:** both `filter_model` and `letter_model` show ✔. A ✖ usually means no credit, or that the
model ID no longer exists. Pick another model at https://openrouter.ai/models and put its ID in
**Preferences → Advanced**.

### C3. Your CV
In **CV & me**, paste your CV as plain text and click **Save CV**. The AI writes cover letters
**only** from this text, so put in everything you want it to use: roles, tools, numbers, links.

### C4. Preferences
In **Preferences**, fill in at least **your country** and **the roles you want**. Then set:
- **levels:** junior / middle / senior / lead, and "unclear" for postings that don't say
- **languages** you work in
- **regions that include you** (e.g. EMEA, Europe, worldwide)
- **places that never include you** (e.g. USA, Canada)
- **industries to avoid**

Click **Save preferences**.

✔ **Check:** "Saved. Rules updated." **Advanced** shows the rules generated from your answers.

### C5. Schedule
In **Connection**, under Schedule, click **Turn on**.

✔ **Check:** the status bar says "Schedule: on". From now on, the job boards are fetched every
6 hours and the AI checks new jobs every 15 minutes, even with Chrome closed.

### C6. First run
In **Matches**, click **Fetch job boards now**. When jobs appear in **Jobs** (about 1–2 minutes),
click **Run AI now**.

✔ **Check:**
- **Log & cost** shows `fetchBoards … → new N …` and then `processNewJobs checked …`.
- **Jobs** fills up with SKIPPED, CHECKED and MATCH rows.
- **Matches** lists jobs with a cover letter.

Each AI run checks `batch_size` jobs (15 by default). The schedule works through the rest.

---

## Part D: LinkedIn (optional)

> ⚠️ Automating LinkedIn is against LinkedIn's terms, even slowly. Use it at your own risk.

1. Log in to LinkedIn in the same Chrome profile.
2. In **Dashboard → LinkedIn**, click **Create searches from my roles** (or paste your own:
   `Label | https://www.linkedin.com/jobs/search…`, one per line), then **Save searches**.
3. Click **Start session**. Leave the LinkedIn tab visible and don't touch it. Touching it pauses
   the session; click **Resume** in the small panel to continue.

A session opens 40–70 jobs, then takes a 10–25 minute break and continues by itself. Limits are in
the same section.

---

## When something goes wrong

| What you see | Cause and fix |
|---|---|
| No **Job Parser** menu | Reload the sheet and wait 10 s. Make sure `menu.gs` is there and saved. |
| Setup error naming a file and line | That file was pasted incompletely. Paste it again (Ctrl+A in VS Code / GitHub "Raw"). |
| "Your sheet web app was not found (HTTP 404)" | The connect code points to a URL that doesn't exist. Copy the URL from **Deploy → Manage deployments**, check it in Incognito (A3), run **Connect extension** again and paste the **new** code. Old codes made before this fix may contain a wrong URL taken automatically from Google. |
| "Sheet answered with something that isn't JSON" | Usually **Who has access** isn't **Anyone**, or the Apps Script project has an error. Open the URL in Incognito to see the page. |
| "bad token" | The token changed. Run **Connect extension** again and paste the new code. |
| "Your sheet code is out of date" | Paste the newest `lib/*.gs` files, then **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. |
| Code changes have no effect on the dashboard | The web app runs the *deployed* version. Make a **New version** of the existing deployment (same URL). |
| Two copies of a function / strange errors after an upgrade | An old `Code.gs` or `Stub.gs` is still in the project. Delete it, leaving only the 9 lib files. |
| Log: "Finish your preferences in the dashboard" | Fill in country and roles (C4). |
| Log: "Daily AI budget reached" | Wait until tomorrow, or raise `daily_ai_budget_usd` in **Preferences → Advanced**. |
| Red **ERROR** rows | Read the Reason (often an OpenRouter error), then click **Jobs → Retry errors**. |

More is in the main [README](../README.md#11-troubleshooting).
