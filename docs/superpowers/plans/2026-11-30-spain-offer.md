# Plan: from matches to an offer (relocation, Spain first)

**Goal:** help someone land an offer from an employer in the country they want to move to (Spain
first). The work is ordered by impact on that goal. The design for milestone 1 is in
[the milestone 1 spec](../specs/2026-11-22-personal-profiles-and-dashboard-design.md). This plan
builds on the relocation support from the same branch (`feature/m2-relocation`): relocation countries,
the visa check, Jobicy and company boards.

| # | Feature | Why it moves you closer to an offer | Status |
|---|---|---|---|
| 1 | **Suggested employers per relocation country.** 29 company career boards (Greenhouse, Lever, Ashby, Teamtailor) that listed jobs in Spain on 2026-11-30, offered as one-click picks. | Company boards are the most complete and freshest source for local employers. Finding good boards was the main gap. | done |
| 2 | **Spain signals on every job:** employer country, stated salary, and a `min_salary` floor (EUR/year). | Puts local employers first. Skilled-worker visas usually need a minimum salary. | done |
| 3 | **Fit score and CV tips for matches.** The cheap model compares the full CV with the job and returns a score, strengths, gaps and CV tips. Matches are ranked best fit first. | Apply first where you're strongest, and tailor the CV per job. | done |
| 4 | **Letters in the posting's language** (`letter_language`: auto or fixed). | Spanish employers often post in Spanish. | done |
| 5 | **Application tracker:** `Status date`, an `applications` action, follow-ups after `follow_up_days`, and an `onEdit` stamp for edits made in the sheet. | Follow-ups raise reply rates. Interviews and offers stay visible. | done |
| 6 | **Daily email digest** of new matches, best fit first, after `digest_hour`. Uses the 15-minute run, no extra trigger. | Applying early matters. | done |
| 7 | **Cross-source duplicates:** same company + title from another source within 30 days. | Less AI cost and clutter as sources grow. | done |

## More sources (added after the first round)

| Source | How | Notes |
|---|---|---|
| **Jobgether** | Its documented jobs API (`/api/v1/jobs`, allowed in its `robots.txt`): keyword × country, hybrid included. | No descriptions in the list, and offer pages refuse automated requests, so screening uses title, location, seniority and salary. |
| **Teamtailor** | Each company's public RSS feed (`{company}.teamtailor.com/jobs.rss`): full descriptions, workplace and locations. | Popular with Spanish employers (Idealista, Kave Home, Seedtag, Paack, Lingokids). |
| **Relocate.me** | The job sitemap, then the JobPosting JSON-LD of pages in the relocation countries (both allowed by `robots.txt`; `/api/` is not used). | The sitemap lists only the current jobs, a few dozen. |

## Considered and left out

- **Tecnoempleo** (Spanish tech board): its `robots.txt` disallows Claude and Anthropic agents entirely,
  and the RSS endpoint for everyone.
- **Joppy:** a reverse-recruiting platform (companies contact candidates). It has only a few dozen public
  job pages and no structured data. Making a profile there is the way to use it.
- **InfoJobs:** the API needs a registered app (new registrations are closed), and `robots.txt`
  disallows its search pages for all crawlers, which return a captcha anyway. It was built and then removed.
- **Adzuna:** the API isn't free, and the site blocks automated requests (403, even for `robots.txt`).
  Built and then removed.
- **Arbeitnow:** almost all of its jobs are German-language DACH roles.
- **Hard-coded visa salary thresholds:** they change and depend on the route, so `min_salary` is the
  person's own figure.

## Next candidates

- Employment type and must-haves (milestone 2 in the spec).
- Re-check the suggested-employer list from time to time. Boards move, and `CompanyBoards` health
  shows failures.
- The library stub (`apps-script/Stub.gs`) has no entry point for `onEdit`. Library mode would need
  one. Pasted-code mode, the supported setup, works as is.
