/* ==========================================================================
   Cadence — View: Progress (Secondary Training & Split Insights)
   ========================================================================== */

window.Cadence = window.Cadence || {};
window.Cadence.Views = window.Cadence.Views || {};

window.Cadence.Views.Progress = (function () {
  const U = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;
  const Store = window.Cadence.Store;
  const Charts = window.Cadence.Charts;
  const UI = window.Cadence.UI;

  let activeTab = 'overview'; // 'overview' | 'history' | 'walks'
  let period = '30'; // '30' | 'all'
  let selectedExercise = '';
  let selectedMetric = '1rm'; // '1rm' | 'weight' | 'volume' | 'duration' | 'distance'
  let selectedTimeExercise = '';
  let selectedTimeMetric = 'avg'; // 'avg' | 'total' | 'per_rep'
  let prSplitFilter = 'all';

  function gatherExerciseCatalog(workouts) {
    const map = new Map();
    const sortedAsc = [...workouts].sort((a, b) => a.date.localeCompare(b.date));
    for (const wk of sortedAsc) {
      for (const ex of wk.exercises || []) {
        const key = ex.name.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            key,
            name: ex.name.trim(),
            split: wk.split,
            type: ex.type || 'strength',
            muscle: ex.muscle || '',
            logs: []
          });
        }
        map.get(key).logs.push({ date: wk.date, split: wk.split, sets: ex.sets || [] });
      }
    }
    return [...map.values()];
  }

  function buildHeatmapHtml(weights, workouts, activities) {
    const today = U.todayKey();
    const weightSet = new Set(weights.map(w => w.date));
    const wkMap = {};
    for (const wk of workouts) {
      const st = U.summarizeWorkout(wk);
      const prev = wkMap[wk.date];
      if (!prev || st.completionPct >= prev.completionPct) {
        wkMap[wk.date] = {
          split: wk.split,
          isFull: st.isFull,
          isMissed: st.isMissed,
          completionPct: st.completionPct,
          totalSets: st.totalSets,
          plannedSets: st.plannedSets
        };
      }
    }
    const actMap = {};
    for (const a of activities || []) {
      if (!actMap[a.date]) actMap[a.date] = [];
      actMap[a.date].push(a);
    }

    // 12 weeks ending on the Sunday of this week
    const thisWeek = U.getWeekDates(today);
    const endSunday = thisWeek[6];
    const startMonday = U.addDays(endSunday, -(12 * 7 - 1));
    const cells = [];

    for (let i = 0; i < 12 * 7; i++) {
      const dk = U.addDays(startMonday, i);
      const isFuture = dk > today;
      const wkInfo = wkMap[dk];
      const sp = wkInfo ? wkInfo.split : null;
      const weighed = weightSet.has(dk);
      const dayActs = actMap[dk] || [];
      const dayActSum = dayActs.length ? U.summarizeActivities(dayActs) : null;
      let cls = 'heatmap-cell';
      if (isFuture) cls += ' is-future';
      else if (sp) cls += ` lvl-${sp}${wkInfo.isFull ? '' : ' is-partial'}`;
      else if (dayActSum) cls += ' lvl-walk';
      else if (weighed) cls += ' lvl-weigh';

      const tipParts = [U.formatDateMedium(dk)];
      if (sp) {
        tipParts.push(wkInfo.isFull
          ? `${U.SPLIT_META[sp].name} workout (100%)`
          : `${U.SPLIT_META[sp].name} · ${wkInfo.totalSets}/${wkInfo.plannedSets} sets (${wkInfo.completionPct}%)`);
      }
      if (dayActSum) {
        const dBits = [dayActSum.totalMin > 0 ? `${dayActSum.totalMin}m` : '', dayActSum.totalDist > 0 ? `${dayActSum.totalDist}` : ''].filter(Boolean).join(' · ');
        tipParts.push(`${U.formatActivityCounts(dayActSum.walks, dayActSum.runs)}${dBits ? ` (${dBits})` : ''}`);
      }
      if (weighed) tipParts.push('Weighed in');
      if (!sp && !dayActSum && !weighed && !isFuture) tipParts.push('Rest / no log');

      cells.push(`<div class="${cls}" title="${U.escapeHtml(tipParts.join(' · '))}"></div>`);
    }

    return `
      <div style="display:flex;gap:8px;align-items:flex-start;">
        <div style="display:grid;grid-template-rows:repeat(7,15px);gap:4px;font-size:0.62rem;color:var(--ink-faint);line-height:15px;padding-right:2px;">
          <span>M</span><span></span><span>W</span><span></span><span>F</span><span></span><span>S</span>
        </div>
        <div class="heatmap-wrap">
          <div class="heatmap-grid">${cells.join('')}</div>
        </div>
      </div>
    `;
  }

  function computeWeeklyBars(workouts) {
    const today = U.todayKey();
    const thisWeekMon = U.getWeekDates(today)[0];
    const weeks = [];
    for (let i = 7; i >= 0; i--) {
      const mon = U.addDays(thisWeekMon, -i * 7);
      const sun = U.addDays(mon, 6);
      const bySplit = { push: 0, pull: 0, legs: 0, core: 0 };
      let total = 0;
      for (const wk of workouts) {
        if (wk.date >= mon && wk.date <= sun) {
          const sets = (wk.exercises || []).reduce((s, ex) => s + (ex.sets || []).filter(x => x.done !== false).length, 0);
          bySplit[wk.split] = (bySplit[wk.split] || 0) + sets;
          total += sets;
        }
      }
      const d = U.parseDateKey(mon);
      const lbl = i === 0 ? 'This wk' : `${d.getMonth() + 1}/${d.getDate()}`;
      weeks.push({ mon, label: lbl, bySplit, total });
    }
    return weeks;
  }

  function computeBalanceNote(counts) {
    const vals = U.SPLIT_ORDER.map(sp => counts[sp] || 0);
    const total = vals.reduce((a, b) => a + b, 0);
    if (total < 4) return 'Complete a full 4-day cycle to see split balance insights.';
    const max = Math.max(...vals);
    const min = Math.min(...vals);
    if (max - min <= 1) return 'Well-balanced rotation across all four splits.';
    const lagging = U.SPLIT_ORDER.filter(sp => (counts[sp] || 0) === min).map(sp => U.SPLIT_META[sp].name);
    return `${lagging.join(' & ')} ${lagging.length > 1 ? 'are' : 'is'} slightly behind (${min} vs ${max} sessions).`;
  }

  function render(mount, app, params = {}) {
    if (params && params.tab) {
      if (params.tab === 'history') activeTab = 'history';
      else if (params.tab === 'walks' || params.tab === 'movement') activeTab = 'walks';
      else if (params.tab === 'overview') activeTab = 'overview';
    }
    if (!['overview', 'history', 'walks'].includes(activeTab)) {
      activeTab = 'overview';
    }

    const state = Store.getState();
    const { weights, workouts, settings } = state;
    const activities = state.activities || [];
    const WkView = window.Cadence.Views.Workouts;

    if (activeTab === 'history' || activeTab === 'walks') {
      const subText = activeTab === 'history'
        ? 'Review completed and skipped sets, edit saved logs, or repeat a past workout on Today.'
        : 'Casual daily walks and runs grouped into one collapsible row per day.';
      mount.innerHTML = `
        <div class="page-view stack-md">
          <header class="page-header">
            <div>
              <div class="page-eyebrow">Training insights &amp; logbook</div>
              <h1 class="page-title">Training <em>progress</em></h1>
              <p class="page-subtitle">${subText}</p>
            </div>
            <div class="page-actions">
              <div class="segmented" role="tablist" aria-label="Progress section">
                <button type="button" class="${activeTab === 'overview' ? 'is-active' : ''}" data-ptab="overview">Overview</button>
                <button type="button" class="${activeTab === 'history' ? 'is-active' : ''}" data-ptab="history">History</button>
                <button type="button" class="${activeTab === 'walks' ? 'is-active' : ''}" data-ptab="walks">Walks &amp; runs</button>
              </div>
            </div>
          </header>
          <div id="progress-tab-body"></div>
        </div>
      `;

      mount.querySelectorAll('[data-ptab]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeTab = btn.getAttribute('data-ptab');
          if (window.location.hash.includes('?')) {
            history.replaceState(null, '', '#/progress');
          }
          render(mount, app);
        });
      });

      const bodyEl = mount.querySelector('#progress-tab-body');
      if (activeTab === 'history' && WkView && WkView.renderHistoryInto) {
        WkView.renderHistoryInto(bodyEl, state, app);
      } else if (activeTab === 'walks' && WkView && WkView.renderWalksInto) {
        WkView.renderWalksInto(bodyEl, state, app);
      }
      return;
    }

    const unit = settings.unit;
    const dUnit = U.distUnit(unit);
    const today = U.todayKey();
    const cutoff30 = U.addDays(today, -29);

    const periodWorkouts = period === '30'
      ? workouts.filter(w => w.date >= cutoff30)
      : workouts;

    const periodActivities = period === '30'
      ? activities.filter(a => a.date >= cutoff30)
      : activities;
    const actSum = U.summarizeActivities(periodActivities);

    const splitCounts = { push: 0, pull: 0, legs: 0, core: 0 };
    let totalVolume = 0;
    let totalSets = 0;
    let totalCardioMin = 0;
    for (const wk of periodWorkouts) {
      if (splitCounts[wk.split] !== undefined) splitCounts[wk.split]++;
      const st = U.summarizeWorkout(wk);
      totalVolume += st.totalVolume;
      totalSets += st.totalSets;
      totalCardioMin += st.totalCardioMin;
    }
    const totalSessions = periodWorkouts.length;
    const comp = U.computeCompletionStats(periodWorkouts);
    const allComp = U.computeCompletionStats(workouts);
    const compTone = comp.avgPct === null ? 'neutral' : (comp.avgPct >= 90 ? 'olive' : (comp.avgPct >= 70 ? 'honey' : 'fig'));
    const completionPoints = [...periodWorkouts]
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0))
      .map(wk => {
        const st = U.summarizeWorkout(wk);
        const spName = U.SPLIT_META[wk.split] ? U.SPLIT_META[wk.split].name : wk.split;
        return {
          date: wk.date,
          value: st.completionPct,
          detail: `${spName} · ${st.totalSets}/${st.plannedSets} sets (${st.doneExercises}/${st.totalExercises} exercises full)${st.skippedSets > 0 ? ` · ${st.skippedSets} skipped` : ''}`
        };
      });

    const catalog = gatherExerciseCatalog(workouts);
    if (!selectedExercise || !catalog.find(c => c.key === selectedExercise)) {
      selectedExercise = catalog.length ? catalog[0].key : '';
    }
    const currentEx = catalog.find(c => c.key === selectedExercise) || null;

    if (currentEx) {
      if (currentEx.type === 'cardio') {
        const hasAnyMin = currentEx.logs.some(l => (l.sets || []).some(s => s.done !== false && (Number(s.durationMin) || 0) > 0));
        const hasAnyDist = currentEx.logs.some(l => (l.sets || []).some(s => s.done !== false && (Number(s.distance) || 0) > 0));
        if (!['duration', 'distance'].includes(selectedMetric)) {
          selectedMetric = !hasAnyMin && hasAnyDist ? 'distance' : 'duration';
        } else if (selectedMetric === 'duration' && !hasAnyMin && hasAnyDist) {
          selectedMetric = 'distance';
        }
      } else if (currentEx.type === 'timed') {
        selectedMetric = 'duration';
      } else if (currentEx.type === 'strength' && !['1rm', 'weight', 'volume'].includes(selectedMetric)) {
        selectedMetric = '1rm';
      }
    }

    // Build exercise progression series
    let exPoints = [];
    let metricLabel = 'Est. 1RM';
    let metricUnit = unit;
    if (currentEx) {
      exPoints = currentEx.logs.map(log => {
        const doneSets = (log.sets || []).filter(s => s.done !== false);
        if (!doneSets.length) return null;
        if (currentEx.type === 'cardio') {
          if (selectedMetric === 'distance') {
            metricLabel = 'Distance';
            metricUnit = dUnit;
            const d = doneSets.reduce((s, x) => s + (Number(x.distance) || 0), 0);
            const first = doneSets[0];
            const dNote = first
              ? [Number(first.durationMin) > 0 ? `${first.durationMin} min` : '', first.note || ''].filter(Boolean).join(' · ')
              : '';
            return { date: log.date, value: U.round1(d), detail: dNote };
          }
          metricLabel = 'Duration';
          metricUnit = 'min';
          const mins = doneSets.reduce((s, x) => s + (Number(x.durationMin) || 0), 0);
          return { date: log.date, value: U.round1(mins), detail: doneSets[0] && doneSets[0].note ? doneSets[0].note : '' };
        }
        if (currentEx.type === 'timed') {
          metricLabel = 'Best hold';
          metricUnit = 'sec';
          const best = Math.max(0, ...doneSets.map(x => Number(x.durationSec) || 0));
          return { date: log.date, value: best, detail: `${doneSets.length} ${doneSets.length === 1 ? 'set' : 'sets'} (${doneSets.map(s => `${s.durationSec || 0}s`).join(', ')})` };
        }
        // strength
        const hasWeight = doneSets.some(s => (Number(s.weight) || 0) > 0);
        if (!hasWeight) {
          metricLabel = 'Total reps';
          metricUnit = 'reps';
          const tr = doneSets.reduce((s, x) => s + (Number(x.reps) || 0), 0);
          return { date: log.date, value: tr, detail: `Bodyweight · ${doneSets.map(s => s.reps || 0).join(', ')}` };
        }
        if (selectedMetric === 'weight') {
          metricLabel = 'Top weight';
          metricUnit = unit;
          const topSet = doneSets.reduce((a, b) => (Number(b.weight) || 0) > (Number(a.weight) || 0) ? b : a, doneSets[0]);
          return { date: log.date, value: U.roundHalf(Number(topSet.weight) || 0), detail: `Top set: ${U.fmtLift(topSet.weight)} ${unit} × ${topSet.reps}` };
        }
        if (selectedMetric === 'volume') {
          metricLabel = 'Session volume';
          metricUnit = unit;
          const vol = Math.round(doneSets.reduce((s, x) => s + (Number(x.weight) || 0) * (Number(x.reps) || 0), 0));
          return { date: log.date, value: vol, detail: `${doneSets.length} working ${doneSets.length === 1 ? 'set' : 'sets'}` };
        }
        metricLabel = 'Est. 1RM';
        metricUnit = unit;
        let bestRm = 0;
        let bestSet = doneSets[0];
        for (const s of doneSets) {
          const rm = U.estimate1RM(s.weight, s.reps);
          if (rm > bestRm) { bestRm = rm; bestSet = s; }
        }
        return {
          date: log.date,
          value: U.round1(bestRm),
          detail: bestSet ? `Best set: ${U.fmtLift(bestSet.weight)} ${unit} × ${bestSet.reps}` : ''
        };
      }).filter(Boolean);
    }

    const exDelta = exPoints.length >= 2
      ? U.round1(exPoints[exPoints.length - 1].value - exPoints[0].value)
      : null;

    // Personal Records rows (only completed sets count)
    const prRows = catalog
      .filter(c => prSplitFilter === 'all' || c.split === prSplitFilter)
      .map(c => {
        let bestText = '—';
        let bestDate = '';
        let bestScore = -1;
        let completedSessions = 0;
        for (const log of c.logs) {
          const doneSets = (log.sets || []).filter(s => s.done !== false);
          if (doneSets.length > 0) completedSessions++;
          for (const s of doneSets) {
            if (c.type === 'cardio') {
              const mins = Number(s.durationMin) || 0;
              const dist = Number(s.distance) || 0;
              const sc = mins > 0 ? mins * 1000 + dist : dist;
              if (sc >= bestScore) {
                bestScore = sc;
                bestDate = log.date;
                const bits = [];
                if (mins > 0) bits.push(`${mins} min`);
                if (dist > 0) bits.push(`${U.round1(dist)} ${dUnit}`);
                if (!bits.length && s.note) bits.push(s.note);
                bestText = bits.length ? bits.join(' · ') : 'Completed';
              }
            } else if (c.type === 'timed') {
              const sc = Number(s.durationSec) || 0;
              if (sc >= bestScore) {
                bestScore = sc;
                bestDate = log.date;
                bestText = `${sc} sec hold`;
              }
            } else {
              const w = Number(s.weight) || 0;
              const r = Number(s.reps) || 0;
              const sc = w > 0 ? U.estimate1RM(w, r) : r;
              if (sc >= bestScore) {
                bestScore = sc;
                bestDate = log.date;
                bestText = w > 0 ? `${U.fmtLift(w)} ${unit} × ${r} (est. ${Math.round(sc)})` : `BW × ${r} reps`;
              }
            }
          }
        }
        return { name: c.name, split: c.split, muscle: c.muscle, sessions: completedSessions, bestText, bestDate };
      });

    const weeklyBars = computeWeeklyBars(workouts);

    // Build Set Duration (Time Under Tension) catalog & series
    function getSetSeconds(exType, s) {
      if (Number(s.setSec) > 0) return Number(s.setSec);
      if (exType === 'timed' && Number(s.durationSec) > 0) return Number(s.durationSec);
      return 0;
    }

    const timedCatalog = catalog
      .map(c => {
        const timedLogs = c.logs
          .map(log => {
            const validSets = (log.sets || [])
              .filter(s => s.done !== false)
              .map(s => ({ ...s, _sec: getSetSeconds(c.type, s) }))
              .filter(s => s._sec > 0);
            return validSets.length ? { date: log.date, sets: validSets } : null;
          })
          .filter(Boolean);
        return timedLogs.length ? { ...c, timedLogs } : null;
      })
      .filter(Boolean);

    if (!selectedTimeExercise || !timedCatalog.find(c => c.key === selectedTimeExercise)) {
      selectedTimeExercise = timedCatalog.length ? timedCatalog[0].key : '';
    }
    const currentTimeEx = timedCatalog.find(c => c.key === selectedTimeExercise) || null;
    const canShowPerRep = Boolean(
      currentTimeEx &&
      currentTimeEx.type === 'strength' &&
      currentTimeEx.timedLogs.some(l => l.sets.some(s => (Number(s.reps) || 0) > 0))
    );
    if (!canShowPerRep && selectedTimeMetric === 'per_rep') {
      selectedTimeMetric = 'avg';
    }

    let timePoints = [];
    let timeMetricLabel = 'Avg / set';
    let timeMetricUnit = 'sec';
    let longestSingleSet = 0;
    let latestAvgSec = null;
    let avgRepPace = null;

    if (currentTimeEx) {
      let sumSecWithReps = 0;
      let sumReps = 0;
      timePoints = currentTimeEx.timedLogs.map(log => {
        const secs = log.sets.map(s => s._sec);
        const totalSec = secs.reduce((a, b) => a + b, 0);
        const avgSec = U.round1(totalSec / secs.length);
        const maxSec = Math.max(...secs);
        if (maxSec > longestSingleSet) longestSingleSet = maxSec;
        const setListStr = secs.map(v => U.formatSetTime(v)).join(', ');

        if (canShowPerRep) {
          for (const s of log.sets) {
            const r = Number(s.reps) || 0;
            if (r > 0) { sumSecWithReps += s._sec; sumReps += r; }
          }
        }

        if (selectedTimeMetric === 'total') {
          timeMetricLabel = 'Total time';
          timeMetricUnit = 'sec';
          return {
            date: log.date,
            value: Math.round(totalSec),
            detail: `${secs.length} timed ${secs.length === 1 ? 'set' : 'sets'}: ${setListStr}`
          };
        }
        if (selectedTimeMetric === 'per_rep' && canShowPerRep) {
          timeMetricLabel = 'Sec / rep';
          timeMetricUnit = 's/rep';
          const logReps = log.sets.reduce((sum, s) => sum + (Number(s.reps) || 0), 0);
          const logRepSec = log.sets.reduce((sum, s) => sum + ((Number(s.reps) || 0) > 0 ? s._sec : 0), 0);
          const pace = logReps > 0 ? U.round1(logRepSec / logReps) : 0;
          return {
            date: log.date,
            value: pace,
            detail: `Avg ${Math.round(avgSec)}s/set · ${logReps} reps (${setListStr})`
          };
        }
        timeMetricLabel = 'Avg / set';
        timeMetricUnit = 'sec';
        const topW = currentTimeEx.type === 'strength'
          ? Math.max(0, ...log.sets.map(s => Number(s.weight) || 0))
          : 0;
        return {
          date: log.date,
          value: avgSec,
          detail: `Sets: ${setListStr}${topW > 0 ? ` · ${U.fmtLift(topW)} ${unit}` : ''}`
        };
      });

      const lastLog = currentTimeEx.timedLogs[currentTimeEx.timedLogs.length - 1];
      if (lastLog) {
        const lastSecs = lastLog.sets.map(s => s._sec);
        latestAvgSec = Math.round(lastSecs.reduce((a, b) => a + b, 0) / lastSecs.length);
      }
      if (sumReps > 0) {
        avgRepPace = U.round1(sumSecWithReps / sumReps);
      }
    }

    const timeDelta = timePoints.length >= 2
      ? U.round1(timePoints[timePoints.length - 1].value - timePoints[0].value)
      : null;

    mount.innerHTML = `
      <div class="page-view stack-md">
        <header class="page-header">
          <div>
            <div class="page-eyebrow">Training insights &amp; logbook</div>
            <h1 class="page-title">Training <em>progress</em></h1>
            <p class="page-subtitle">Split balance, strength trends, and consistency over time.</p>
          </div>
          <div class="page-actions">
            <div class="segmented" role="tablist" aria-label="Progress section">
              <button type="button" class="is-active" data-ptab="overview">Overview</button>
              <button type="button" data-ptab="history">History</button>
              <button type="button" data-ptab="walks">Walks &amp; runs</button>
            </div>
          </div>
        </header>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:-6px;">
          <span style="font-size:var(--text-xs);color:var(--ink-muted);">Counting completed sets only (skipped sets excluded).</span>
          <div class="segmented" role="group" aria-label="Summary period">
            <button type="button" class="${period === '30' ? 'is-active' : ''}" data-period="30">Last 30 days</button>
            <button type="button" class="${period === 'all' ? 'is-active' : ''}" data-period="all">All time</button>
          </div>
        </div>

        <!-- Summary Row -->
        <section class="grid-4">
          <div class="stat-card">
            <div class="stat-label">Workouts logged</div>
            <div class="stat-value tabular">${totalSessions}</div>
            <div class="stat-meta tabular">
              ${totalSessions === 0
                ? (period === '30' ? 'In last 30 days' : 'Total logged')
                : (comp.partialCount > 0 || comp.missedCount > 0
                    ? `${comp.fullCount} full · ${comp.partialCount} partial${comp.missedCount ? ` · ${comp.missedCount} missed` : ''}`
                    : `All ${comp.fullCount} finished 100%`)}
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Working sets</div>
            <div class="stat-value tabular">${U.fmtNumber(totalSets)}</div>
            <div class="stat-meta tabular">
              ${comp.skippedSets > 0
                ? `of ${U.fmtNumber(comp.plannedSets)} planned (${comp.skippedSets} skipped)`
                : (totalSessions ? `~${Math.round(totalSets / totalSessions)} sets / session` : '—')}
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Lifted volume</div>
            <div class="stat-value tabular">${totalVolume >= 1000 ? `${(totalVolume / 1000).toFixed(1)}k` : U.fmtNumber(totalVolume)}<span class="unit">${U.escapeHtml(unit)}</span></div>
            <div class="stat-meta">Weight × reps</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Cardio logged</div>
            <div class="stat-value tabular">${U.round1(totalCardioMin)}<span class="unit">min</span></div>
            <div class="stat-meta tabular">${actSum.totalMin > 0 ? `+ ${actSum.totalMin}m daily walks/runs` : 'From Core / Cardio days'}</div>
          </div>
        </section>

        <!-- Workout Completion & Follow-Through Consistency -->
        <section class="card" aria-label="Workout completion consistency">
          <div class="card-header">
            <div>
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <h2 class="card-title">Workout completion</h2>
                ${comp.avgPct !== null ? `<span class="badge badge-${compTone} tabular">${comp.avgPct}% sets done</span>` : ''}
              </div>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">
                How consistently you finish every planned set &amp; exercise (${period === '30' ? 'last 30 days' : 'all time'})
              </div>
            </div>
            <a href="#/progress?tab=history" class="card-link" style="font-size:var(--text-xs);">Review sessions ${Icons.arrowRight}</a>
          </div>

          ${totalSessions === 0 ? `
            <div class="empty-state" style="padding:28px 16px;">
              <div style="font-size:var(--text-sm);">Log a workout on <a href="#/today" style="color:var(--accent);font-weight:600;text-decoration:underline;text-underline-offset:3px;">Today</a> to track full vs partial session consistency.</div>
            </div>
          ` : `
            <div class="completion-metrics">
              <div class="completion-metric">
                <div class="completion-metric-label">Avg set completion</div>
                <div class="completion-metric-val tabular">${comp.avgPct}%</div>
                <div class="completion-metric-sub tabular">${comp.doneSets}/${comp.plannedSets} sets${comp.skippedSets > 0 ? ` · ${comp.skippedSets} skipped` : ' · none skipped'}</div>
              </div>
              <div class="completion-metric">
                <div class="completion-metric-label">Full workouts (100%)</div>
                <div class="completion-metric-val tabular">${comp.fullCount}<span style="font-size:0.95rem;color:var(--ink-muted);font-weight:500;"> / ${comp.totalSessions}</span></div>
                <div class="completion-metric-sub tabular">${comp.fullRatePct}% finished completely${comp.partialCount ? ` · ${comp.partialCount} partial` : ''}${comp.missedCount ? ` · ${comp.missedCount} missed` : ''}</div>
              </div>
              <div class="completion-metric">
                <div class="completion-metric-label">Full-workout streak</div>
                <div class="completion-metric-val tabular">${allComp.fullStreak}</div>
                <div class="completion-metric-sub">${allComp.fullStreak === 0 ? 'Finish next session at 100% to start' : `consecutive 100% ${allComp.fullStreak === 1 ? 'workout' : 'workouts'}`}</div>
              </div>
            </div>

            <div class="completion-layout">
              <div style="min-width:0;">
                <div style="font-size:0.72rem;font-weight:600;color:var(--ink-muted);text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px;">
                  Completion % by session
                </div>
                <div id="completion-trend-mount"></div>
              </div>
              <div class="completion-splits">
                <div style="font-size:0.72rem;font-weight:600;color:var(--ink-muted);text-transform:uppercase;letter-spacing:0.06em;margin-bottom:4px;">
                  By split
                </div>
                ${U.SPLIT_ORDER.map(sp => {
                  const m = U.SPLIT_META[sp];
                  const b = comp.bySplit[sp];
                  const pct = b.pct !== null ? b.pct : 0;
                  return `
                    <div class="comp-split-row">
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:var(--text-xs);">
                        <span style="display:inline-flex;align-items:center;gap:6px;font-weight:600;color:var(--ink-primary);">
                          <span style="width:7px;height:7px;border-radius:50%;background:${m.color};"></span>
                          ${U.escapeHtml(sp === 'core' ? 'Core / Cardio' : m.name)}
                        </span>
                        <span class="tabular" style="color:var(--ink-secondary);">
                          ${b.sessions > 0
                            ? `<strong style="color:var(--ink-primary);">${pct}%</strong> · ${b.fullCount}/${b.sessions} full`
                            : 'No logs'}
                        </span>
                      </div>
                      <div class="wk-progress-track" style="height:6px;margin-top:5px;">
                        <div class="wk-progress-fill" style="width:${b.sessions > 0 ? pct : 0}%;background:${m.color};opacity:${b.sessions > 0 ? 0.9 : 0};"></div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `}
        </section>

        ${actSum.count > 0 ? `
          <section class="card card-compact" aria-label="Walks and runs overview">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
              <div style="display:flex;align-items:center;gap:12px;">
                <span class="movement-strip-icon">${Icons.walk}</span>
                <div>
                  <div class="card-kicker">Daily walks &amp; runs (${period === '30' ? '30 days' : 'all time'})</div>
                  <div style="font-size:var(--text-sm);color:var(--ink-secondary);margin-top:2px;" class="tabular">
                    <strong style="color:var(--ink-primary);">${U.escapeHtml(U.formatActivityCounts(actSum.walks, actSum.runs))}</strong>
                    ${actSum.totalMin > 0 ? `&nbsp;·&nbsp; <strong style="color:var(--ink-primary);">${actSum.totalMin} min</strong>` : ''}
                    ${actSum.totalDist > 0 ? `&nbsp;·&nbsp; <strong style="color:var(--ink-primary);">${actSum.totalDist} ${U.escapeHtml(dUnit)}</strong>` : ''}
                    &nbsp;·&nbsp; ${actSum.activeDays} active ${actSum.activeDays === 1 ? 'day' : 'days'}${actSum.totalMin > 0 ? ` (~${Math.round(actSum.totalMin / Math.max(1, actSum.activeDays))}m/day)` : ''}
                  </div>
                </div>
              </div>
              <a href="#/progress?tab=walks" class="card-link" style="font-size:var(--text-xs);">Open logbook ${Icons.arrowRight}</a>
            </div>
          </section>
        ` : ''}

        <!-- Split Balance + Weekly Volume Bars -->
        <div class="grid-asymmetric-rev">
          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Split balance</h2>
            </div>
            <div class="donut-layout">
              <div id="split-donut-mount"></div>
              <div class="donut-legend">
                ${U.SPLIT_ORDER.map(sp => {
                  const m = U.SPLIT_META[sp];
                  const cnt = splitCounts[sp] || 0;
                  const pct = totalSessions ? Math.round((cnt / totalSessions) * 100) : 0;
                  return `
                    <div class="donut-row">
                      <span style="display:inline-flex;align-items:center;gap:8px;font-weight:500;">
                        <span style="width:9px;height:9px;border-radius:3px;background:${m.color};"></span>
                        ${U.escapeHtml(m.name)}
                      </span>
                      <span class="tabular" style="font-size:var(--text-xs);color:var(--ink-secondary);">
                        <strong style="color:var(--ink-primary);font-size:var(--text-sm);">${cnt}</strong> (${pct}%)
                      </span>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
            <p style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border-hairline);font-size:var(--text-xs);color:var(--ink-secondary);">
              ${U.escapeHtml(computeBalanceNote(splitCounts))}
            </p>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Weekly working sets</h2>
                <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">Last 8 weeks stacked by split</div>
              </div>
            </div>
            <div id="weekly-bars-mount"></div>
          </section>
        </div>

        <!-- 12-Week Consistency Heatmap -->
        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">12-week rhythm</h2>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">Every weigh-in and workout across your calendar</div>
            </div>
            <div class="chart-legend" style="font-size:0.7rem;">
              <span class="legend-item"><span style="width:10px;height:10px;border-radius:3px;background:#e8ceb3;"></span>Weigh-in</span>
              <span class="legend-item"><span style="width:10px;height:10px;border-radius:3px;background:#d4a67d;"></span>Walk/Run</span>
              <span class="legend-item"><span style="width:10px;height:10px;border-radius:3px;background:var(--split-push);"></span>Push</span>
              <span class="legend-item"><span style="width:10px;height:10px;border-radius:3px;background:var(--split-pull);"></span>Pull</span>
              <span class="legend-item"><span style="width:10px;height:10px;border-radius:3px;background:var(--split-legs);"></span>Legs</span>
              <span class="legend-item"><span style="width:10px;height:10px;border-radius:3px;background:var(--split-core);"></span>Core</span>
              <span class="legend-item"><span style="width:10px;height:10px;border-radius:3px;border:1.5px dashed var(--ink-muted);opacity:0.65;"></span>Partial</span>
            </div>
          </div>
          ${buildHeatmapHtml(weights, workouts, activities)}
        </section>

        <!-- Exercise Progression Explorer -->
        <section class="card">
          <div class="card-header">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <h2 class="card-title">Exercise trend</h2>
              ${currentEx && exDelta !== null ? `
                <span class="badge ${exDelta >= 0 ? 'badge-olive' : 'badge-neutral'} tabular">
                  ${U.fmtSigned(exDelta, metricUnit, Number.isInteger(exDelta) ? 0 : 1)} since first log
                </span>
              ` : ''}
            </div>
            ${catalog.length ? `
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <select id="prog-ex-select" class="select prog-select" style="width:auto;min-width:210px;max-width:100%;padding:7px 12px;" aria-label="Select exercise">
                  ${U.SPLIT_ORDER.map(sp => {
                    const group = catalog.filter(c => c.split === sp);
                    if (!group.length) return '';
                    return `
                      <optgroup label="${U.escapeHtml(U.SPLIT_META[sp].name)}">
                        ${group.map(c => `<option value="${U.escapeHtml(c.key)}" ${c.key === selectedExercise ? 'selected' : ''}>${U.escapeHtml(c.name)}</option>`).join('')}
                      </optgroup>
                    `;
                  }).join('')}
                </select>
                ${currentEx && currentEx.type === 'strength' && currentEx.logs.some(l => (l.sets || []).some(s => s.done !== false && Number(s.weight) > 0)) ? `
                  <div class="segmented">
                    <button type="button" class="${selectedMetric === '1rm' ? 'is-active' : ''}" data-metric="1rm">Est. 1RM</button>
                    <button type="button" class="${selectedMetric === 'weight' ? 'is-active' : ''}" data-metric="weight">Weight</button>
                    <button type="button" class="${selectedMetric === 'volume' ? 'is-active' : ''}" data-metric="volume">Volume</button>
                  </div>
                ` : currentEx && currentEx.type === 'cardio' ? `
                  <div class="segmented">
                    <button type="button" class="${selectedMetric === 'duration' ? 'is-active' : ''}" data-metric="duration">Minutes</button>
                    <button type="button" class="${selectedMetric === 'distance' ? 'is-active' : ''}" data-metric="distance">${U.escapeHtml(dUnit.toUpperCase())}</button>
                  </div>
                ` : ''}
              </div>
            ` : ''}
          </div>
          <div id="exercise-chart-mount"></div>
        </section>

        <!-- Set Duration / Tempo Trend Explorer -->
        <section class="card" aria-label="Set duration trend">
          <div class="card-header">
            <div>
              <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                <h2 class="card-title">Set duration trend</h2>
                ${currentTimeEx && timeDelta !== null ? `
                  <span class="badge badge-neutral tabular">
                    ${U.fmtSigned(timeDelta, timeMetricUnit, Number.isInteger(timeDelta) ? 0 : 1)} since first timed
                  </span>
                ` : ''}
              </div>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">How long your sets take (recorded with the optional mini timer)</div>
            </div>
            ${timedCatalog.length ? `
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <select id="prog-time-ex-select" class="select prog-select" style="width:auto;min-width:210px;max-width:100%;padding:7px 12px;" aria-label="Select exercise for set duration trend">
                  ${U.SPLIT_ORDER.map(sp => {
                    const group = timedCatalog.filter(c => c.split === sp);
                    if (!group.length) return '';
                    return `
                      <optgroup label="${U.escapeHtml(U.SPLIT_META[sp].name)}">
                        ${group.map(c => `<option value="${U.escapeHtml(c.key)}" ${c.key === selectedTimeExercise ? 'selected' : ''}>${U.escapeHtml(c.name)}</option>`).join('')}
                      </optgroup>
                    `;
                  }).join('')}
                </select>
                <div class="segmented" role="group" aria-label="Set duration metric">
                  <button type="button" class="${selectedTimeMetric === 'avg' ? 'is-active' : ''}" data-time-metric="avg">Avg / set</button>
                  <button type="button" class="${selectedTimeMetric === 'total' ? 'is-active' : ''}" data-time-metric="total">Total time</button>
                  ${canShowPerRep ? `<button type="button" class="${selectedTimeMetric === 'per_rep' ? 'is-active' : ''}" data-time-metric="per_rep">Sec / rep</button>` : ''}
                </div>
              </div>
            ` : ''}
          </div>
          ${timedCatalog.length === 0 ? `
            <div class="empty-state" style="padding:32px 18px;">
              <div class="empty-state-icon">${Icons.clock}</div>
              <div style="font-weight:600;color:var(--ink-primary);">No timed sets recorded yet</div>
              <div style="font-size:var(--text-sm);max-width:390px;">Tap the small play button in the <strong>Time</strong> column on any set while logging a workout to track set duration and tempo over time.</div>
            </div>
          ` : `
            <div id="set-time-chart-mount"></div>
            <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-hairline);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;font-size:var(--text-xs);color:var(--ink-secondary);">
              <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;" class="tabular">
                ${latestAvgSec !== null ? `<span>Latest avg: <strong style="color:var(--ink-primary);">${U.formatSetTime(latestAvgSec)}</strong>/set</span>` : ''}
                ${longestSingleSet > 0 ? `<span>Longest set: <strong style="color:var(--ink-primary);">${U.formatSetTime(longestSingleSet)}</strong></span>` : ''}
                ${avgRepPace !== null ? `<span>Overall pace: <strong style="color:var(--ink-primary);">${avgRepPace.toFixed(1)} s/rep</strong></span>` : ''}
              </div>
              <span style="color:var(--ink-muted);">Hover or tap chart for per-set times</span>
            </div>
          `}
        </section>

        <!-- Personal Records -->
        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Personal bests</h2>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">Highest recorded set per exercise</div>
            </div>
            <div class="segmented">
              <button type="button" class="${prSplitFilter === 'all' ? 'is-active' : ''}" data-pr-filter="all">All</button>
              ${U.SPLIT_ORDER.map(sp => `
                <button type="button" class="${prSplitFilter === sp ? 'is-active' : ''}" data-pr-filter="${sp}">${U.escapeHtml(sp === 'core' ? 'Core' : U.SPLIT_META[sp].name)}</button>
              `).join('')}
            </div>
          </div>
          ${prRows.length === 0 ? `
            <div class="empty-state" style="padding:28px;">
              <div class="empty-state-icon">${Icons.trend}</div>
              <div style="font-size:var(--text-sm);">Log workouts to build your personal records list.</div>
            </div>
          ` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Exercise</th>
                    <th>Split</th>
                    <th>Best mark</th>
                    <th class="th-right">Sessions</th>
                    <th class="th-right">Achieved</th>
                  </tr>
                </thead>
                <tbody>
                  ${prRows.map(r => `
                    <tr>
                      <td>
                        <div><a href="#/exercises?name=${encodeURIComponent(r.name)}" class="ex-table-link">${U.escapeHtml(r.name)}</a></div>
                        ${r.muscle ? `<div style="font-size:0.7rem;color:var(--ink-muted);">${U.escapeHtml(r.muscle)}</div>` : ''}
                      </td>
                      <td>${UI.splitBadgeHtml(r.split)}</td>
                      <td class="tabular" style="font-weight:600;">${U.escapeHtml(r.bestText)}</td>
                      <td class="td-right tabular" style="color:var(--ink-secondary);">${r.sessions}</td>
                      <td class="td-right" style="font-size:var(--text-xs);color:var(--ink-muted);">${r.bestDate ? U.escapeHtml(U.formatDateShort(r.bestDate)) : '—'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </section>
      </div>
    `;

    const compChartEl = mount.querySelector('#completion-trend-mount');
    if (compChartEl && completionPoints.length) {
      Charts.renderExerciseChart(compChartEl, completionPoints, {
        color: '#637348',
        unitLabel: '%',
        metricLabel: 'Completed',
        fixedMin: 0,
        fixedMax: 100,
        refLine: 100
      });
    }

    Charts.renderSplitDonut(mount.querySelector('#split-donut-mount'), splitCounts);
    Charts.renderWeeklyBarsChart(mount.querySelector('#weekly-bars-mount'), weeklyBars);
    Charts.renderExerciseChart(mount.querySelector('#exercise-chart-mount'), exPoints, {
      color: currentEx ? U.SPLIT_META[currentEx.split].color : '#c85a32',
      unitLabel: metricUnit,
      metricLabel
    });

    const timeChartEl = mount.querySelector('#set-time-chart-mount');
    if (timeChartEl && currentTimeEx) {
      Charts.renderExerciseChart(timeChartEl, timePoints, {
        color: U.SPLIT_META[currentTimeEx.split].color,
        unitLabel: timeMetricUnit,
        metricLabel: timeMetricLabel
      });
    }

    mount.querySelectorAll('[data-ptab]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-ptab');
        if (window.location.hash.includes('?')) {
          history.replaceState(null, '', '#/progress');
        }
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-period]').forEach(btn => {
      btn.addEventListener('click', () => {
        period = btn.getAttribute('data-period');
        render(mount, app);
      });
    });

    const exSel = mount.querySelector('#prog-ex-select');
    if (exSel) {
      exSel.addEventListener('change', () => {
        selectedExercise = exSel.value;
        render(mount, app);
      });
    }

    mount.querySelectorAll('[data-metric]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedMetric = btn.getAttribute('data-metric');
        render(mount, app);
      });
    });

    const timeExSel = mount.querySelector('#prog-time-ex-select');
    if (timeExSel) {
      timeExSel.addEventListener('change', () => {
        selectedTimeExercise = timeExSel.value;
        render(mount, app);
      });
    }

    mount.querySelectorAll('[data-time-metric]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedTimeMetric = btn.getAttribute('data-time-metric');
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-pr-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        prSplitFilter = btn.getAttribute('data-pr-filter');
        render(mount, app);
      });
    });
  }

  return { render };
})();
