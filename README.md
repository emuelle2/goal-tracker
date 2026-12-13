# Goal Tracker

A free, installable iPhone web app (PWA). One page shows the week (custom start day) with every goal as a row.
Every goal is logged per day as a checkbox or a number; daily, weekly and monthly goals roll those days up
(e.g. work out ≥ 4× per week, drinks ≤ 15 per month, body weight daily).

Data is stored on the device (IndexedDB). Use **Settings → Export backup** regularly.

## Deploy (GitHub Pages)
1. Push to `main`.
2. Repo **Settings → Pages → Deploy from a branch → main / (root)**.
3. Open `https://emuelle2.github.io/goal-tracker/` in Safari → **Share → Add to Home Screen**.

## Features
- **Week** tab: every goal as a row, one cell per day (custom week start day). Pace badges for weekly/monthly goals and challenges.
- **Goals:** checkbox or number; repeating (daily with optional weekdays-only, every N weeks/months) or challenges (start date + length).
  Measures: total, average, or change (last − first); targets "at least" / "at most".
- **Category goals** (entry type "Category"): e.g. Workouts → Lifting / Running / Biking. Pick or add a category when logging a day;
  each counts 1 (or once per day). Hide old categories in Settings (history kept). Stats shows a breakdown and category filters.
- **Reorder & archive:** Week → Reorder moves sections and goals within a section; archive goals to hide them but keep history.
- **Calendar** tab: month grid per goal (tap a day to edit) or an overview of all daily goals.
- **Stats** tab: weekly hit rate, challenges, streak/best streak/success rate, 90-day trend with 7-day average,
  recent periods, day-of-week patterns, past-year heatmap.

## Structure
```
index.html          app shell + tab bar
styles.css          styles (light/dark)
manifest.json       install metadata
sw.js               offline support (network-first, cache fallback)
js/app.js           state, routing, sheets (entry, goal form, detail, settings)
js/goals.js         windows, roll-ups, targets, pace, streaks
js/periods.js       date helpers
js/charts.js        bar / line / heatmap charts
js/db.js            IndexedDB: goals, entries, settings
js/ui.js            helpers: elements, numbers, sheet, toast
js/views/*.js       week, calendar, stats views
icons/              home screen icons
```

## Local testing
Service workers need http(s), so don't open index.html directly. From this folder:
```
python -m http.server 8000
```
then visit http://localhost:8000.

## Notes
- Use relative paths (`./js/app.js`) — the site lives under `/goal-tracker/`.
- If you add a new file, add it to `ASSETS` in `sw.js` so it works offline.
