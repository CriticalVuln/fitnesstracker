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
  let userExpanded = false;
  let userMinimized = false;
  let weightRangeDays = 14; // 14 | 30 | 90 | 'all'
  let showWeightTrend = true;
  let showWeightPace = true;
  let showWeightRaw = true;
  let cleanTodayWidgetsDrag = null;

  function openWeighInEditorModal(existingEntry = null, onDone = null) {
    const state = Store.getState();
    const unit = state.settings.unit;
    const latest = state.weights.length ? state.weights[state.weights.length - 1] : null;
    const defWeight = existingEntry ? existingEntry.weight : (latest ? latest.weight : state.goal.startWeight);
    const defDate = existingEntry ? existingEntry.date : U.todayKey();
    const defTime = existingEntry ? (existingEntry.timeOfDay || 'morning') : 'morning';
    const defNote = existingEntry ? (existingEntry.note || '') : '';

    UI.openModal({
      title: existingEntry ? 'Edit weigh-in' : 'Add weigh-in',
      maxWidth: 440,
      bodyHtml: `
        <form id="modal-weight-form" class="stack-sm">
          <div class="grid-2">
            <div class="field">
              <label class="field-label" for="mw-date">Date</label>
              <input type="date" id="mw-date" class="input" value="${U.escapeHtml(defDate)}" required />
            </div>
            <div class="field">
              <label class="field-label" for="mw-weight">Weight</label>
              <div class="input-with-unit">
                <input type="number" step="0.1" min="20" max="999" id="mw-weight" class="input tabular" value="${U.fmtWeight(defWeight)}" required />
                <span class="input-unit-tag">${U.escapeHtml(unit)}</span>
              </div>
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="mw-time">Time of day</label>
            <select id="mw-time" class="select">
              <option value="morning" ${defTime === 'morning' ? 'selected' : ''}>Morning (fasted)</option>
              <option value="afternoon" ${defTime === 'afternoon' ? 'selected' : ''}>Afternoon</option>
              <option value="evening" ${defTime === 'evening' ? 'selected' : ''}>Evening</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="mw-note">Note (optional)</label>
            <input type="text" id="mw-note" class="input" maxlength="100" placeholder="e.g. Good sleep, salty dinner, post-leg day..." value="${U.escapeHtml(defNote)}" />
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
        <button type="submit" form="modal-weight-form" class="btn btn-primary">${existingEntry ? 'Save changes' : 'Save weigh-in'}</button>
      `,
      onMount(card, close) {
        const wInput = card.querySelector('#mw-weight');
        wInput.focus();
        wInput.select();
        card.querySelector('#modal-weight-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const date = card.querySelector('#mw-date').value;
          const weight = parseFloat(wInput.value);
          const timeOfDay = card.querySelector('#mw-time').value;
          const note = card.querySelector('#mw-note').value;
          if (!date || !Number.isFinite(weight) || weight < 20 || weight > 999) return;
          Store.upsertWeight({
            id: existingEntry ? existingEntry.id : null,
            date,
            weight,
            timeOfDay,
            note
          });
          close();
          UI.toast(existingEntry ? 'Weigh-in updated' : `Logged ${U.fmtWeight(weight)} ${unit}`);
          if (onDone) onDone();
        });
      }
    });
  }

  function openWeightHistoryModal() {
    const state = Store.getState();
    const { goal, settings, weights } = state;
    const unit = settings.unit;
    const today = U.todayKey();
    const summary = U.computeGoalSummary(weights, goal, unit);
    const rows = [...summary.series].reverse();

    UI.openModal({
      title: `Past weigh-ins (${rows.length})`,
      maxWidth: 560,
      bodyHtml: rows.length === 0
        ? `<div class="empty-state" style="padding:28px 12px;"><div style="font-size:var(--text-sm);">No weigh-ins logged yet.</div></div>`
        : `
          <div class="stack-xs">
            ${rows.map(e => `
              <div class="weight-log-row">
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <strong style="font-size:var(--text-sm);color:var(--ink-primary);">${U.escapeHtml(U.formatDateMedium(e.date))}</strong>
                    <span class="tabular" style="font-weight:700;font-size:var(--text-sm);color:var(--accent-active);">${U.fmtWeight(e.weight)} ${U.escapeHtml(unit)}</span>
                    ${e.dayDelta !== null ? `<span class="tabular" style="font-size:0.72rem;color:var(--ink-muted);">(${U.fmtSigned(e.dayDelta)})</span>` : ''}
                  </div>
                  <div style="font-size:0.72rem;color:var(--ink-muted);margin-top:2px;">
                    Trend ${U.fmtWeight(e.trend)} ${U.escapeHtml(unit)}${e.timeOfDay ? ` · ${U.escapeHtml(e.timeOfDay)}` : ''}${e.note ? ` · ${U.escapeHtml(e.note)}` : ''}
                  </div>
                </div>
                <div style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">
                  <button type="button" class="btn-icon" data-wh-edit="${e.id}" aria-label="Edit entry">${Icons.edit}</button>
                  <button type="button" class="btn-icon is-danger" data-wh-del="${e.id}" aria-label="Delete entry">${Icons.trash}</button>
                </div>
              </div>
            `).join('')}
          </div>
        `,
      footerHtml: `
        <button type="button" class="btn btn-ghost btn-sm" data-wh-csv style="margin-right:auto;">${Icons.download} Export CSV</button>
        <button type="button" class="btn btn-secondary btn-sm" data-wh-add>${Icons.plus} Add date</button>
        <button type="button" class="btn btn-primary btn-sm" data-modal-close>Done</button>
      `,
      onMount(card, close) {
        card.querySelector('[data-wh-csv]').addEventListener('click', () => {
          UI.triggerDownload(`cadence-weights-${today}.csv`, Store.exportWeightsCsv(), 'text/csv;charset=utf-8;');
          UI.toast('Exported weight log CSV', 'download');
        });
        card.querySelector('[data-wh-add]').addEventListener('click', () => {
          close();
          openWeighInEditorModal(null, () => openWeightHistoryModal());
        });
        card.querySelectorAll('[data-wh-edit]').forEach(btn => {
          btn.addEventListener('click', () => {
            const entry = Store.getState().weights.find(w => w.id === btn.getAttribute('data-wh-edit'));
            if (!entry) return;
            close();
            openWeighInEditorModal(entry, () => openWeightHistoryModal());
          });
        });
        card.querySelectorAll('[data-wh-del]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-wh-del');
            const entry = Store.getState().weights.find(w => w.id === id);
            if (!entry) return;
            close();
            UI.confirmDialog({
              title: 'Delete weigh-in?',
              message: `Remove ${U.fmtWeight(entry.weight)} ${unit} from ${U.formatDateMedium(entry.date)}?`,
              confirmLabel: 'Delete',
              danger: true,
              onConfirm() {
                Store.deleteWeight(id);
                UI.toast('Weigh-in deleted', 'trash');
              }
            });
          });
        });
      }
    });
  }

  function computeDraftElapsed(d) {
    if (!d) return 0;
    const base = Math.max(0, Number(d.timerElapsedSec) || 0);
    if (d.timerStartedAt) {
      return base + Math.max(0, Math.floor((Date.now() - Number(d.timerStartedAt)) / 1000));
    }
    return base;
  }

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

  function render(mount, app, params = {}) {
    const state = Store.getState();
    const { goal, settings, weights, workouts, templates } = state;
    const activities = state.activities || [];
    const unit = settings.unit;
    const dUnit = U.distUnit(unit);
    const today = U.todayKey();
    const summary = U.computeGoalSummary(weights, goal, unit);
    const WkView = window.Cadence.Views.Workouts;

    let shouldScrollToWorkout = false;
    if (params && params.workout === '1') {
      userExpanded = true;
      userMinimized = false;
      shouldScrollToWorkout = true;
      if (params.split && U.SPLIT_ORDER.includes(params.split) && WkView && WkView.prepareSession) {
        WkView.prepareSession(params.split, { startTimer: false, fresh: params.fresh === '1' });
        previewSplit = null;
      }
      history.replaceState(null, '', '#/today');
    }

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

    // Check if there is an active in-progress workout draft or past-session edit
    const savedDraft = Store.getDraft();
    const isEditingPast = Boolean(savedDraft && savedDraft.editingId && Array.isArray(savedDraft.exercises));
    const hasActiveDraft = Boolean(
      savedDraft && !savedDraft.editingId && Array.isArray(savedDraft.exercises) && (
        savedDraft.timerStartedAt ||
        (savedDraft.timerElapsedSec || 0) > 0 ||
        (savedDraft.activeSetTimer && savedDraft.activeSetTimer.startedAt) ||
        savedDraft.exercises.some(ex => (ex.sets || []).some(s => s.done || Number(s.setSec) > 0))
      )
    );
    const isTimerRunning = Boolean(savedDraft && savedDraft.timerStartedAt);
    const draftElapsedSec = savedDraft ? computeDraftElapsed(savedDraft) : 0;
    const draftDoneSets = (hasActiveDraft || isEditingPast)
      ? savedDraft.exercises.reduce((sum, ex) => sum + (ex.sets || []).filter(s => s.done).length, 0)
      : 0;
    const draftTotalSets = (hasActiveDraft || isEditingPast)
      ? savedDraft.exercises.reduce((sum, ex) => sum + (ex.sets || []).length, 0)
      : 0;

    const isCardExpanded = isEditingPast || (hasActiveDraft && !userMinimized) || userExpanded;

    const defaultSplit = (isEditingPast || hasActiveDraft)
      ? savedDraft.split
      : (sched.isRest ? (isCardExpanded ? U.getNextSplit(workouts) : null) : sched.split);
    const activeSplit = isCardExpanded
      ? (isEditingPast ? savedDraft.split : (previewSplit || (savedDraft && !savedDraft.editingId && hasActiveDraft ? savedDraft.split : defaultSplit)))
      : (previewSplit || defaultSplit);
    const showingRest = !isCardExpanded && !activeSplit;
    const isResuming = Boolean(hasActiveDraft && activeSplit === savedDraft.split);
    const splitMeta = activeSplit ? U.SPLIT_META[activeSplit] : null;
    const activeDayNum = activeSplit ? U.SPLIT_ORDER.indexOf(activeSplit) + 1 : 0;
    const todayWorkouts = workouts.filter(w => w.date === today);
    const activeExercises = (isResuming || isEditingPast)
      ? (savedDraft.exercises || [])
      : (activeSplit ? (templates[activeSplit] || []) : []);
    const activeTargetSets = (isResuming || isEditingPast)
      ? draftTotalSets
      : activeExercises.reduce((s, e) => s + (Number(e.defaultSets) || (e.type === 'cardio' ? 1 : 3)), 0);
    const exPreview = activeExercises.slice(0, 4).map(e => e.name).join(' · ')
      + (activeExercises.length > 4 ? ` · +${activeExercises.length - 4} more` : '');
    const schedKicker = isEditingPast
      ? 'Editing saved workout'
      : (sched.mode === 'weekly' ? `Scheduled for ${sched.dayName}` : 'Up next in rotation');
    let loggedTodayChipHtml = '';
    if (todayWorkouts.length === 1) {
      const st0 = U.summarizeWorkout(todayWorkouts[0]);
      const durBit = todayWorkouts[0].durationMin ? ` · ${todayWorkouts[0].durationMin}m` : '';
      if (st0.isFull) {
        loggedTodayChipHtml = `<a href="#/progress?tab=history" class="badge badge-olive tabular" style="font-size:0.66rem;padding:2px 8px;text-decoration:none;" title="View logged workout in Progress → History">${Icons.check} Full workout (${st0.totalSets}/${st0.plannedSets}${durBit}) · View</a>`;
      } else if (st0.isMissed) {
        loggedTodayChipHtml = `<a href="#/progress?tab=history" class="badge badge-fig tabular" style="font-size:0.66rem;padding:2px 8px;text-decoration:none;" title="View logged session in Progress → History">0/${st0.plannedSets} sets skipped · View</a>`;
      } else {
        loggedTodayChipHtml = `<a href="#/progress?tab=history" class="badge badge-honey tabular" style="font-size:0.66rem;padding:2px 8px;text-decoration:none;" title="Partial workout logged — view in Progress → History">${st0.totalSets}/${st0.plannedSets} sets (${st0.completionPct}%${durBit}) · View</a>`;
      }
    } else if (todayWorkouts.length > 1) {
      const allFullToday = todayWorkouts.every(w => U.summarizeWorkout(w).isFull);
      loggedTodayChipHtml = `<a href="#/progress?tab=history" class="badge ${allFullToday ? 'badge-olive' : 'badge-honey'} tabular" style="font-size:0.66rem;padding:2px 8px;text-decoration:none;" title="View logged workouts in Progress → History">${allFullToday ? `${Icons.check} ` : ''}${todayWorkouts.length} logged today · View</a>`;
    }

    // This week rhythm strip (Mon - Sun)
    const weekDates = U.getWeekDates(today);
    const weightSet = new Set(weights.map(w => w.date));
    const workoutByDate = {};
    for (const wk of workouts) {
      const st = U.summarizeWorkout(wk);
      const prev = workoutByDate[wk.date];
      if (!prev || st.completionPct >= prev.completionPct) {
        workoutByDate[wk.date] = {
          split: wk.split,
          isFull: st.isFull,
          isMissed: st.isMissed,
          completionPct: st.completionPct,
          totalSets: st.totalSets,
          plannedSets: st.plannedSets
        };
      }
    }
    const activitiesByDate = {};
    for (const a of activities) {
      if (!activitiesByDate[a.date]) activitiesByDate[a.date] = [];
      activitiesByDate[a.date].push(a);
    }
    const todayActSum = U.summarizeActivities(activitiesByDate[today] || []);
    const weekWeighCount = weekDates.filter(d => weightSet.has(d)).length;
    const weekWorkouts = workouts.filter(w => weekDates.includes(w.date));
    const weekComp = U.computeCompletionStats(weekWorkouts);
    const weekWorkoutCount = weekWorkouts.filter(w => !U.summarizeWorkout(w).isMissed).length;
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

        <!-- Reorderable Today Dashboard Widgets (hold & drag to customize order) -->
        <div class="stack-md" id="today-widgets-stack">

        <!-- #1 Priority: Hero Body Weight & Daily Goal Card -->
        <section class="hero-card" data-widget-id="hero" aria-label="Body weight and daily goal progress">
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

        <!-- Interactive Body Weight Trend Chart (14D / 30D / 90D / All) -->
        ${(() => {
          const rangeSeries = weightRangeDays === 'all'
            ? summary.series
            : summary.series.filter(e => e.date >= U.addDays(today, -(weightRangeDays - 1)));
          const pool = rangeSeries.length ? rangeSeries : summary.series;
          const lowEntry = pool.length ? pool.reduce((a, b) => (b.weight < a.weight ? b : a)) : null;
          const highEntry = pool.length ? pool.reduce((a, b) => (b.weight > a.weight ? b : a)) : null;
          const bmi = settings.showBmi && settings.height && summary.hasData
            ? U.computeBMI(summary.currentWeight, Number(settings.height), unit)
            : null;
          return `
            <section class="card" data-widget-id="weight-chart" aria-label="Body weight trend">
              <div class="card-header">
                <div>
                  <h2 class="card-title">Weight trend</h2>
                  <div class="chart-legend" role="group" aria-label="Toggle chart layers" style="margin-top:6px;">
                    <button type="button" class="legend-toggle ${showWeightTrend ? '' : 'is-off'}" data-wlayer="trend">
                      <span class="legend-line" style="background:var(--accent);"></span>7-day trend
                    </button>
                    <button type="button" class="legend-toggle ${showWeightPace ? '' : 'is-off'}" data-wlayer="pace">
                      <span class="legend-line is-dashed"></span>Goal pace
                    </button>
                    <button type="button" class="legend-toggle ${showWeightRaw ? '' : 'is-off'}" data-wlayer="raw">
                      <span class="legend-dot" style="border:2px solid var(--accent);background:var(--bg-surface);"></span>Daily weigh-in
                    </button>
                  </div>
                </div>
                <div class="segmented" role="group" aria-label="Weight chart date range">
                  ${[
                    { k: 14, lbl: '14D' },
                    { k: 30, lbl: '30D' },
                    { k: 90, lbl: '90D' },
                    { k: 'all', lbl: 'All' }
                  ].map(opt => `
                    <button type="button" class="${weightRangeDays === opt.k ? 'is-active' : ''}" data-wrange="${opt.k}">${opt.lbl}</button>
                  `).join('')}
                </div>
              </div>
              <div id="today-weight-chart"></div>
              <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border-hairline);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 14px;font-size:var(--text-xs);color:var(--ink-secondary);">
                <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;" class="tabular">
                  ${lowEntry ? `<span>Low: <strong style="color:var(--ink-primary);">${U.fmtWeight(lowEntry.weight)} ${U.escapeHtml(unit)}</strong> (${U.escapeHtml(U.formatDateShort(lowEntry.date))})</span>` : '<span>Hover or tap chart to inspect any day</span>'}
                  ${highEntry ? `<span>High: <strong style="color:var(--ink-primary);">${U.fmtWeight(highEntry.weight)} ${U.escapeHtml(unit)}</strong> (${U.escapeHtml(U.formatDateShort(highEntry.date))})</span>` : ''}
                  ${bmi !== null ? `<span>BMI: <strong style="color:var(--ink-primary);">${bmi.toFixed(1)}</strong></span>` : ''}
                </div>
                <button type="button" class="card-link" id="btn-open-weight-log" style="font-size:var(--text-xs);">Past weigh-ins (${summary.series.length}) ${Icons.arrowRight}</button>
              </div>
            </section>
          `;
        })()}

        <!-- #2 Priority: Inline Workout Tracker Card -->
        <section id="today-workout-card" data-widget-id="workout" class="card card-compact today-workout-card ${isCardExpanded ? 'is-expanded' : ''}" aria-label="Today's workout" ${isCardExpanded && splitMeta ? `style="--today-split-color:${splitMeta.color};"` : ''}>
          ${isCardExpanded ? `
            <div class="today-wk-head">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px 12px;flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="card-kicker">${U.escapeHtml(schedKicker)}</span>
                  <span id="today-wk-status-badge" class="badge ${isTimerRunning || hasActiveDraft ? 'badge-olive' : 'badge-neutral'} tabular" style="${isEditingPast || (!hasActiveDraft && (sched.isRest ? false : activeSplit === sched.split)) ? (isEditingPast || hasActiveDraft ? '' : 'display:none;') : ''}font-size:0.66rem;padding:2px 8px;">
                    ${isEditingPast
                      ? `Saved log · ${draftDoneSets}/${draftTotalSets} sets`
                      : (hasActiveDraft
                          ? `${isTimerRunning ? 'Live' : 'In progress'} · ${draftDoneSets}/${draftTotalSets} sets`
                          : (sched.isRest ? 'Extra session' : (activeSplit !== sched.split ? 'Swapped' : '')))}
                  </span>
                  ${!isEditingPast ? loggedTodayChipHtml : ''}
                </div>
                <div class="cycle-dots" role="group" aria-label="Switch workout split">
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

              <div class="today-wk-title-row">
                <div style="min-width:0;">
                  <h2 style="font-family:var(--font-display);font-size:1.45rem;font-weight:480;color:var(--ink-primary);line-height:1.2;">
                    ${U.escapeHtml(splitMeta.name)} Day
                    <span id="today-wk-count-meta" style="font-family:var(--font-sans);font-size:var(--text-xs);font-weight:500;color:var(--ink-muted);margin-left:8px;" class="tabular">
                      Day ${activeDayNum} · ${activeExercises.length} ${activeExercises.length === 1 ? 'exercise' : 'exercises'} · ${activeTargetSets} ${activeTargetSets === 1 ? 'set' : 'sets'}
                    </span>
                  </h2>
                </div>
                <div class="today-wk-head-actions">
                  ${!isEditingPast ? `
                    <button type="button" class="btn btn-ghost btn-sm" id="btn-discard-inline" style="color:var(--fig);${hasActiveDraft ? '' : 'display:none;'}">
                      ${Icons.trash} Discard
                    </button>
                    <button type="button" class="btn btn-ghost btn-sm" id="btn-minimize-inline" title="Collapse workout card (keeps your timer and checked sets)">
                      Minimize
                    </button>
                  ` : `
                    <a href="#/progress?tab=history" class="btn btn-ghost btn-sm" id="btn-back-history-inline">${Icons.arrowLeft} History</a>
                  `}
                </div>
              </div>
            </div>

            <div id="today-workout-body" data-drag-nested></div>
          ` : `
            <div class="upnext-card">
              <div class="upnext-left">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px 12px;flex-wrap:wrap;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="card-kicker">${U.escapeHtml(schedKicker)}</span>
                    ${isResuming
                      ? `<span class="badge badge-olive tabular" style="font-size:0.66rem;padding:2px 8px;">${isTimerRunning ? 'Live' : 'In progress'} · ${draftDoneSets}/${draftTotalSets} sets<span id="today-collapsed-elapsed">${draftElapsedSec > 0 || isTimerRunning ? ` · ${U.formatElapsed(draftElapsedSec)}` : ''}</span></span>`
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
                  <div class="upnext-exercises">Take the day to recover, or pick any workout above to start an extra session right here.</div>
                ` : `
                  <div style="font-family:var(--font-display);font-size:1.38rem;font-weight:480;color:var(--ink-primary);">
                    ${U.escapeHtml(splitMeta.name)} Day
                    <span style="font-family:var(--font-sans);font-size:var(--text-xs);font-weight:500;color:var(--ink-muted);margin-left:8px;" class="tabular">
                      ${activeExercises.length} ${activeExercises.length === 1 ? 'exercise' : 'exercises'} · ${activeTargetSets} ${activeTargetSets === 1 ? 'set' : 'sets'}
                    </span>
                  </div>
                  <div class="upnext-exercises">${U.escapeHtml(exPreview || splitMeta.subtitle)}</div>
                  <div style="margin-top:2px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:0.72rem;color:var(--ink-muted);">
                    <a href="#/workouts?split=${activeSplit}" style="text-decoration:underline;text-underline-offset:3px;">Edit routine</a>
                    <span aria-hidden="true">·</span>
                    <a href="#/workouts" style="text-decoration:underline;text-underline-offset:3px;">Schedule</a>
                  </div>
                `}
              </div>

              <div class="today-wk-actions">
                ${showingRest ? `
                  <a href="#/workouts" class="btn btn-secondary" style="padding:11px 18px;">
                    Edit schedule
                    ${Icons.arrowRight}
                  </a>
                ` : isResuming ? `
                  <button type="button" class="btn btn-olive-soft" id="btn-resume-inline" style="padding:11px 20px;">
                    ${Icons.play} Resume ${U.escapeHtml(splitMeta.name)}
                  </button>
                ` : `
                  <button type="button" class="btn btn-secondary" data-start-inline="${activeSplit}"
                    style="border-color:${splitMeta.border};background:${splitMeta.bg};color:${splitMeta.color};padding:11px 20px;">
                    ${Icons.play} Start ${U.escapeHtml(splitMeta.name)}
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm" data-open-inline="${activeSplit}" title="Open routine exercises without starting the stopwatch">
                    Log sets
                  </button>
                `}
              </div>
            </div>
          `}
        </section>

        <!-- Slim, Quiet Daily Walks & Runs Strip -->
        <section class="movement-strip" data-widget-id="movement" aria-label="Daily walks and runs">
          <div class="movement-strip-left">
            <span class="movement-strip-icon">${Icons.walk}</span>
            <div style="min-width:0;">
              <div style="font-size:var(--text-sm);font-weight:600;color:var(--ink-primary);">
                Daily walks &amp; runs
              </div>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);" class="tabular">
                ${todayActSum.count > 0
                  ? `Today: <strong style="color:var(--ink-secondary);">${U.escapeHtml(U.formatActivityCounts(todayActSum.walks, todayActSum.runs))}${todayActSum.totalMin > 0 ? ` · ${todayActSum.totalMin} min` : ''}${todayActSum.totalDist > 0 ? ` · ${todayActSum.totalDist} ${dUnit}` : ''}</strong>`
                  : (weekActSum.count > 0
                      ? `None logged today · ${weekActSum.totalMin > 0 ? `${weekActSum.totalMin} min` : (weekActSum.totalDist > 0 ? `${weekActSum.totalDist} ${dUnit}` : U.escapeHtml(U.formatActivityCounts(weekActSum.walks, weekActSum.runs)))} this week`
                      : 'Tracked separately from your 4-day split')}
              </div>
            </div>
          </div>
          <div class="movement-strip-actions">
            ${(activities.length > 0) ? `<a href="#/progress?tab=walks" class="btn btn-ghost btn-sm">Logbook</a>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="btn-quick-walk">${Icons.plus} Log walk / run</button>
          </div>
        </section>

        <!-- Minimal Week Rhythm Strip -->
        <section class="card card-compact" data-widget-id="rhythm" aria-label="Weekly consistency">
          <div class="card-header" style="margin-bottom:14px;">
            <span class="card-kicker">This week's rhythm</span>
            <span style="font-size:var(--text-xs);color:var(--ink-secondary);" class="tabular">
              <strong>${weekWeighCount}</strong>/${settings.weeklyWeighGoal || 7} weigh-ins &nbsp;·&nbsp;
              <strong>${weekWorkoutCount}</strong>/${settings.weeklyWorkoutGoal || 4} workouts${weekComp.avgPct !== null && weekComp.skippedSets > 0 ? ` (${weekComp.avgPct}% sets)` : ''}${weekActSum.count > 0 ? ` &nbsp;·&nbsp; <strong>${weekActSum.totalMin > 0 ? `${weekActSum.totalMin}m` : (weekActSum.totalDist > 0 ? `${weekActSum.totalDist} ${dUnit}` : `${weekActSum.count}`)}</strong> walks/runs` : ''}
            </span>
          </div>
          <div class="rhythm-strip">
            ${weekDates.map((dk, i) => {
              const isToday = dk === today;
              const weighed = weightSet.has(dk);
              const wkInfo = workoutByDate[dk];
              const dayActs = activitiesByDate[dk] || [];
              const dayActSum = dayActs.length ? U.summarizeActivities(dayActs) : null;
              const dayNum = U.parseDateKey(dk).getDate();
              const spMeta = wkInfo ? U.SPLIT_META[wkInfo.split] : null;
              const wkTip = spMeta
                ? ` · ${spMeta.name}${wkInfo.isFull ? ' (100%)' : ` (${wkInfo.totalSets}/${wkInfo.plannedSets} sets · ${wkInfo.completionPct}%)`}`
                : '';
              const tipActDetail = dayActSum
                ? [dayActSum.totalMin > 0 ? `${dayActSum.totalMin}m` : '', dayActSum.totalDist > 0 ? `${dayActSum.totalDist} ${dUnit}` : ''].filter(Boolean).join(' · ')
                : '';
              const tipAct = dayActSum ? ` · ${U.formatActivityCounts(dayActSum.walks, dayActSum.runs)}${tipActDetail ? ` (${tipActDetail})` : ''}` : '';
              return `
                <div class="rhythm-day ${isToday ? 'is-today' : ''}" title="${U.escapeHtml(U.formatDateMedium(dk))}${weighed ? ' · Weighed in' : ''}${U.escapeHtml(wkTip)}${U.escapeHtml(tipAct)}">
                  <span class="rhythm-day-name">${dayNames[i]}</span>
                  <span class="rhythm-day-num tabular">${dayNum}</span>
                  <div class="rhythm-indicators">
                    <span class="rhythm-weigh-dot ${weighed ? 'is-done' : ''}" aria-label="${weighed ? 'Weighed in' : 'Not weighed in'}"></span>
                    ${spMeta ? `<span class="rhythm-split-chip ${wkInfo.isFull ? '' : 'is-partial'}" style="background:${wkInfo.isFull ? spMeta.bg : 'transparent'};color:${spMeta.color};${wkInfo.isFull ? '' : `border:1px dashed ${spMeta.color};opacity:0.85;`}">${spMeta.short}</span>` : ''}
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
      </div>
    `;

    // Apply & bind hold-to-drag widget order on Today
    const todayStack = mount.querySelector('#today-widgets-stack');
    UI.applyWidgetOrder(todayStack, 'today', ['hero', 'weight-chart', 'workout', 'movement', 'rhythm']);
    if (cleanTodayWidgetsDrag) { cleanTodayWidgetsDrag(); cleanTodayWidgetsDrag = null; }
    cleanTodayWidgetsDrag = UI.enableHoldReorder(todayStack, {
      itemSelector: '[data-widget-id]',
      onReorder(_from, _to, orderedIds) {
        UI.saveWidgetOrder('today', orderedIds);
        UI.toast('Saved Today layout');
      }
    });

    // Render interactive weight SVG chart for chosen interval
    Charts.renderWeightChart(mount.querySelector('#today-weight-chart'), {
      series: summary.series,
      goal,
      unit,
      rangeDays: weightRangeDays,
      compact: true,
      showTrend: showWeightTrend,
      showPace: showWeightPace,
      showRaw: showWeightRaw
    });

    mount.querySelectorAll('[data-wrange]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-wrange');
        weightRangeDays = val === 'all' ? 'all' : Number(val);
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-wlayer]').forEach(btn => {
      btn.addEventListener('click', () => {
        const layer = btn.getAttribute('data-wlayer');
        if (layer === 'trend') showWeightTrend = !showWeightTrend;
        if (layer === 'pace') showWeightPace = !showWeightPace;
        if (layer === 'raw') showWeightRaw = !showWeightRaw;
        if (!showWeightTrend && !showWeightRaw) showWeightRaw = true;
        render(mount, app);
      });
    });

    const openWLogBtn = mount.querySelector('#btn-open-weight-log');
    if (openWLogBtn) {
      openWLogBtn.addEventListener('click', () => openWeightHistoryModal());
    }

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

    // Mount inline workout tracker body when expanded
    if (isCardExpanded && WkView && WkView.renderInlineLogger) {
      const bodyEl = mount.querySelector('#today-workout-body');
      if (bodyEl) {
        WkView.renderInlineLogger(bodyEl, app, {
          split: activeSplit,
          onDraftChange(curDraft, st) {
            if (!curDraft) return;
            const live = Boolean(curDraft.timerStartedAt);
            const editing = Boolean(curDraft.editingId);
            const hasWork = Boolean(
              !editing && (
                curDraft.timerStartedAt ||
                (curDraft.timerElapsedSec || 0) > 0 ||
                (curDraft.activeSetTimer && curDraft.activeSetTimer.startedAt) ||
                st.doneSets > 0 ||
                (curDraft.exercises || []).some(ex => (ex.sets || []).some(s => Number(s.setSec) > 0))
              )
            );
            const badgeEl = mount.querySelector('#today-wk-status-badge');
            if (badgeEl) {
              if (editing) {
                badgeEl.style.display = '';
                badgeEl.className = 'badge badge-olive tabular';
                badgeEl.textContent = `Saved log · ${st.doneSets}/${st.totalSets} sets`;
              } else if (hasWork) {
                badgeEl.style.display = '';
                badgeEl.className = 'badge badge-olive tabular';
                badgeEl.textContent = `${live ? 'Live' : 'In progress'} · ${st.doneSets}/${st.totalSets} sets`;
              } else if (sched.isRest) {
                badgeEl.style.display = '';
                badgeEl.className = 'badge badge-neutral tabular';
                badgeEl.textContent = 'Extra session';
              } else if (curDraft.split !== sched.split) {
                badgeEl.style.display = '';
                badgeEl.className = 'badge badge-neutral tabular';
                badgeEl.textContent = 'Swapped';
              } else {
                badgeEl.style.display = 'none';
              }
            }
            const cntEl = mount.querySelector('#today-wk-count-meta');
            if (cntEl) {
              const exLen = (curDraft.exercises || []).length;
              const dNum = U.SPLIT_ORDER.indexOf(curDraft.split) + 1;
              cntEl.textContent = `Day ${dNum} · ${exLen} ${exLen === 1 ? 'exercise' : 'exercises'} · ${st.totalSets} ${st.totalSets === 1 ? 'set' : 'sets'}`;
            }
            const discBtn = mount.querySelector('#btn-discard-inline');
            if (discBtn) {
              discBtn.style.display = hasWork ? '' : 'none';
            }
          },
          onSaved() {
            userExpanded = false;
            userMinimized = false;
            previewSplit = null;
          },
          onDiscarded() {
            userExpanded = false;
            userMinimized = false;
            previewSplit = null;
            render(mount, app);
          }
        });
      }
    }

    // Split quick-pick pills (collapsed previews split; expanded switches inline workout)
    mount.querySelectorAll('[data-preview-split]').forEach(btn => {
      btn.addEventListener('click', () => {
        const picked = btn.getAttribute('data-preview-split');
        if (isCardExpanded && WkView && WkView.switchInlineSplit) {
          WkView.switchInlineSplit(picked, app, () => {
            previewSplit = picked;
            render(mount, app);
          });
          return;
        }
        if (sched.isRest && !hasActiveDraft && previewSplit === picked) {
          previewSplit = null;
        } else {
          previewSplit = picked;
        }
        render(mount, app);
      });
    });

    const launchInline = (sp, startTimer) => {
      if (!WkView || !WkView.prepareSession) return;
      const spName = U.SPLIT_META[sp].name;
      const go = (fresh) => {
        WkView.prepareSession(sp, { startTimer, fresh });
        previewSplit = null;
        userExpanded = true;
        userMinimized = false;
        app.syncSessionTimerUI();
        render(mount, app);
        if (startTimer) UI.toast(`${spName} workout started`, 'clock');
        requestAnimationFrame(() => {
          const cardEl = mount.querySelector('#today-workout-card');
          if (cardEl) cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      };
      if (hasActiveDraft && savedDraft.split !== sp) {
        const curName = U.SPLIT_META[savedDraft.split] ? U.SPLIT_META[savedDraft.split].name : 'active';
        UI.confirmDialog({
          title: `Start ${spName} instead?`,
          message: `You have an in-progress ${curName} workout (${draftDoneSets}/${draftTotalSets} sets checked). Starting ${spName} will replace that unsaved session.`,
          confirmLabel: `Start ${spName}`,
          danger: true,
          onConfirm() {
            app.stopTimer();
            go(true);
          }
        });
        return;
      }
      if (isEditingPast) {
        UI.confirmDialog({
          title: `Start new ${spName} workout?`,
          message: 'You were editing a saved workout from History. Starting a new session will discard those unsaved edits.',
          confirmLabel: `Start ${spName}`,
          onConfirm: () => go(true)
        });
        return;
      }
      go(false);
    };

    const resumeBtn = mount.querySelector('#btn-resume-inline');
    if (resumeBtn) {
      resumeBtn.addEventListener('click', () => {
        previewSplit = null;
        userMinimized = false;
        userExpanded = true;
        render(mount, app);
      });
    }

    const startInlineBtn = mount.querySelector('[data-start-inline]');
    if (startInlineBtn) {
      startInlineBtn.addEventListener('click', () => {
        launchInline(startInlineBtn.getAttribute('data-start-inline'), true);
      });
    }

    const openInlineBtn = mount.querySelector('[data-open-inline]');
    if (openInlineBtn) {
      openInlineBtn.addEventListener('click', () => {
        launchInline(openInlineBtn.getAttribute('data-open-inline'), false);
      });
    }

    const minimizeBtn = mount.querySelector('#btn-minimize-inline');
    if (minimizeBtn) {
      minimizeBtn.addEventListener('click', () => {
        userMinimized = true;
        userExpanded = false;
        render(mount, app);
      });
    }

    const discardBtn = mount.querySelector('#btn-discard-inline');
    if (discardBtn) {
      discardBtn.addEventListener('click', () => {
        UI.confirmDialog({
          title: 'Discard active workout?',
          message: 'Clears your checked sets and stops any running workout, set, or rest timers for this session.',
          confirmLabel: 'Discard',
          danger: true,
          onConfirm() {
            if (WkView && WkView.discardDraft) WkView.discardDraft(app);
            userExpanded = false;
            userMinimized = false;
            previewSplit = null;
            render(mount, app);
            UI.toast('Active workout discarded');
          }
        });
      });
    }

    const backHistBtn = mount.querySelector('#btn-back-history-inline');
    if (backHistBtn) {
      backHistBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (WkView && WkView.discardDraft) WkView.discardDraft(app);
        userExpanded = false;
        userMinimized = false;
        window.location.hash = '#/progress?tab=history';
      });
    }

    const quickWalkBtn = mount.querySelector('#btn-quick-walk');
    if (quickWalkBtn) {
      quickWalkBtn.addEventListener('click', () => {
        if (WkView && WkView.openQuickActivityModal) {
          WkView.openQuickActivityModal(null, today);
        }
      });
    }

    if (shouldScrollToWorkout) {
      requestAnimationFrame(() => {
        const cardEl = mount.querySelector('#today-workout-card');
        if (cardEl) cardEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  function expandAndScroll(mount, app) {
    if (userMinimized || !userExpanded) {
      userExpanded = true;
      userMinimized = false;
      render(mount, app);
    }
    requestAnimationFrame(() => {
      const cardEl = document.getElementById('today-workout-card');
      if (cardEl) cardEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  return { render, expandAndScroll };
})();
