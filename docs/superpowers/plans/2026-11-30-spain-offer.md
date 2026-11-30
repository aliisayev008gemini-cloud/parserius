# Plan: from matches to an offer (relocation, Spain first)

**Goal:** help someone land an offer from an employer in the country they want to move to (Spain
first). The work is ordered by impact on that goal. The design for milestone 1 is in
[the milestone 1 spec](../specs/2026-11-22-personal-profiles-and-dashboard-design.md). This plan
builds on the relocation support from the same branch (`feature/m2-relocation`): relocation countries,
the visa check, Jobicy, Adzuna and company boards.

| # | Feature | Why it moves you closer to an offer | Status |
|---|---|---|---|
| 1 | **Suggested employers per relocation country.** 24 company career boards (Greenhouse, Lever, Ashby) that listed jobs in Spain on 2026-11-30, offered as one-click picks. | Company boards are the most complete and freshest source for local employers. Finding good boards was the main gap. | done |
| 2 | **Spain signals on every job:** employer country, stated salary, and a `min_salary` floor (EUR/year). | Puts local employers first. Skilled-worker visas usually need a minimum salary. | done |
| 3 | **Fit score and CV tips for matches.** The cheap model compares the full CV with the job and returns a score, strengths, gaps and CV tips. Matches are ranked best fit first. | Apply first where you're strongest, and tailor the CV per job. | done |
| 4 | **Letters in the posting's language** (`letter_language`: auto or fixed). | Spanish employers often post in Spanish. | done |
| 5 | **Application tracker:** `Status date`, an `applications` action, follow-ups after `follow_up_days`, and an `onEdit` stamp for edits made in the sheet. | Follow-ups raise reply rates. Interviews and offers stay visible. | done |
| 6 | **Daily email digest** of new matches, best fit first, after `digest_hour`. Uses the 15-minute run, no extra trigger. | Applying early matters. | done |
| 7 | **Cross-source duplicates:** same company + title from another source within 30 days. | Less AI cost and clutter as sources grow. | done |

## Considered and left out

- **Tecnoempleo** (Spanish tech board): its `robots.txt` disallows the RSS endpoint.
- **Relocate.me:** no public feed or API.
- **Arbeitnow:** almost all of its jobs are German-language DACH roles.
- **InfoJobs:** the API needs an approved developer app. Worth adding if one is approved.
- **Hard-coded visa salary thresholds:** they change and depend on the route, so `min_salary` is the
  person's own figure.

## Next candidates

- Employment type and must-haves (milestone 2 in the spec).
- Re-check the suggested-employer list from time to time. Boards move, and `CompanyBoards` health
  shows failures.
- InfoJobs, once a developer app is approved.
- The library stub (`apps-script/Stub.gs`) has no entry point for `onEdit`. Library mode would need
  one. Pasted-code mode, the supported setup, works as is.
