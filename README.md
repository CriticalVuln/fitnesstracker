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

1. **Today (`#/today`)** — Priority-first landing page showing your current weight, how you compare to *today's* interpolated goal target, a quick 2-second daily weigh-in stepper, an interactive **Weight trend** chart (`14D` / `30D` / `90D` / `All` with toggleable 7-day trend, goal pace, and scale points, low/high/BMI range stats, and a **Past weigh-ins** editor/CSV modal), **today's inline workout tracker card** (tap **Start** to expand your scheduled routine right on the front page with live workout timer, manual duration editing, `30s` / `1m` / `3m` rest intervals, optional mini per-set timers, weight/reps tracking, checked vs skipped sets, and finish/save), a slim daily walks & runs strip, and a minimal Mon–Sun rhythm strip.
2. **Exercises (`#/exercises`)** — Simple single-exercise breakdown page: pick any exercise (filtered by split if desired) to inspect a dual **Weight & reps over time** trend chart (`Top set` / `Avg / set` / `Total reps`, plus auto-adapted charts for bodyweight, timed holds, and cardio), progressive overload cue, 4 key stat cards (heaviest set, est. 1RM, avg/total volume, set completion %), secondary **Strength & volume** and **Set duration** trend charts, and a reverse-chronological per-exercise session log.
3. **Workouts (`#/workouts`)** — Strictly for setting up your **weekly schedule** (`By weekday` Mon–Sun or `Auto rotation`) and customizing the default exercises, sets, weights, and reps in each **Push → Pull → Legs → Core / Cardio** routine.
4. **Progress (`#/progress`)** — Three clean tabs: **Overview** (**Workout completion** consistency tracker with per-session `0–100%` trend chart, full vs partial workout counts, full-workout streak, and per-split completion bars; completed-sets-only split balance donut, 8-week stacked working-sets bar chart, 12-week heatmap distinguishing partial vs full days, exercise progression explorer, **Set duration trend** line chart, and personal bests linked to `#/exercises`), **History** (expandable past workouts with `Full · 100%` / partial `%` / missed badges, skipped-exercise markers, workout duration, `Edit session`, and `Repeat session`), and **`Walks & runs`** (casual daily walks/runs rolled into one collapsible row per day).
5. **Goals (`#/goals`)** — Set **Lose**, **Gain**, or **Maintain / Recomp** goals with live daily/weekly pace sustainability feedback, automatic quarter milestones with personal reward notes, instant `lbs`/`kg` conversion, JSON/CSV export & import, and a one-click **Start fresh** wizard to clear the 30-day sample data.
