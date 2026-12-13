# Changelog

## v1.2.1 — 2026-12-13
- Number entry no longer opens the keypad automatically; use + / − first, tap the box to type.
- When a day is empty, + / − start from your most recent value (shown as a hint).

## v1.2.0 — 2026-12-12
- **Reach a target by a date:** new "Latest value" measure (e.g. reach 180 lbs) — met when your most recent value hits the target.
- Pace compares you to a straight-line plan from your first value to the target on the end date (Ahead / On pace / Behind); the trend chart shows the plan line.
- Challenges can end **on a specific date** ("Lasts: until a date…") instead of a number of days/weeks/months.

## v1.1.0 — 2026-12-12
- **Reorder mode** on the Week tab: move whole sections (e.g. Monthly → Daily → Weekly → Challenges) and goals within a section. Order also applies to the Calendar and Stats goal lists.
- Challenges are sorted by end date.
- **Archive goals:** hide a goal from the Week view while keeping its history; restore or delete from Settings.
- **Category order:** ↑ / ↓ arrows in Settings → Categories; hidden categories stay at the bottom.
- New goals (and goals moved to a different period) go to the bottom of their section.

## v1.0.1 — 2026-12-12
- Hidden categories can be permanently deleted (with their history), after a confirmation.
- Fixed squeezed Export/Import buttons; pop-up panels have a max width on desktop.
- Fixed stale caching so updates show on a normal reload; version shown in Settings.

## v1.0.0 — 2026-12-12
Initial release. Installable iPhone web app (PWA) hosted on GitHub Pages; data stored on-device (IndexedDB).

- **Goals:** Checkbox, Number, or Category entries; logged per day.
- **Repeating goals:** daily (optional weekdays-only), weekly or monthly, every N periods; targets "at least" / "at most"; totals, averages, or change.
- **Challenges:** fixed start date and length (e.g. lose 10 lbs in 3 months).
- **Category goals:** pick or add categories when logging; hide old ones without losing history.
- **Week view:** all goals on one page, custom week start day, pace badges (on pace / behind / trending over).
- **Calendar:** month view per goal or overview of all daily goals.
- **Stats:** streaks, success rate, weekly hit rate, 7-day trend, day-of-week patterns, category breakdown, past-year heatmap.
- **Backup:** export/import JSON.
