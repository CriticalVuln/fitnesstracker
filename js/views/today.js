/* ==========================================================================
   Cadence — View: Today (Calm Priority-First Landing Page)
   ========================================================================== */

window.Cadence = window.Cadence || {};
window.Cadence.Views = window.Cadence.Views || {};

window.Cadence.Views.Today = (function () {
  const U = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;
  const Store = window.Cadence.Store;
  const Charts = window.Cadence.Charts;
  const UI = window.Cadence.UI;

  let previewSplit = null;
  let lastScheduleSig = '';
  let showNoteInput = false;

  function buildStatusSentence(summary, goal, unit) {
    if (!summary.hasData) {
      return `Log your first weigh-in below to track daily progress toward <strong>${U.fmtWeight(goal.targetWeight)} ${U.escapeHtml(unit)}</strong>.`;
    }
    if (goal.mode === 'maintain') {
      const diff = U.round1(summary.currentWeight - goal.targetWeight);
      if (Math.abs(diff) <= 0.1) {
        return `Right on your target weight of <strong>${U.fmtWeight(goal.targetWeight)} ${U.escapeHtml(unit)}</strong>.`;
      }
      const dir = diff > 0 ? 'above' : 'below';
      const inZone = Math.abs(diff) <= summary.maintainBand;
      return `<strong>${U.fmtWeight(Math.abs(diff))} ${U.escapeHtml(unit)} ${dir}</strong> center (${U.fmtWeight(goal.targetWeight)} ± ${U.fmtWeight(summary.maintainBand)} ${U.escapeHtml(unit)}) · ${inZone ? 'comfortably in range' : 'gentle nudge needed'}.`;
    }

    if (summary.reached) {
      return `You reached your goal of <strong>${U.fmtWeight(goal.targetWeight)} ${U.escapeHtml(unit)}</strong>. Ready to maintain or set a new target.`;
    }

    const toGo = Math.abs(summary.remainingToGoal);
    const tol = unit === 'kg' ? 0.15 : 0.2;
    let paceText = '';
    if (Math.abs(summary.aheadAmount) <= tol) {
      paceText = `<strong>Right on today's mark</strong> (${U.fmtWeight(summary.todayTarget)} ${U.escapeHtml(unit)})`;
    } else if (summary.aheadAmount > 0) {
      paceText = `<strong>${U.fmtWeight(summary.aheadAmount)} ${U.escapeHtml(unit)} ahead</strong> of today's mark (${U.fmtWeight(summary.todayTarget)} ${U.escapeHtml(unit)})`;
    } else {
      paceText = `<strong>${U.fmtWeight(Math.abs(summary.aheadAmount))} ${U.escapeHtml(unit)} behind</strong> today's mark (${U.fmtWeight(summary.todayTarget)} ${U.escapeHtml(unit)})`;
    }
    return `${paceText} · <span class="tabular">${U.fmtWeight(toGo)} ${U.escapeHtml(unit)}</span> to go`;
  }

  function renderJourneyPanel(summary, goal, unit) {
    if (goal.mode === 'maintain') {
      const span = summary.maintainBand * 2; // full track covers target ± 2*band
      const offset = (summary.currentWeight - goal.targetWeight) / span; // -1..1
      const markerPct = Math.max(4, Math.min(96, 50 + offset * 50));
      return `
        <div class="journey-panel">
          <div class="journey-top">
            <div>
              <div class="card-kicker">Maintenance zone</div>
              <div style="font-family:var(--font-display);font-size:1.55rem;margin-top:4px;" class="tabular">
                ${U.fmtWeight(goal.targetWeight - summary.maintainBand)}–${U.fmtWeight(goal.targetWeight + summary.maintainBand)} <span style="font-size:0.95rem;color:var(--ink-muted);">${U.escapeHtml(unit)}</span>
              </div>
            </div>
            <a href="#/goals" class="card-link" style="font-size:var(--text-xs);">Edit goal ${Icons.arrowRight}</a>
          </div>
          <div style="padding:18px 0 8px;">
            <div class="maintain-band-track">
              <div class="maintain-band-zone"></div>
              <div class="maintain-band-marker" style="left:${markerPct.toFixed(1)}%;"></div>
            </div>
            <div class="journey-ends">
              <span>Low<strong class="tabular">${U.fmtWeight(goal.targetWeight - summary.maintainBand)}</strong></span>
              <span style="text-align:center;">Center<strong class="tabular">${U.fmtWeight(goal.targetWeight)}</strong></span>
              <span style="text-align:right;">High<strong class="tabular">${U.fmtWeight(goal.targetWeight + summary.maintainBand)}</strong></span>
            </div>
          </div>
          <div class="journey-facts">
            <div>
              <div class="journey-fact-label">7-day avg</div>
              <div class="journey-fact-val tabular">${summary.avg7 !== null ? `${U.fmtWeight(summary.avg7)} ${U.escapeHtml(unit)}` : '—'}</div>
            </div>
            <div>
              <div class="journey-fact-label">Weigh-in streak</div>
              <div class="journey-fact-val tabular">${summary.streak} ${summary.streak === 1 ? 'day' : 'days'}</div>
            </div>
            <div>
              <div class="journey-fact-label">Weekly drift</div>
              <div class="journey-fact-val tabular">${summary.actualWeeklyRate !== null ? U.fmtSigned(summary.actualWeeklyRate, unit) : '—'}</div>
            </div>
          </div>
        </div>
      `;
    }

    const paceDisplay = summary.daysRemaining > 0 && !summary.reached
      ? `${U.fmtSigned(summary.requiredWeekly, `${unit}/wk`)}`
      : (summary.reached ? 'Complete' : 'Date passed');

    const dailySub = summary.daysRemaining > 0 && !summary.reached
      ? `${U.fmtSigned(summary.requiredDaily, '', 2)}/day`
      : '';

    return `
      <div class="journey-panel">
        <div class="journey-top">
          <div>
            <div class="card-kicker">Goal progress</div>
            <div class="journey-pct tabular" style="margin-top:4px;">${summary.progressPct}%</div>
          </div>
          <a href="#/goals" class="card-link" style="font-size:var(--text-xs);">Edit goal ${Icons.arrowRight}</a>
        </div>

        <div class="journey-track-wrap">
          <div class="journey-track">
            <div class="journey-fill" style="width:${Math.max(summary.progressPct, summary.hasData ? 2 : 0)}%;"></div>
            ${summary.pacePct > 3 && summary.pacePct < 97 ? `
              <div class="journey-pace-pin" style="left:${summary.pacePct}%;" title="Expected pace for today: ${U.fmtWeight(summary.todayTarget)} ${unit}">
                <span class="journey-pace-label">Today</span>
                <span class="journey-pace-tick"></span>
              </div>
            ` : ''}
          </div>
          <div class="journey-ends">
            <span>
              Start · ${U.escapeHtml(U.formatDateShort(goal.startDate))}
              <strong class="tabular">${U.fmtWeight(goal.startWeight)} ${U.escapeHtml(unit)}</strong>
            </span>
            <span style="text-align:right;">
              Goal · ${U.escapeHtml(U.formatDateShort(goal.targetDate))}
              <strong class="tabular">${U.fmtWeight(goal.targetWeight)} ${U.escapeHtml(unit)}</strong>
            </span>
          </div>
        </div>

        <div class="journey-facts">
          <div>
            <div class="journey-fact-label">Today's target</div>
            <div class="journey-fact-val tabular">${U.fmtWeight(summary.todayTarget)} ${U.escapeHtml(unit)}</div>
          </div>
          <div>
            <div class="journey-fact-label">Pace needed</div>
            <div class="journey-fact-val tabular" title="${U.escapeHtml(dailySub)}">${U.escapeHtml(paceDisplay)}</div>
          </div>
          <div>
            <div class="journey-fact-label">Projected finish</div>
            <div class="journey-fact-val tabular">${U.escapeHtml(summary.projectedLabel)}</div>
          </div>
        </div>
      </div>
    `;
  }

  function render(mount, app) {
    const state = Store.getState();
    const { goal, settings, weights, workouts, templates } = state;
    const activities = state.activities || [];
    const unit = settings.unit;
    const dUnit = U.distUnit(unit);
    const today = U.todayKey();
    const summary = U.computeGoalSummary(weights, goal, unit);

    const greeting = U.getGreeting();
    const userName = (settings.name || '').trim();
    const heading = userName
      ? `${greeting}, <em>${U.escapeHtml(userName)}</em>`
      : greeting;

    const eyebrowParts = [U.formatDateLong(today)];
    if (goal.mode !== 'maintain' && summary.hasData) {
      eyebrowParts.push(`Day ${summary.dayNumber} of ${summary.totalDays}`);
    }

    const inputDefault = summary.todayEntry
      ? summary.todayEntry.weight
      : (summary.latest ? summary.latest.weight : goal.startWeight);

    const stepVal = unit === 'kg' ? 0.1 : 0.2;

    // Determine today's scheduled workout (weekday schedule or auto-rotation)
    const sched = U.getScheduledSplitForDate(state.schedule, workouts, today);
    const schedSig = `${sched.mode}:${sched.dayKey}:${sched.isRest ? 'rest' : sched.split}`;
    if (lastScheduleSig && lastScheduleSig !== schedSig) {
      previewSplit = null;
    }
    lastScheduleSig = schedSig;

    // Check if there is an active in-progress workout draft
    const savedDraft = Store.getDraft();
    const hasActiveDraft = Boolean(
      savedDraft && !savedDraft.editingId && Array.isArray(savedDraft.exercises) && (
        savedDraft.timerStartedAt ||
        (savedDraft.timerElapsedSec || 0) > 0 ||
        (savedDraft.activeSetTimer && savedDraft.activeSetTimer.startedAt) ||
        savedDraft.exercises.some(ex => (ex.sets || []).some(s => s.done || Number(s.setSec) > 0))
      )
    );
    const draftDoneSets = hasActiveDraft
      ? savedDraft.exercises.reduce((sum, ex) => sum + (ex.sets || []).filter(s => s.done).length, 0)
      : 0;
    const draftTotalSets = hasActiveDraft
      ? savedDraft.exercises.reduce((sum, ex) => sum + (ex.sets || []).length, 0)
      : 0;

    const defaultSplit = hasActiveDraft
      ? savedDraft.split
      : (sched.isRest ? null : sched.split);
    const activeSplit = previewSplit || defaultSplit;
    const showingRest = !activeSplit;
    const isResuming = Boolean(hasActiveDraft && activeSplit === savedDraft.split);
    const splitMeta = activeSplit ? U.SPLIT_META[activeSplit] : null;
    const todayWorkouts = workouts.filter(w => w.date === today);
    const activeExercises = isResuming
      ? (savedDraft.exercises || [])
      : (activeSplit ? (templates[activeSplit] || []) : []);
    const activeTargetSets = isResuming
      ? draftTotalSets
      : activeExercises.reduce((s, e) => s + (Number(e.defaultSets) || (e.type === 'cardio' ? 1 : 3)), 0);
    const exPreview = activeExercises.slice(0, 4).map(e => e.name).join(' · ')
      + (activeExercises.length > 4 ? ` · +${activeExercises.length - 4} more` : '');
    const schedKicker = sched.mode === 'weekly'
      ? `Scheduled for ${sched.dayName}`
      : 'Up next in rotation';
    let loggedTodayChipHtml = '';
    if (todayWorkouts.length === 1) {
      const st0 = U.summarizeWorkout(todayWorkouts[0]);
      const doneLbl = st0.skippedSets > 0
        ? `${st0.totalSets}/${st0.plannedSets} sets logged today`
        : 'Logged today';
      loggedTodayChipHtml = `<a href="#/workouts?tab=history" class="badge badge-olive" style="font-size:0.66rem;padding:2px 8px;text-decoration:none;" title="View logged workout in History">${Icons.check} ${U.escapeHtml(doneLbl)} · View</a>`;
    } else if (todayWorkouts.length > 1) {
      loggedTodayChipHtml = `<a href="#/workouts?tab=history" class="badge badge-olive" style="font-size:0.66rem;padding:2px 8px;text-decoration:none;" title="View logged workouts in History">${Icons.check} ${todayWorkouts.length} logged today · View</a>`;
    }

    // This week rhythm strip (Mon - Sun)
    const weekDates = U.getWeekDates(today);
    const weightSet = new Set(weights.map(w => w.date));
    const workoutByDate = {};
    for (const wk of workouts) {
      if (!workoutByDate[wk.date]) workoutByDate[wk.date] = wk.split;
    }
    const activitiesByDate = {};
    for (const a of activities) {
      if (!activitiesByDate[a.date]) activitiesByDate[a.date] = [];
      activitiesByDate[a.date].push(a);
    }
    const todayActSum = U.summarizeActivities(activitiesByDate[today] || []);
    const weekWeighCount = weekDates.filter(d => weightSet.has(d)).length;
    const weekWorkoutCount = workouts.filter(w => weekDates.includes(w.date)).length;
    const weekActSum = U.summarizeActivities(activities.filter(a => weekDates.includes(a.date)));
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    mount.innerHTML = `
      <div class="page-view stack-lg">
        ${state.isDemo && !state.demoBannerDismissed ? `
          <div class="demo-strip">
            <div class="demo-strip-left">
              <span class="demo-strip-dot"></span>
              <span>Exploring 30 days of sample progress so you can see how trends work.</span>
            </div>
            <div class="demo-strip-actions">
              <a href="#/goals?fresh=1" class="demo-strip-link">Set my goal &amp; start fresh</a>
              <button type="button" class="demo-strip-dismiss" data-dismiss-demo aria-label="Dismiss notice">${Icons.x}</button>
            </div>
          </div>
        ` : ''}

        <!-- Quiet Greeting Header -->
        <header class="page-header" style="margin-bottom:-4px;">
          <div>
            <div class="page-eyebrow">${U.escapeHtml(eyebrowParts.join(' · '))}</div>
            <h1 class="page-title">${heading}</h1>
          </div>
          <div class="page-actions">
            <span class="badge badge-${summary.statusTone}" style="padding:6px 13px;font-size:0.8rem;">
              <span class="badge-dot"></span>
              ${U.escapeHtml(summary.statusShort)}
            </span>
          </div>
        </header>

        <!-- #1 Priority: Hero Body Weight & Daily Goal Card -->
        <section class="hero-card" aria-label="Body weight and daily goal progress">
          <div class="hero-grid">
            <div>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span class="card-kicker">${summary.todayEntry ? "Today's weight" : 'Current weight'}</span>
                ${summary.todayEntry
                  ? `<span class="badge badge-olive" style="font-size:0.68rem;padding:2px 8px;">Logged today</span>`
                  : (summary.latest
                      ? `<span class="badge badge-neutral" style="font-size:0.68rem;padding:2px 8px;">Last: ${U.escapeHtml(U.formatRelativeDay(summary.latest.date))}</span>`
                      : `<span class="badge badge-neutral" style="font-size:0.68rem;padding:2px 8px;">No logs yet</span>`)}
              </div>

              <div class="hero-weight-row">
                <span class="hero-weight-value tabular">${summary.hasData ? U.fmtWeight(summary.currentWeight) : '—'}</span>
                <span class="hero-weight-unit">${U.escapeHtml(unit)}</span>
              </div>

              <p class="hero-status-line">${buildStatusSentence(summary, goal, unit)}</p>

              ${summary.hasData ? `
                <div class="hero-trend-note tabular">
                  7-day smoothed trend: <strong style="color:var(--ink-secondary);">${U.fmtWeight(summary.currentTrend)} ${U.escapeHtml(unit)}</strong>
                  ${summary.avg7Delta !== null ? ` · ${U.fmtSigned(summary.avg7Delta, unit)} vs last week` : ''}
                  ${summary.daysRemaining > 0 && goal.mode !== 'maintain' ? ` · ${summary.daysRemaining} days left` : ''}
                </div>
              ` : ''}

              <form class="quick-weigh" id="quick-weigh-form">
                <div class="field-label" style="margin-bottom:8px;">
                  ${summary.todayEntry ? "Update today's weigh-in" : "Log today's weigh-in"}
                </div>
                <div class="quick-weigh-row">
                  <div class="stepper">
                    <button type="button" class="stepper-btn" data-step="-${stepVal}" aria-label="Decrease weight">${Icons.minus}</button>
                    <input
                      type="number"
                      step="0.1"
                      min="20"
                      max="999"
                      class="stepper-input tabular"
                      id="quick-weight-input"
                      value="${U.fmtWeight(inputDefault)}"
                      aria-label="Weight in ${U.escapeHtml(unit)}"
                      required
                    />
                    <button type="button" class="stepper-btn" data-step="${stepVal}" aria-label="Increase weight">${Icons.plus}</button>
                  </div>
                  <button type="submit" class="btn btn-primary">
                    ${Icons.check}
                    ${summary.todayEntry ? 'Update' : 'Log today'}
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm" id="toggle-quick-note" aria-expanded="${showNoteInput}">
                    ${Icons.note}
                    ${summary.todayEntry && summary.todayEntry.note ? 'Edit note' : 'Note'}
                  </button>
                </div>
                ${showNoteInput ? `
                  <div class="quick-note-wrap">
                    <input
                      type="text"
                      class="input"
                      id="quick-weight-note"
                      maxlength="80"
                      placeholder="Optional note (e.g. fasted, salty dinner, post-legs)..."
                      value="${U.escapeHtml(summary.todayEntry ? summary.todayEntry.note : '')}"
                    />
                  </div>
                ` : ''}
              </form>
            </div>

            ${renderJourneyPanel(summary, goal, unit)}
          </div>
        </section>

        <!-- Clean 14-Day Weight Snapshot -->
        <section class="card" aria-label="14 day weight trend">
          <div class="card-header">
            <div>
              <h2 class="card-title">14-day weight trend</h2>
              <div class="chart-legend" style="margin-top:6px;">
                <span class="legend-item"><span class="legend-line" style="background:var(--accent);"></span>7-day trend</span>
                <span class="legend-item"><span class="legend-line is-dashed"></span>Goal pace</span>
                <span class="legend-item"><span class="legend-dot" style="border:2px solid var(--accent);background:var(--bg-surface);"></span>Daily weigh-in</span>
              </div>
            </div>
            <a href="#/weight" class="card-link">Full weight log ${Icons.arrowRight}</a>
          </div>
          <div id="today-weight-chart"></div>
        </section>

        <!-- #2 Priority: Scheduled Workout Prompt + Quiet Walks/Runs Strip -->
        <div class="stack-sm">
        <section class="card card-compact" aria-label="Today's scheduled workout">
          <div class="upnext-card">
            <div class="upnext-left">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px 12px;flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="card-kicker">${U.escapeHtml(schedKicker)}</span>
                  ${isResuming
                    ? `<span class="badge badge-olive tabular" style="font-size:0.66rem;padding:2px 8px;">In progress · ${draftDoneSets}/${draftTotalSets} sets</span>`
                    : (!showingRest && sched.isRest
                        ? `<span class="badge badge-neutral" style="font-size:0.66rem;padding:2px 7px;">Extra session</span>`
                        : (!showingRest && !sched.isRest && activeSplit !== sched.split
                            ? `<span class="badge badge-neutral" style="font-size:0.66rem;padding:2px 7px;">Swapped</span>`
                            : ''))}
                  ${loggedTodayChipHtml}
                </div>
                <div class="cycle-dots" role="group" aria-label="Choose workout split">
                  ${U.SPLIT_ORDER.map(sp => {
                    const m = U.SPLIT_META[sp];
                    const isCur = sp === activeSplit;
                    return `
                      <button type="button"
                        class="cycle-dot-btn ${isCur ? 'is-current' : ''}"
                        data-preview-split="${sp}"
                        style="${isCur ? `background:${m.bg};color:${m.color};border-color:${m.border};` : ''}">
                        <span style="width:6px;height:6px;border-radius:50%;background:${m.color};"></span>
                        ${U.escapeHtml(sp === 'core' ? 'Core/Cardio' : m.name)}
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>

              ${showingRest ? `
                <div style="font-family:var(--font-display);font-size:1.38rem;font-weight:480;color:var(--ink-primary);">
                  Rest day
                  <span style="font-family:var(--font-sans);font-size:var(--text-xs);font-weight:500;color:var(--ink-muted);margin-left:8px;">
                    Recovery scheduled
                  </span>
                </div>
                <div class="upnext-exercises">Take the day to recover, or pick any workout above to log an extra session.</div>
              ` : `
                <div style="font-family:var(--font-display);font-size:1.38rem;font-weight:480;color:var(--ink-primary);">
                  ${U.escapeHtml(splitMeta.name)} Day
                  <span style="font-family:var(--font-sans);font-size:var(--text-xs);font-weight:500;color:var(--ink-muted);margin-left:8px;" class="tabular">
                    ${activeExercises.length} ${activeExercises.length === 1 ? 'exercise' : 'exercises'} · ${activeTargetSets} ${activeTargetSets === 1 ? 'set' : 'sets'}
                  </span>
                </div>
                <div class="upnext-exercises">${U.escapeHtml(exPreview || splitMeta.subtitle)}</div>
                <div style="margin-top:2px;">
                  <a href="#/workouts" style="font-size:0.72rem;color:var(--ink-muted);text-decoration:underline;text-underline-offset:3px;">Edit schedule &amp; routines</a>
                </div>
              `}
            </div>

            ${showingRest ? `
              <a href="#/workouts" class="btn btn-secondary" style="padding:11px 18px;">
                Edit schedule
                ${Icons.arrowRight}
              </a>
            ` : isResuming ? `
              <button type="button" class="btn btn-olive-soft" id="btn-resume-session" style="padding:11px 20px;">
                Resume ${U.escapeHtml(splitMeta.name)}
                ${Icons.arrowRight}
              </button>
            ` : `
              <button type="button" class="btn btn-secondary" data-start-split="${activeSplit}"
                style="border-color:${splitMeta.border};background:${splitMeta.bg};color:${splitMeta.color};padding:11px 20px;">
                Start ${U.escapeHtml(splitMeta.name)}
                ${Icons.arrowRight}
              </button>
            `}
          </div>
        </section>

        <!-- Slim, Quiet Daily Walks & Runs Strip -->
        <section class="movement-strip" aria-label="Daily walks and runs">
          <div class="movement-strip-left">
            <span class="movement-strip-icon">${Icons.walk}</span>
            <div style="min-width:0;">
              <div style="font-size:var(--text-sm);font-weight:600;color:var(--ink-primary);">
                Daily walks &amp; runs
              </div>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);" class="tabular">
                ${todayActSum.count > 0
                  ? `Today: <strong style="color:var(--ink-secondary);">${U.escapeHtml(U.formatActivityCounts(todayActSum.walks, todayActSum.runs))} · ${todayActSum.totalMin} min${todayActSum.totalDist > 0 ? ` · ${todayActSum.totalDist} ${dUnit}` : ''}</strong>`
                  : (weekActSum.count > 0
                      ? `None logged today · ${weekActSum.totalMin} min this week`
                      : 'Tracked separately from your 4-day split')}
              </div>
            </div>
          </div>
          <div class="movement-strip-actions">
            ${(activities.length > 0) ? `<a href="#/workouts?tab=walks" class="btn btn-ghost btn-sm">Logbook</a>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="btn-quick-walk">${Icons.plus} Log walk / run</button>
          </div>
        </section>
        </div>

        <!-- Minimal Week Rhythm Strip -->
        <section class="card card-compact" aria-label="Weekly consistency">
          <div class="card-header" style="margin-bottom:14px;">
            <span class="card-kicker">This week's rhythm</span>
            <span style="font-size:var(--text-xs);color:var(--ink-secondary);" class="tabular">
              <strong>${weekWeighCount}</strong>/${settings.weeklyWeighGoal || 7} weigh-ins &nbsp;·&nbsp;
              <strong>${weekWorkoutCount}</strong>/${settings.weeklyWorkoutGoal || 4} workouts${weekActSum.count > 0 ? ` &nbsp;·&nbsp; <strong>${weekActSum.totalMin}m</strong> walks/runs` : ''}
            </span>
          </div>
          <div class="rhythm-strip">
            ${weekDates.map((dk, i) => {
              const isToday = dk === today;
              const weighed = weightSet.has(dk);
              const split = workoutByDate[dk];
              const dayActs = activitiesByDate[dk] || [];
              const dayActSum = dayActs.length ? U.summarizeActivities(dayActs) : null;
              const dayNum = U.parseDateKey(dk).getDate();
              const spMeta = split ? U.SPLIT_META[split] : null;
              const tipAct = dayActSum ? ` · ${U.formatActivityCounts(dayActSum.walks, dayActSum.runs)} (${dayActSum.totalMin}m)` : '';
              return `
                <div class="rhythm-day ${isToday ? 'is-today' : ''}" title="${U.escapeHtml(U.formatDateMedium(dk))}${weighed ? ' · Weighed in' : ''}${spMeta ? ` · ${spMeta.name}` : ''}${U.escapeHtml(tipAct)}">
                  <span class="rhythm-day-name">${dayNames[i]}</span>
                  <span class="rhythm-day-num tabular">${dayNum}</span>
                  <div class="rhythm-indicators">
                    <span class="rhythm-weigh-dot ${weighed ? 'is-done' : ''}" aria-label="${weighed ? 'Weighed in' : 'Not weighed in'}"></span>
                    ${spMeta ? `<span class="rhythm-split-chip" style="background:${spMeta.bg};color:${spMeta.color};">${spMeta.short}</span>` : ''}
                    ${dayActSum ? `<span class="rhythm-walk-dot" aria-label="Walk or run logged"></span>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
          <div style="margin-top:12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:0.72rem;color:var(--ink-muted);">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <span class="legend-item"><span class="rhythm-weigh-dot is-done"></span>Weigh-in</span>
              <span class="legend-item"><span class="rhythm-walk-dot"></span>Walk/Run</span>
              <span class="legend-item"><strong style="color:var(--split-push);">P</strong> Push</span>
              <span class="legend-item"><strong style="color:var(--split-pull);">Pl</strong> Pull</span>
              <span class="legend-item"><strong style="color:var(--split-legs);">L</strong> Legs</span>
              <span class="legend-item"><strong style="color:var(--split-core);">C</strong> Core/Cardio</span>
            </div>
            <a href="#/progress" class="card-link" style="font-size:0.74rem;">View insights ${Icons.arrowRight}</a>
          </div>
        </section>
      </div>
    `;

    // Render 14-day compact SVG chart
    Charts.renderWeightChart(mount.querySelector('#today-weight-chart'), {
      series: summary.series,
      goal,
      unit,
      rangeDays: 14,
      compact: true,
      showTrend: true,
      showPace: true,
      showRaw: true
    });

    // Events
    const dismissBtn = mount.querySelector('[data-dismiss-demo]');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => Store.dismissDemoBanner());
    }

    const inputEl = mount.querySelector('#quick-weight-input');
    mount.querySelectorAll('[data-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.getAttribute('data-step'));
        const cur = Number(inputEl.value) || inputDefault;
        inputEl.value = U.fmtWeight(Math.max(20, cur + delta));
      });
    });

    const noteToggle = mount.querySelector('#toggle-quick-note');
    if (noteToggle) {
      noteToggle.addEventListener('click', () => {
        showNoteInput = !showNoteInput;
        render(mount, app);
        if (showNoteInput) {
          const n = mount.querySelector('#quick-weight-note');
          if (n) n.focus();
        }
      });
    }

    const form = mount.querySelector('#quick-weigh-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = parseFloat(inputEl.value);
      if (!Number.isFinite(val) || val < 20 || val > 999) {
        UI.toast('Please enter a valid weight.', 'x');
        return;
      }
      const noteEl = mount.querySelector('#quick-weight-note');
      const existingNote = summary.todayEntry ? summary.todayEntry.note : '';
      Store.upsertWeight({
        date: today,
        weight: val,
        timeOfDay: new Date().getHours() < 12 ? 'morning' : (new Date().getHours() < 17 ? 'afternoon' : 'evening'),
        note: noteEl ? noteEl.value : existingNote
      });
      showNoteInput = false;
      UI.toast(`Saved ${U.fmtWeight(val)} ${unit} for today`);
    });

    mount.querySelectorAll('[data-preview-split]').forEach(btn => {
      btn.addEventListener('click', () => {
        const picked = btn.getAttribute('data-preview-split');
        if (sched.isRest && !hasActiveDraft && previewSplit === picked) {
          previewSplit = null;
        } else {
          previewSplit = picked;
        }
        render(mount, app);
      });
    });

    const resumeBtn = mount.querySelector('#btn-resume-session');
    if (resumeBtn) {
      resumeBtn.addEventListener('click', () => {
        previewSplit = null;
        window.location.hash = '#/session';
      });
    }

    const startBtn = mount.querySelector('[data-start-split]');
    if (startBtn) {
      startBtn.addEventListener('click', () => {
        const sp = startBtn.getAttribute('data-start-split');
        const spName = U.SPLIT_META[sp].name;
        if (hasActiveDraft && savedDraft.split !== sp) {
          const curName = U.SPLIT_META[savedDraft.split] ? U.SPLIT_META[savedDraft.split].name : 'active';
          UI.confirmDialog({
            title: `Start ${spName} instead?`,
            message: `You have an in-progress ${curName} workout (${draftDoneSets}/${draftTotalSets} sets checked). Starting ${spName} will replace that unsaved session.`,
            confirmLabel: `Start ${spName}`,
            danger: true,
            onConfirm() {
              app.stopTimer();
              previewSplit = null;
              window.location.hash = `#/session?split=${sp}&fresh=1`;
            }
          });
          return;
        }
        if (savedDraft && savedDraft.editingId) {
          UI.confirmDialog({
            title: `Start new ${spName} workout?`,
            message: 'You were editing a past workout from History. Starting a new session will discard those unsaved edits.',
            confirmLabel: `Start ${spName}`,
            onConfirm() {
              previewSplit = null;
              window.location.hash = `#/session?split=${sp}&fresh=1`;
            }
          });
          return;
        }
        previewSplit = null;
        window.location.hash = `#/session?split=${sp}`;
      });
    }

    const quickWalkBtn = mount.querySelector('#btn-quick-walk');
    if (quickWalkBtn) {
      quickWalkBtn.addEventListener('click', () => {
        if (window.Cadence.Views.Workouts && window.Cadence.Views.Workouts.openQuickActivityModal) {
          window.Cadence.Views.Workouts.openQuickActivityModal(null, today);
        }
      });
    }
  }

  return { render };
})();
