# Changelog

## v1.0.0 — 2026-12-12
Initial release. Installable iPhone web app (PWA) hosted on GitHub Pages; data stored on-device (IndexedDB).
Tested only on desktop

- **Goals:** Checkbox, Number, or Category entries; logged per day.
- **Repeating goals:** daily (optional weekdays-only), weekly or monthly, every N periods; targets "at least" / "at most"; totals, averages, or change.
- **Challenges:** fixed start date and length (e.g. lose 10 lbs in 3 months).
- **Category goals:** pick or add categories when logging; hide old ones without losing history.
- **Week view:** all goals on one page, custom week start day, pace badges (on pace / behind / trending over).
- **Calendar:** month view per goal or overview of all daily goals.
- **Stats:** streaks, success rate, weekly hit rate, 7-day trend, day-of-week patterns, category breakdown, past-year heatmap.
- **Backup:** export/import JSON.


## v1.0.1 — 2026-12-12
First commit to github, to be tested on iPhone
- Hidden categories can be permanently deleted (with their history), after a confirmation.
- Fixed squeezed Export/Import buttons; pop-up panels have a max width on desktop.
- Fixed stale caching so updates show on a normal reload; version shown in Settings.