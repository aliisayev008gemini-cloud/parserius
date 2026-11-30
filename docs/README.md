# Parserius documentation

| Document | For | What's in it |
|---|---|---|
| [../README.md](../README.md) | Everyone | What Parserius does, everyday use, LinkedIn sessions, how the AI decides, settings, updating, privacy |
| [setup-guide.md](setup-guide.md) | New users | Step-by-step setup with a check after every step, and fixes for common problems |
| [architecture.md](architecture.md) | Curious users, developers | The parts, job lifecycle, where data is stored, sheet code files, `ctx`, extension files, security model |
| [api.md](api.md) | Developers | The sheet's web app API: request format and every action |
| [development.md](development.md) | Developers | Tests, coding rules, known traps, branches, roadmap |
| [maintainer.md](maintainer.md) | Whoever publishes releases | Library spike, template sheet, releases, Chrome Web Store |
| [superpowers/specs/…design.md](superpowers/specs/2026-11-22-personal-profiles-and-dashboard-design.md) | Developers | The full design for profiles, the dashboard and milestones 1–4 |
| [superpowers/plans/…milestone-1….md](superpowers/plans/2026-11-22-milestone-1-any-person.md) | Developers | The task-by-task plan milestone 1 was built from |

**In one paragraph:**

- Parserius collects jobs from six job boards, the career boards of companies you list, and,
  optionally, LinkedIn into your own Google Sheet.
- Free regex rules generated from your preferences drop clear mismatches.
- A cheap AI model then checks the rest against your country, roles, levels, languages and
  industries. It only says "match" when the posting explicitly lets someone from your country apply,
  and it must quote the sentence that proves it. If you list countries you want to move to, on-site
  and hybrid jobs there count too, as long as the posting doesn't refuse visa sponsorship.
- Matches get a cover letter written from your CV.
- A Chrome extension dashboard controls everything.
- Each person runs their own copy, with their own key and a daily spending cap.
- It never applies to anything.
