# Cadence — Body Weight & PPL + Core/Cardio Tracker

A calm, warm-toned multi-page fitness web app designed around **daily body-weight goal tracking first**, paired with a dedicated **Push / Pull / Legs / Core & Cardio** workout tracker.

No Node, build tools, accounts, or server required. All data is saved privately in your browser's `localStorage`.

## Running Locally

- **Local server (recommended for editing):** Double-click **`start-server.bat`** to start a lightweight built-in PowerShell server at `http://127.0.0.1:4173/` and open it in your browser (caching is disabled, so press `F5` after saving changes). Close the window or press `Ctrl+C` to stop it.
  - Or run from PowerShell inside this folder: `powershell -ExecutionPolicy Bypass -File .\serve.ps1 -Open`
- **Direct file:** You can also double-click **`index.html`** directly without running a server.
- **Note on saved data:** Browsers keep `localStorage` separate between `http://127.0.0.1:4173` and `file://`, so pick one method and stick with it (you can move data anytime using **Goals → Safety & backups**).

## Easy Backups & Reverting

- **Your logged data (weights, workouts, goal, custom routines):** Open **Goals → Safety & backups** (or click **Back up & revert** in the footer) to download a single backup file, restore a file with a preview first, save manual checkpoints, or click **Revert** on any automatic safety checkpoint.
- **The app files themselves (before editing design/code):**
  - Double-click **`backup-app.bat`** to save a dated `.zip` snapshot inside `backups\`.
  - Double-click **`restore-app.bat`** to pick a saved snapshot and revert your files cleanly (automatically saves a `before-restore` safety copy first and never touches your browser's saved logs).

## Pages

1. **Today (`#/today`)** — Priority-first landing page showing your current weight, how you compare to *today's* interpolated goal target, a quick 2-second daily weigh-in stepper, a 14-day trend snapshot, a prompt to start today's scheduled workout (which launches the focused **`#/session`** logger where you check off completed sets and leave missed sets unchecked as skipped, plus resumes in-progress sessions), a slim daily walks & runs strip, and a minimal Mon–Sun rhythm strip.
2. **Weight (`#/weight`)** — Full interactive SVG trend chart (`14D` / `30D` / `90D` / `All`) with toggleable 7-day moving average, goal-pace line, and raw scale points, secondary rate/streak/low-high stats, optional BMI, CSV export, and an editable daily journal.
3. **Workouts (`#/workouts`)** — Dedicated planner and logbook (separate from active workout logging): **Routines** (Mon–Sun weekday schedule or auto 4-day rotation + inline default sets/weight/reps editing for **Push → Pull → Legs → Core / Cardio**), **`Walks & runs`** (casual daily walks/runs rolled into one collapsible row per day), and **History** (completed vs skipped sets clearly shown, with `Edit session` and `Repeat session` opening in `#/session`).
4. **Progress (`#/progress`)** — Secondary training insights (counting completed sets only): split balance donut, 8-week stacked working-sets bar chart, 12-week activity heatmap (including walks/runs), exercise progression explorer (`Est. 1RM`, `Weight`, `Volume`, `Duration`, `Distance`), **Set duration trend** line chart (`Avg / set`, `Total time`, `Sec / rep` from the optional per-set mini timer), and personal bests table.
5. **Goals (`#/goals`)** — Set **Lose**, **Gain**, or **Maintain / Recomp** goals with live daily/weekly pace sustainability feedback, automatic quarter milestones with personal reward notes, instant `lbs`/`kg` conversion, JSON/CSV export & import, and a one-click **Start fresh** wizard to clear the 30-day sample data.
