/* ==========================================================================
   Cadence — View: Exercises (Simple Per-Exercise Trends, Stats & Log)
   ========================================================================== */

window.Cadence = window.Cadence || {};
window.Cadence.Views = window.Cadence.Views || {};

window.Cadence.Views.Exercises = (function () {
  const U = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;
  const Store = window.Cadence.Store;
  const Charts = window.Cadence.Charts;
  const UI = window.Cadence.UI;

  let splitFilter = 'all'; // 'all' | 'push' | 'pull' | 'legs' | 'core' | 'cardio'
  let selectedKey = '';

  const CATEGORY_ORDER = ['push', 'pull', 'legs', 'core', 'cardio'];
  const CATEGORY_LABEL = {
    push: 'Push',
    pull: 'Pull',
    legs: 'Legs',
    core: 'Core',
    cardio: 'Cardio'
  };

  function resolveCategory(item, name, fallbackSplit) {
    const rawCat = String((item && item.category) || '').trim().toLowerCase();
    if (CATEGORY_ORDER.includes(rawCat)) return rawCat;
    const rawMuscle = String((item && item.muscle) || '').trim().toLowerCase();
    if (CATEGORY_ORDER.includes(rawMuscle)) return rawMuscle;
    if (rawMuscle === 'core / cardio') return 'core';
    if (item && item.type === 'cardio') return 'cardio';
    if (/^(walk|walking|treadmill walk|incline walk|run|running|jog|jogging|bike|cycling|cardio)\b/i.test((name || '').trim())) {
      return 'cardio';
    }
    return CATEGORY_ORDER.includes(fallbackSplit) ? fallbackSplit : 'push';
  }
  let rangeDays = 'all'; // 30 | 90 | 'all'
  let dualMode = 'top'; // 'top' | 'avg' | 'total_reps'
  let showPrimary = true;
  let showSecondary = true;
  let secondaryMetric = '1rm'; // '1rm' | 'volume' | 'reps'
  let tempoMetric = 'avg'; // 'avg' | 'total' | 'per_rep'
  let stepsRangeDays = 30; // 14 | 30 | 90 | 'all'
  let showStepsTrend = true;
  let showStepsRaw = true;
  let cleanExercisesWidgetsDrag = null;

  function isGeneralWalkName(name) {
    const clean = (name || '').trim();
    return /^(walks?|walking)$/i.test(clean) ||
      /^(pre[- ]?workout|post[- ]?workout|before[- ]?workout|after[- ]?workout|warm[- ]?up|cool[- ]?down)\s+walks?$/i.test(clean);
  }

  function buildCatalog(workouts, templates, draft, activities = []) {
    const map = new Map();
    const hiddenSet = new Set(Store.getHiddenExercises());
    const sortedAsc = [...workouts].sort(
      (a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0)
    );

    // Determine canonical Walk/Walks entry name (prefer user's routine/workout name if present, else 'Walks')
    let walkDisplayName = '';
    for (const sp of U.SPLIT_ORDER) {
      for (const item of (templates && templates[sp]) || []) {
        const nm = (item.name || '').trim();
        if (/^walks?$/i.test(nm) || /^walking$/i.test(nm)) {
          walkDisplayName = nm;
          break;
        }
      }
      if (walkDisplayName) break;
    }
    if (!walkDisplayName) {
      for (const wk of sortedAsc) {
        for (const ex of wk.exercises || []) {
          const nm = (ex.name || '').trim();
          if (/^walks?$/i.test(nm) || /^walking$/i.test(nm)) {
            walkDisplayName = nm;
            break;
          }
        }
        if (walkDisplayName) break;
      }
    }
    if (!walkDisplayName) walkDisplayName = 'Walks';
    const walkKey = walkDisplayName.toLowerCase();
    const isWalkHidden = hiddenSet.has(walkKey) || hiddenSet.has('walk') || hiddenSet.has('walks');

    // Collect combined daily walk logs (before/after workout walks + Daily walks & runs) keyed by date
    const walkDaysMap = new Map();
    let walkTemplateItem = null;
    const walkRoutineSplits = [];

    function pushWalkDaySets(date, split, setsToAdd, workoutNote = '') {
      if (!date || !setsToAdd.length) return;
      if (!walkDaysMap.has(date)) {
        walkDaysMap.set(date, {
          workoutId: `walk_day_${date}`,
          date,
          split: split || 'core',
          sets: [],
          workoutNote: workoutNote || ''
        });
      }
      const dayLog = walkDaysMap.get(date);
      for (const s of setsToAdd) dayLog.sets.push(s);
    }

    // 1. Saved workout history
    for (const wk of sortedAsc) {
      const exList = wk.exercises || [];
      const nonWalkIndices = [];
      exList.forEach((e, idx) => {
        if (!isGeneralWalkName(e.name)) nonWalkIndices.push(idx);
      });
      const firstLiftIdx = nonWalkIndices.length ? nonWalkIndices[0] : -1;
      const lastLiftIdx = nonWalkIndices.length ? nonWalkIndices[nonWalkIndices.length - 1] : -1;

      exList.forEach((ex, exIdx) => {
        const cleanName = (ex.name || '').trim();
        if (!cleanName) return;

        if (isGeneralWalkName(cleanName)) {
          if (isWalkHidden) return;
          let timingTag = '';
          if (firstLiftIdx >= 0 && exIdx < firstLiftIdx) timingTag = 'Before workout';
          else if (lastLiftIdx >= 0 && exIdx > lastLiftIdx) timingTag = 'After workout';
          else if (U.SPLIT_META[wk.split]) timingTag = `${U.SPLIT_META[wk.split].name} workout`;

          const taggedSets = (ex.sets || []).map(s => ({
            ...s,
            contextTag: timingTag
          }));
          pushWalkDaySets(wk.date, wk.split, taggedSets, wk.note || '');
          return;
        }

        const key = cleanName.toLowerCase();
        if (hiddenSet.has(key)) return;
        const exType = ex.type || 'strength';
        const exCat = resolveCategory(ex, cleanName, wk.split);
        if (!map.has(key)) {
          map.set(key, {
            key,
            name: cleanName,
            split: wk.split,
            category: exCat,
            type: exType,
            muscle: ex.muscle || '',
            inRoutine: false,
            routineSplits: [],
            templateItem: null,
            logs: []
          });
        }
        const entry = map.get(key);
        if (ex.category || CATEGORY_ORDER.includes(String(ex.muscle || '').trim().toLowerCase())) {
          entry.category = exCat;
        }
        if (ex.type === 'cardio') {
          entry.type = 'cardio';
          if (!ex.category) entry.category = 'cardio';
        }
        if (!entry.muscle && ex.muscle) entry.muscle = ex.muscle;
        entry.logs.push({
          workoutId: wk.id,
          date: wk.date,
          split: wk.split,
          sets: ex.sets || [],
          workoutNote: wk.note || ''
        });
      });
    }

    // 1b. Daily walks logged via Today's "Daily walks & runs" strip (state.activities)
    const walkActsAsc = [...(activities || [])]
      .filter(a => a && a.type === 'walk' && a.date)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    if (!isWalkHidden) {
      for (const a of walkActsAsc) {
        const dur = a.durationMin !== '' && a.durationMin !== null && a.durationMin !== undefined && Number(a.durationMin) > 0
          ? Number(a.durationMin)
          : '';
        const dist = a.distance !== '' && a.distance !== null && a.distance !== undefined && Number(a.distance) > 0
          ? Number(a.distance)
          : '';
        pushWalkDaySets(a.date, 'core', [{
          durationMin: dur,
          distance: dist,
          note: a.note || '',
          contextTag: 'Daily walk',
          done: true
        }]);
      }
    }

    // 2. All saved routine templates (authoritative for current category, type & custom routine exercises)
    for (const sp of U.SPLIT_ORDER) {
      for (const item of (templates && templates[sp]) || []) {
        const cleanName = (item.name || '').trim();
        if (!cleanName) continue;

        if (isGeneralWalkName(cleanName)) {
          if (!isWalkHidden) {
            if (!walkTemplateItem) walkTemplateItem = item;
            if (!walkRoutineSplits.includes(sp)) walkRoutineSplits.push(sp);
          }
          continue;
        }

        const key = cleanName.toLowerCase();
        if (hiddenSet.has(key)) continue;
        const itemType = item.type || 'strength';
        const itemCat = resolveCategory(item, cleanName, sp);
        if (!map.has(key)) {
          map.set(key, {
            key,
            name: cleanName,
            split: sp,
            category: itemCat,
            type: itemType,
            muscle: item.muscle || '',
            inRoutine: true,
            routineSplits: [sp],
            templateItem: item,
            logs: []
          });
        } else {
          const entry = map.get(key);
          entry.inRoutine = true;
          if (!entry.routineSplits.includes(sp)) entry.routineSplits.push(sp);
          entry.templateItem = item;
          entry.category = itemCat;
          entry.type = itemType;
          if (item.muscle) entry.muscle = item.muscle;
        }
      }
    }

    // 3. Any custom exercises in the current active workout draft on Today
    let walkInDraft = false;
    if (draft && Array.isArray(draft.exercises)) {
      const draftSplit = U.SPLIT_ORDER.includes(draft.split) ? draft.split : 'push';
      for (const ex of draft.exercises) {
        const cleanName = (ex.name || '').trim();
        if (!cleanName) continue;
        if (isGeneralWalkName(cleanName)) {
          if (!isWalkHidden) walkInDraft = true;
          continue;
        }
        const key = cleanName.toLowerCase();
        if (hiddenSet.has(key)) continue;
        if (!map.has(key)) {
          const exType = ex.type || 'strength';
          map.set(key, {
            key,
            name: cleanName,
            split: draftSplit,
            category: resolveCategory(ex, cleanName, draftSplit),
            type: exType,
            muscle: ex.muscle || '',
            inRoutine: false,
            routineSplits: [],
            templateItem: null,
            logs: []
          });
        }
      }
    }

    // Register the unified Walk/Walks entry if present in routines, workouts, daily walks, or draft
    if (!isWalkHidden && (walkDaysMap.size > 0 || walkTemplateItem || walkInDraft)) {
      const walkLogsAsc = [...walkDaysMap.values()].sort((a, b) => a.date.localeCompare(b.date));
      map.set(walkKey, {
        key: walkKey,
        name: walkDisplayName,
        split: walkRoutineSplits[0] || 'core',
        category: 'cardio',
        type: 'cardio',
        muscle: 'Cardio',
        isUnifiedWalk: true,
        inRoutine: walkRoutineSplits.length > 0,
        routineSplits: walkRoutineSplits,
        templateItem: walkTemplateItem,
        logs: walkLogsAsc
      });
    }

    return [...map.values()];
  }

  function getSetSeconds(exType, s) {
    if (Number(s.setSec) > 0) return Number(s.setSec);
    if (exType === 'timed' && Number(s.durationSec) > 0) return Number(s.durationSec);
    return 0;
  }

  function analyzeLog(log, exType) {
    const allSets = log.sets || [];
    const doneSets = allSets.filter(s => s.done !== false);
    const skippedCount = allSets.length - doneSets.length;
    const timedSecs = doneSets.map(s => getSetSeconds(exType, s)).filter(v => v > 0);
    const avgSetSec = timedSecs.length
      ? U.round1(timedSecs.reduce((a, b) => a + b, 0) / timedSecs.length)
      : null;
    const totalSetSec = timedSecs.reduce((a, b) => a + b, 0);

    if (exType === 'cardio') {
      const hasMin = doneSets.some(s => (Number(s.durationMin) || 0) > 0);
      const hasDist = doneSets.some(s => (Number(s.distance) || 0) > 0);
      const totalMin = U.round1(doneSets.reduce((a, s) => a + (Number(s.durationMin) || 0), 0));
      const totalDist = U.round1(doneSets.reduce((a, s) => a + (Number(s.distance) || 0), 0));
      return {
        ...log,
        allSets,
        doneSets,
        skippedCount,
        totalMin: hasMin ? totalMin : null,
        totalDist: hasDist ? totalDist : null,
        score: hasMin ? totalMin * 1000 + (hasDist ? totalDist : 0) : (hasDist ? totalDist : doneSets.length),
        avgSetSec,
        totalSetSec,
        timedSecs
      };
    }

    if (exType === 'timed') {
      const holds = doneSets.map(s => Number(s.durationSec) || 0);
      const bestSec = holds.length ? Math.max(...holds) : 0;
      const totalSec = holds.reduce((a, b) => a + b, 0);
      const avgSec = holds.length ? U.round1(totalSec / holds.length) : 0;
      return {
        ...log,
        allSets,
        doneSets,
        skippedCount,
        bestSec,
        totalSec,
        avgSec,
        score: bestSec,
        avgSetSec,
        totalSetSec,
        timedSecs
      };
    }

    // Strength (weighted or bodyweight)
    const totalReps = doneSets.reduce((a, s) => a + (Number(s.reps) || 0), 0);
    const avgReps = doneSets.length ? U.round1(totalReps / doneSets.length) : 0;
    const weightedSets = doneSets.filter(s => (Number(s.weight) || 0) > 0);
    const hasWeight = weightedSets.length > 0;
    const volume = Math.round(
      doneSets.reduce((a, s) => a + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0)
    );
    const avgWeight = doneSets.length
      ? U.round1(doneSets.reduce((a, s) => a + (Number(s.weight) || 0), 0) / doneSets.length)
      : 0;

    // Top set: highest weight, tie-break by highest reps
    let topSet = doneSets[0] || null;
    for (const s of doneSets) {
      const sw = Number(s.weight) || 0;
      const tw = Number(topSet.weight) || 0;
      const sr = Number(s.reps) || 0;
      const tr = Number(topSet.reps) || 0;
      if (sw > tw || (sw === tw && sr > tr)) topSet = s;
    }

    // Best est. 1RM set
    let bestRm = 0;
    let bestRmSet = topSet;
    for (const s of doneSets) {
      const w = Number(s.weight) || 0;
      const r = Number(s.reps) || 0;
      const rm = w > 0 ? U.estimate1RM(w, r) : r;
      if (rm > bestRm) {
        bestRm = rm;
        bestRmSet = s;
      }
    }

    const bestReps = doneSets.length ? Math.max(...doneSets.map(s => Number(s.reps) || 0)) : 0;

    return {
      ...log,
      allSets,
      doneSets,
      skippedCount,
      hasWeight,
      topWeight: topSet ? U.roundHalf(Number(topSet.weight) || 0) : 0,
      topReps: topSet ? (Number(topSet.reps) || 0) : 0,
      topSet,
      avgWeight,
      avgReps,
      bestReps,
      totalReps,
      volume,
      bestRm: U.round1(bestRm),
      bestRmSet,
      score: bestRm,
      avgSetSec,
      totalSetSec,
      timedSecs
    };
  }

  function buildProgressionCue(ex, completed, isWeighted, unit, dUnit) {
    if (!completed.length) return '';
    const last = completed[completed.length - 1];
    const first = completed[0];
    if (completed.length === 1) {
      return `Baseline logged on ${U.formatDateShort(last.date)}. Log one more session to unlock progression trends and overload guidance.`;
    }
    if (ex.type === 'cardio') {
      const hasAnyMin = completed.some(l => l.totalMin !== null);
      const hasAnyDist = completed.some(l => l.totalDist !== null);
      const latestBits = [];
      if (last.totalMin !== null) latestBits.push(`${last.totalMin} min`);
      if (last.totalDist !== null) latestBits.push(`${last.totalDist} ${dUnit}`);
      const latestStr = latestBits.length ? ` Latest: ${latestBits.join(' · ')}.` : '';
      if (hasAnyMin && last.totalMin !== null && first.totalMin !== null) {
        const diffMin = U.round1(last.totalMin - first.totalMin);
        if (diffMin > 0) return `Session time is up +${diffMin} min since ${U.formatDateShort(first.date)}.${latestStr}`;
      } else if (hasAnyDist && last.totalDist !== null && first.totalDist !== null) {
        const diffDist = U.round1(last.totalDist - first.totalDist);
        if (diffDist > 0) return `Distance is up +${diffDist} ${dUnit} since ${U.formatDateShort(first.date)}.${latestStr}`;
      }
      return `Consistent conditioning across ${completed.length} sessions.${latestStr}`;
    }
    if (ex.type === 'timed') {
      const diffSec = Math.round(last.bestSec - first.bestSec);
      return diffSec > 0
        ? `Best hold improved by +${diffSec}s since ${U.formatDateShort(first.date)} (${first.bestSec}s → ${last.bestSec}s).`
        : `Holding steady around ${last.bestSec}s across ${completed.length} sessions — try adding 5s on set 1 next time.`;
    }
    if (!isWeighted) {
      const diffReps = last.totalReps - first.totalReps;
      return diffReps > 0
        ? `Total reps climbed from ${first.totalReps} to ${last.totalReps} (+${diffReps}) since ${U.formatDateShort(first.date)}.`
        : `Logged ${last.totalReps} total reps on ${U.formatDateShort(last.date)} (best set: ${last.bestReps} reps). Try adding 1 rep to your final set next time.`;
    }

    const wDelta = U.round1(last.topWeight - first.topWeight);
    const prev = completed[completed.length - 2];
    const step = unit === 'kg' ? '1.25–2.5 kg' : '2.5–5 lbs';
    const hitAllLast = last.skippedCount === 0 && last.doneSets.length >= 2;
    const uniformLast = hitAllLast && last.doneSets.every(s => (Number(s.reps) || 0) >= last.topReps && (Number(s.weight) || 0) === (Number(last.topSet.weight) || 0));

    if (prev && last.topWeight === prev.topWeight && last.topReps >= prev.topReps && uniformLast) {
      return `Hit all ${last.doneSets.length} sets at ${U.fmtLift(last.topWeight)} ${unit} × ${last.topReps} on ${U.formatDateShort(last.date)} — solid spot to try +${step} or +1 rep next ${U.SPLIT_META[ex.split].name} day.`;
    }
    if (wDelta > 0) {
      const perSess = U.round1(wDelta / (completed.length - 1));
      return `Top weight is up +${U.fmtLift(wDelta)} ${unit} since ${U.formatDateShort(first.date)} (~+${perSess} ${unit}/session avg). Latest top set: ${U.fmtLift(last.topWeight)} ${unit} × ${last.topReps}.`;
    }
    if (last.bestRm > first.bestRm) {
      const rmDiff = Math.round(last.bestRm - first.bestRm);
      return `Estimated 1RM is up +${rmDiff} ${unit} since ${U.formatDateShort(first.date)} through extra reps at ${U.fmtLift(last.topWeight)} ${unit}.`;
    }
    return `Latest top set: ${U.fmtLift(last.topWeight)} ${unit} × ${last.topReps} on ${U.formatDateShort(last.date)} (${last.doneSets.length}/${last.allSets.length} sets completed).`;
  }

  function renderRoutineTargetNote(item, unit, dUnit) {
    if (!item) return '';
    const t = item.type || 'strength';
    if (t === 'cardio') {
      const bits = [];
      if (Number(item.defaultMin) > 0) bits.push(`${item.defaultMin} min`);
      if (Number(item.defaultDist) > 0) bits.push(`${U.round1(Number(item.defaultDist))} ${dUnit}`);
      if (item.defaultNote) bits.push(item.defaultNote);
      return bits.length ? `Routine target: ${bits.join(' · ')}` : 'Routine target: open cardio';
    }
    if (t === 'timed') {
      return `Routine target: ${item.defaultSets ?? 3} sets × ${item.defaultSec ?? 60}s`;
    }
    const w = Number(item.defaultWeight) || 0;
    return `Routine target: ${item.defaultSets ?? 3} × ${item.defaultReps ?? 10} ${w > 0 ? `@ ${U.fmtLift(w)} ${unit}` : '(bodyweight)'}`;
  }

  function render(mount, app, params = {}) {
    const state = Store.getState();
    const { workouts, templates, settings } = state;
    const activities = state.activities || [];
    const unit = settings.unit;
    const dUnit = U.distUnit(unit);
    const today = U.todayKey();

    const fullCatalog = buildCatalog(workouts, templates, Store.getDraft(), activities);
    const hiddenExercises = Store.getHiddenExercises();

    if (params && params.name) {
      const want = params.name.trim().toLowerCase();
      const hit = fullCatalog.find(c => c.key === want);
      if (hit) {
        selectedKey = hit.key;
        splitFilter = 'all';
      }
      history.replaceState(null, '', '#/exercises');
    }

    const filteredCatalog = splitFilter === 'all'
      ? fullCatalog
      : fullCatalog.filter(c => c.category === splitFilter);

    if (!selectedKey || !filteredCatalog.find(c => c.key === selectedKey)) {
      const bench = filteredCatalog.find(c => c.key === 'barbell bench press' && c.logs.length > 0);
      const firstLogged = filteredCatalog.find(c => c.logs.length > 0);
      selectedKey = bench ? bench.key : (firstLogged ? firstLogged.key : (filteredCatalog[0] ? filteredCatalog[0].key : ''));
    }

    const currentEx = filteredCatalog.find(c => c.key === selectedKey) || null;
    const isCardioCat = Boolean(currentEx && currentEx.category === 'cardio');
    const meta = currentEx
      ? (isCardioCat ? U.SPLIT_META.core : (U.SPLIT_META[currentEx.category] || U.SPLIT_META[currentEx.split] || U.SPLIT_META.push))
      : null;
    const secondaryColor = currentEx && (currentEx.category === 'core' || isCardioCat) ? 'var(--accent)' : 'var(--olive)';

    // Analyze all logs + range-filtered logs
    const allAnalyzed = currentEx ? currentEx.logs.map(l => analyzeLog(l, currentEx.type)) : [];
    const cutoff = rangeDays === 'all' ? null : U.addDays(today, -(rangeDays - 1));
    const rangeAnalyzed = cutoff ? allAnalyzed.filter(l => l.date >= cutoff) : allAnalyzed;
    const completedAll = allAnalyzed.filter(l => l.doneSets.length > 0);
    const completed = rangeAnalyzed.filter(l => l.doneSets.length > 0);

    const isWeighted = Boolean(
      currentEx && currentEx.type === 'strength' && completedAll.some(l => l.hasWeight)
    );

    // Frequency (avg days between completed sessions)
    let freqText = '';
    if (completedAll.length >= 2) {
      const span = U.diffDays(completedAll[0].date, completedAll[completedAll.length - 1].date);
      const avgGap = Math.max(1, Math.round(span / (completedAll.length - 1)));
      freqText = `Every ~${avgGap} ${avgGap === 1 ? 'day' : 'days'}`;
    }

    // All-time PR log (for highlighting PR badge in table)
    let bestAllLog = null;
    for (const l of completedAll) {
      if (!bestAllLog || l.score >= bestAllLog.score) bestAllLog = l;
    }

    // Completion stats in active range
    const plannedSetsRange = rangeAnalyzed.reduce((s, l) => s + l.allSets.length, 0);
    const doneSetsRange = rangeAnalyzed.reduce((s, l) => s + l.doneSets.length, 0);
    const skippedSetsRange = plannedSetsRange - doneSetsRange;
    const completionPct = plannedSetsRange > 0 ? Math.round((doneSetsRange / plannedSetsRange) * 100) : null;

    // Build dual-series hero chart points
    let heroTitle = 'Weight & reps over time';
    let primaryLabel = 'Top weight';
    let primaryUnit = unit;
    let secondaryLabel = 'Top-set reps';
    let secondaryUnit = 'reps';
    let dualPoints = [];
    let deltaBadgesHtml = '';

    if (currentEx && completed.length) {
      if (currentEx.type === 'cardio') {
        const minLogs = completed.filter(l => l.totalMin !== null);
        const distLogs = completed.filter(l => l.totalDist !== null);
        if (minLogs.length) {
          heroTitle = distLogs.length ? 'Duration & distance over time' : 'Duration over time';
          primaryLabel = 'Duration';
          primaryUnit = 'min';
          secondaryLabel = 'Distance';
          secondaryUnit = dUnit;
          dualPoints = completed.map(l => ({
            date: l.date,
            primary: l.totalMin !== null ? l.totalMin : 0,
            secondary: l.totalDist,
            tooltipRows: [
              ...(l.totalMin !== null ? [{ label: 'Duration', value: `${l.totalMin} min`, bold: true }] : []),
              ...(l.totalDist !== null ? [{ label: 'Distance', value: `${l.totalDist} ${dUnit}`, bold: true }] : []),
              ...(l.avgSetSec ? [{ label: 'Timed', value: U.formatSetTime(Math.round(l.totalSetSec)) }] : [])
            ],
            note: [l.doneSets.map(s => s.note).filter(Boolean).join(', '), l.skippedCount > 0 ? `${l.skippedCount} skipped` : ''].filter(Boolean).join(' · ')
          }));
          if (minLogs.length >= 2) {
            const dm = U.round1(minLogs[minLogs.length - 1].totalMin - minLogs[0].totalMin);
            deltaBadgesHtml = `<span class="badge ${dm >= 0 ? 'badge-olive' : 'badge-neutral'} tabular">${U.fmtSigned(dm, 'min', Number.isInteger(dm) ? 0 : 1)}</span>`;
          }
        } else if (distLogs.length) {
          heroTitle = 'Distance over time';
          primaryLabel = 'Distance';
          primaryUnit = dUnit;
          secondaryLabel = 'Sets';
          secondaryUnit = 'sets';
          dualPoints = completed.map(l => ({
            date: l.date,
            primary: l.totalDist !== null ? l.totalDist : 0,
            secondary: null,
            tooltipRows: [
              ...(l.totalDist !== null ? [{ label: 'Distance', value: `${l.totalDist} ${dUnit}`, bold: true }] : []),
              { label: 'Sets', value: `${l.doneSets.length}` },
              ...(l.avgSetSec ? [{ label: 'Timed', value: U.formatSetTime(Math.round(l.totalSetSec)) }] : [])
            ],
            note: [l.doneSets.map(s => s.note).filter(Boolean).join(', '), l.skippedCount > 0 ? `${l.skippedCount} skipped` : ''].filter(Boolean).join(' · ')
          }));
          if (distLogs.length >= 2) {
            const dd = U.round1(distLogs[distLogs.length - 1].totalDist - distLogs[0].totalDist);
            deltaBadgesHtml = `<span class="badge ${dd >= 0 ? 'badge-olive' : 'badge-neutral'} tabular">${U.fmtSigned(dd, dUnit, Number.isInteger(dd) ? 0 : 1)}</span>`;
          }
        } else {
          heroTitle = 'Completed sessions over time';
          primaryLabel = 'Sets completed';
          primaryUnit = 'sets';
          secondaryLabel = '';
          secondaryUnit = '';
          dualPoints = completed.map(l => ({
            date: l.date,
            primary: l.doneSets.length,
            secondary: null,
            tooltipRows: [
              { label: 'Completed', value: `${l.doneSets.length} ${l.doneSets.length === 1 ? 'set' : 'sets'}`, bold: true },
              ...(l.avgSetSec ? [{ label: 'Timed', value: U.formatSetTime(Math.round(l.totalSetSec)) }] : [])
            ],
            note: [l.doneSets.map(s => s.note).filter(Boolean).join(', '), l.skippedCount > 0 ? `${l.skippedCount} skipped` : ''].filter(Boolean).join(' · ')
          }));
        }
      } else if (currentEx.type === 'timed') {
        heroTitle = 'Hold duration over time';
        primaryLabel = 'Best hold';
        primaryUnit = 'sec';
        secondaryLabel = 'Total hold';
        secondaryUnit = 'sec';
        dualPoints = completed.map(l => ({
          date: l.date,
          primary: l.bestSec,
          secondary: l.totalSec,
          tooltipRows: [
            { label: 'Best hold', value: `${l.bestSec} sec`, bold: true },
            { label: 'Total hold', value: `${l.totalSec} sec` },
            { label: 'Sets', value: l.doneSets.map(s => `${s.durationSec || 0}s`).join(', ') }
          ],
          note: l.skippedCount > 0 ? `${l.skippedCount} ${l.skippedCount === 1 ? 'set' : 'sets'} skipped` : ''
        }));
        if (completed.length >= 2) {
          const ds = Math.round(completed[completed.length - 1].bestSec - completed[0].bestSec);
          deltaBadgesHtml = `<span class="badge ${ds >= 0 ? 'badge-olive' : 'badge-neutral'} tabular">${U.fmtSigned(ds, 'sec', 0)} best hold</span>`;
        }
      } else if (!isWeighted) {
        heroTitle = 'Reps over time';
        primaryLabel = 'Best set';
        primaryUnit = 'reps';
        secondaryLabel = 'Total reps';
        secondaryUnit = 'reps';
        dualPoints = completed.map(l => ({
          date: l.date,
          primary: l.bestReps,
          secondary: l.totalReps,
          tooltipRows: [
            { label: 'Best set', value: `${l.bestReps} reps`, bold: true },
            { label: 'Total reps', value: `${l.totalReps} reps`, bold: true },
            { label: 'Sets', value: l.doneSets.map(s => s.reps || 0).join(', ') },
            ...(l.avgSetSec ? [{ label: 'Avg set time', value: U.formatSetTime(Math.round(l.avgSetSec)) }] : [])
          ],
          note: l.skippedCount > 0 ? `${l.skippedCount} ${l.skippedCount === 1 ? 'set' : 'sets'} skipped` : ''
        }));
        if (completed.length >= 2) {
          const dr = completed[completed.length - 1].totalReps - completed[0].totalReps;
          deltaBadgesHtml = `<span class="badge ${dr >= 0 ? 'badge-olive' : 'badge-neutral'} tabular">${U.fmtSigned(dr, 'reps', 0)} total</span>`;
        }
      } else {
        heroTitle = 'Weight & reps over time';
        if (dualMode === 'avg') {
          primaryLabel = 'Avg weight';
          secondaryLabel = 'Avg reps / set';
        } else if (dualMode === 'total_reps') {
          primaryLabel = 'Top weight';
          secondaryLabel = 'Total reps';
        } else {
          primaryLabel = 'Top weight';
          secondaryLabel = 'Top-set reps';
        }
        primaryUnit = unit;
        secondaryUnit = 'reps';

        dualPoints = completed.map(l => {
          const pVal = dualMode === 'avg' ? l.avgWeight : l.topWeight;
          const sVal = dualMode === 'avg' ? l.avgReps : (dualMode === 'total_reps' ? l.totalReps : l.topReps);
          const setSummary = l.doneSets.map(s => `${Number(s.weight) > 0 ? U.fmtLift(s.weight) : 'BW'}×${s.reps || 0}`).join(', ');
          return {
            date: l.date,
            primary: pVal,
            secondary: sVal,
            tooltipRows: [
              { label: 'Top set', value: `${U.fmtLift(l.topWeight)} ${unit} × ${l.topReps}`, bold: true },
              ...(dualMode === 'avg' ? [{ label: 'Avg / set', value: `${U.fmtLift(l.avgWeight)} ${unit} × ${l.avgReps}` }] : []),
              { label: 'Est. 1RM', value: `${Math.round(l.bestRm)} ${unit}` },
              { label: 'Total reps', value: `${l.totalReps} (${l.doneSets.length} ${l.doneSets.length === 1 ? 'set' : 'sets'})` },
              { label: 'Volume', value: `${U.fmtNumber(l.volume)} ${unit}` },
              ...(l.avgSetSec ? [{ label: 'Avg set time', value: U.formatSetTime(Math.round(l.avgSetSec)) }] : [])
            ],
            note: `${setSummary}${l.skippedCount > 0 ? ` · ${l.skippedCount} skipped` : ''}`
          };
        });

        if (completed.length >= 2) {
          const f = completed[0];
          const la = completed[completed.length - 1];
          const dw = U.round1((dualMode === 'avg' ? la.avgWeight : la.topWeight) - (dualMode === 'avg' ? f.avgWeight : f.topWeight));
          const dr = U.round1((dualMode === 'avg' ? la.avgReps : (dualMode === 'total_reps' ? la.totalReps : la.topReps)) - (dualMode === 'avg' ? f.avgReps : (dualMode === 'total_reps' ? f.totalReps : f.topReps)));
          deltaBadgesHtml = `
            <span class="badge ${dw >= 0 ? 'badge-olive' : 'badge-neutral'} tabular">${U.fmtSigned(dw, unit, Number.isInteger(dw) ? 0 : 1)}</span>
            <span class="badge ${dr > 0 ? 'badge-olive' : 'badge-neutral'} tabular">${U.fmtSigned(dr, 'reps', Number.isInteger(dr) ? 0 : 1)}</span>
          `;
        }
      }
    }

    // Secondary chart 1: Overload / Volume
    let secPoints = [];
    let secLabel = 'Est. 1RM';
    let secUnit = unit;
    if (currentEx && completed.length) {
      if (currentEx.type === 'strength' && isWeighted) {
        if (secondaryMetric === 'volume') {
          secLabel = 'Session volume';
          secUnit = unit;
          secPoints = completed.map(l => ({
            date: l.date,
            value: l.volume,
            detail: `${l.doneSets.length} sets · ${l.totalReps} total reps`
          }));
        } else if (secondaryMetric === 'reps') {
          secLabel = 'Total reps';
          secUnit = 'reps';
          secPoints = completed.map(l => ({
            date: l.date,
            value: l.totalReps,
            detail: `Avg ${l.avgReps} reps/set (${l.doneSets.map(s => s.reps || 0).join(', ')})`
          }));
        } else {
          secLabel = 'Est. 1RM';
          secUnit = unit;
          secPoints = completed.map(l => ({
            date: l.date,
            value: l.bestRm,
            detail: l.bestRmSet ? `From ${U.fmtLift(l.bestRmSet.weight)} ${unit} × ${l.bestRmSet.reps}` : ''
          }));
        }
      } else if (currentEx.type === 'strength') {
        secLabel = 'Total reps';
        secUnit = 'reps';
        secPoints = completed.map(l => ({
          date: l.date,
          value: l.totalReps,
          detail: `${l.doneSets.length} sets (${l.doneSets.map(s => s.reps || 0).join(', ')})`
        }));
      } else if (currentEx.type === 'timed') {
        secLabel = 'Total hold';
        secUnit = 'sec';
        secPoints = completed.map(l => ({
          date: l.date,
          value: l.totalSec,
          detail: `Avg ${l.avgSec}s across ${l.doneSets.length} sets`
        }));
      } else {
        const minLogs = completed.filter(l => l.totalMin !== null);
        const distLogs = completed.filter(l => l.totalDist !== null);
        if (distLogs.length && !minLogs.length) {
          secLabel = 'Distance';
          secUnit = dUnit;
          secPoints = distLogs.map(l => ({
            date: l.date,
            value: l.totalDist,
            detail: l.doneSets.map(s => s.note).filter(Boolean).join(', ')
          }));
        } else if (minLogs.length) {
          secLabel = 'Duration';
          secUnit = 'min';
          secPoints = minLogs.map(l => ({
            date: l.date,
            value: l.totalMin,
            detail: l.totalDist !== null ? `${l.totalDist} ${dUnit}` : ''
          }));
        } else {
          secLabel = 'Completed sets';
          secUnit = 'sets';
          secPoints = completed.map(l => ({
            date: l.date,
            value: l.doneSets.length,
            detail: l.doneSets.map(s => s.note).filter(Boolean).join(', ')
          }));
        }
      }
    }

    // Secondary chart 2: Set duration / tempo
    const timedLogs = completed.filter(l => l.timedSecs.length > 0);
    const canPerRep = Boolean(
      currentEx && currentEx.type === 'strength' &&
      timedLogs.some(l => l.doneSets.some(s => getSetSeconds(currentEx.type, s) > 0 && (Number(s.reps) || 0) > 0))
    );
    if (!canPerRep && tempoMetric === 'per_rep') tempoMetric = 'avg';

    let tempoPoints = [];
    let tempoLabel = 'Avg / set';
    let tempoUnit = 'sec';
    let tempoAvgAll = null;
    if (timedLogs.length) {
      let sumSec = 0;
      let sumCnt = 0;
      tempoPoints = timedLogs.map(l => {
        sumSec += l.totalSetSec;
        sumCnt += l.timedSecs.length;
        const listStr = l.timedSecs.map(v => U.formatSetTime(v)).join(', ');
        if (tempoMetric === 'total') {
          tempoLabel = 'Total time';
          tempoUnit = 'sec';
          return { date: l.date, value: Math.round(l.totalSetSec), detail: `${l.timedSecs.length} timed: ${listStr}` };
        }
        if (tempoMetric === 'per_rep' && canPerRep) {
          tempoLabel = 'Sec / rep';
          tempoUnit = 's/rep';
          let rSec = 0;
          let rCnt = 0;
          for (const s of l.doneSets) {
            const sec = getSetSeconds(currentEx.type, s);
            const reps = Number(s.reps) || 0;
            if (sec > 0 && reps > 0) { rSec += sec; rCnt += reps; }
          }
          return {
            date: l.date,
            value: rCnt > 0 ? U.round1(rSec / rCnt) : 0,
            detail: `${rCnt} reps (${listStr})`
          };
        }
        tempoLabel = 'Avg / set';
        tempoUnit = 'sec';
        return { date: l.date, value: l.avgSetSec, detail: `Sets: ${listStr}` };
      });
      if (sumCnt > 0) tempoAvgAll = Math.round(sumSec / sumCnt);
    }

    // 4 Stat cards values
    let kpis = [];
    if (currentEx && completed.length) {
      if (currentEx.type === 'cardio') {
        const minLogs = completed.filter(l => l.totalMin !== null);
        const distLogs = completed.filter(l => l.totalDist !== null);
        const bestMin = minLogs.length ? Math.max(...minLogs.map(l => l.totalMin)) : null;
        const bestMinLog = bestMin !== null ? minLogs.find(l => l.totalMin === bestMin) : null;
        const sumMin = U.round1(minLogs.reduce((a, l) => a + l.totalMin, 0));
        const bestDist = distLogs.length ? Math.max(...distLogs.map(l => l.totalDist)) : null;
        const bestDistLog = bestDist !== null ? distLogs.find(l => l.totalDist === bestDist) : null;
        const sumDist = U.round1(distLogs.reduce((a, l) => a + l.totalDist, 0));
        if (minLogs.length) {
          kpis = [
            { label: 'Longest session', val: `${bestMin}`, unit: 'min', meta: bestMinLog ? U.formatDateShort(bestMinLog.date) : '—' },
            { label: 'Total time', val: `${sumMin}`, unit: 'min', meta: `~${Math.round(sumMin / minLogs.length)} min avg` },
            { label: distLogs.length ? 'Total distance' : 'Sessions', val: distLogs.length ? `${sumDist}` : `${completed.length}`, unit: distLogs.length ? dUnit : '', meta: distLogs.length ? `${U.round1(sumDist / distLogs.length)} ${dUnit} avg` : (freqText || 'Completed') },
            { label: 'Set completion', val: completionPct !== null ? `${completionPct}%` : '—', unit: '', meta: skippedSetsRange > 0 ? `${doneSetsRange}/${plannedSetsRange} · ${skippedSetsRange} skipped` : `${doneSetsRange}/${plannedSetsRange} completed` }
          ];
        } else if (distLogs.length) {
          kpis = [
            { label: 'Longest distance', val: `${bestDist}`, unit: dUnit, meta: bestDistLog ? U.formatDateShort(bestDistLog.date) : '—' },
            { label: 'Total distance', val: `${sumDist}`, unit: dUnit, meta: `${U.round1(sumDist / distLogs.length)} ${dUnit} avg` },
            { label: 'Sessions logged', val: `${completed.length}`, unit: '', meta: freqText || `${doneSetsRange} completed ${doneSetsRange === 1 ? 'set' : 'sets'}` },
            { label: 'Set completion', val: completionPct !== null ? `${completionPct}%` : '—', unit: '', meta: skippedSetsRange > 0 ? `${doneSetsRange}/${plannedSetsRange} · ${skippedSetsRange} skipped` : `${doneSetsRange}/${plannedSetsRange} completed` }
          ];
        } else {
          kpis = [
            { label: 'Sessions logged', val: `${completed.length}`, unit: '', meta: freqText || 'Open cardio' },
            { label: 'Completed sets', val: `${doneSetsRange}`, unit: '', meta: 'Time/distance optional' },
            { label: 'Timed avg', val: tempoAvgAll !== null ? U.formatSetTime(tempoAvgAll) : '—', unit: '', meta: tempoAvgAll !== null ? 'From mini set timer' : 'Tap ▶ during workout' },
            { label: 'Set completion', val: completionPct !== null ? `${completionPct}%` : '—', unit: '', meta: skippedSetsRange > 0 ? `${doneSetsRange}/${plannedSetsRange} · ${skippedSetsRange} skipped` : `${doneSetsRange}/${plannedSetsRange} completed` }
          ];
        }
      } else if (currentEx.type === 'timed') {
        const bestSec = Math.max(...completed.map(l => l.bestSec));
        const bestLog = completed.find(l => l.bestSec === bestSec);
        const sumSec = completed.reduce((a, l) => a + l.totalSec, 0);
        const avgHold = Math.round(sumSec / Math.max(1, doneSetsRange));
        kpis = [
          { label: 'Longest hold', val: `${bestSec}`, unit: 'sec', meta: bestLog ? `Best · ${U.formatDateShort(bestLog.date)}` : '—' },
          { label: 'Average hold', val: `${avgHold}`, unit: 'sec', meta: `Across ${doneSetsRange} sets` },
          { label: 'Total hold time', val: U.formatSetTime(sumSec), unit: '', meta: `${completed.length} ${completed.length === 1 ? 'session' : 'sessions'}` },
          { label: 'Set completion', val: completionPct !== null ? `${completionPct}%` : '—', unit: '', meta: skippedSetsRange > 0 ? `${doneSetsRange}/${plannedSetsRange} · ${skippedSetsRange} skipped` : `${doneSetsRange}/${plannedSetsRange} completed` }
        ];
      } else if (!isWeighted) {
        const bestSetReps = Math.max(...completed.map(l => l.bestReps));
        const bestSetLog = completed.find(l => l.bestReps === bestSetReps);
        const bestSessReps = Math.max(...completed.map(l => l.totalReps));
        const sumReps = completed.reduce((a, l) => a + l.totalReps, 0);
        kpis = [
          { label: 'Best single set', val: `${bestSetReps}`, unit: 'reps', meta: bestSetLog ? `Bodyweight · ${U.formatDateShort(bestSetLog.date)}` : '—' },
          { label: 'Best session', val: `${bestSessReps}`, unit: 'reps', meta: `Avg ${Math.round(sumReps / completed.length)} reps/session` },
          { label: 'Total reps', val: U.fmtNumber(sumReps), unit: 'reps', meta: `${doneSetsRange} completed sets` },
          { label: 'Set completion', val: completionPct !== null ? `${completionPct}%` : '—', unit: '', meta: skippedSetsRange > 0 ? `${doneSetsRange}/${plannedSetsRange} · ${skippedSetsRange} skipped` : `${doneSetsRange}/${plannedSetsRange} completed` }
        ];
      } else {
        let heaviestLog = completed[0];
        for (const l of completed) {
          if (l.topWeight > heaviestLog.topWeight || (l.topWeight === heaviestLog.topWeight && l.topReps >= heaviestLog.topReps)) {
            heaviestLog = l;
          }
        }
        let maxRmLog = completed[0];
        for (const l of completed) {
          if (l.bestRm >= maxRmLog.bestRm) maxRmLog = l;
        }
        const rmDelta = completed.length >= 2 ? Math.round(completed[completed.length - 1].bestRm - completed[0].bestRm) : null;
        const totalVol = completed.reduce((a, l) => a + l.volume, 0);
        const avgVol = Math.round(totalVol / completed.length);
        const totalReps = completed.reduce((a, l) => a + l.totalReps, 0);
        kpis = [
          {
            label: 'Heaviest set',
            val: `${U.fmtLift(heaviestLog.topWeight)}`,
            unit: `${unit} × ${heaviestLog.topReps}`,
            meta: `Logged ${U.formatDateShort(heaviestLog.date)} · ${U.fmtNumber(totalReps)} total reps`
          },
          {
            label: 'Est. 1-rep max',
            val: `${Math.round(maxRmLog.bestRm)}`,
            unit: unit,
            meta: rmDelta !== null ? `${U.fmtSigned(rmDelta, unit, 0)} since ${U.formatDateShort(completed[0].date)}` : `Peak on ${U.formatDateShort(maxRmLog.date)}`
          },
          {
            label: 'Avg volume / session',
            val: avgVol >= 10000 ? `${(avgVol / 1000).toFixed(1)}k` : U.fmtNumber(avgVol),
            unit: unit,
            meta: `${totalVol >= 1000 ? `${(totalVol / 1000).toFixed(1)}k` : U.fmtNumber(totalVol)} ${unit} total`
          },
          {
            label: 'Set completion',
            val: completionPct !== null ? `${completionPct}%` : '—',
            unit: '',
            meta: skippedSetsRange > 0
              ? `${doneSetsRange}/${plannedSetsRange} sets · ${skippedSetsRange} skipped`
              : `${doneSetsRange}/${plannedSetsRange} sets done${freqText ? ` · ${freqText}` : ''}`
          }
        ];
      }
    }

    const cueText = currentEx ? buildProgressionCue(currentEx, completed, isWeighted, unit, dUnit) : '';
    const tableRows = [...rangeAnalyzed].reverse();

    // Daily steps trend series & range stats
    const stepsSeries = U.computeStepsTrendSeries(state.steps || []);
    const stepsRangeSeries = stepsRangeDays === 'all'
      ? stepsSeries
      : stepsSeries.filter(e => e.date >= U.addDays(today, -(stepsRangeDays - 1)));
    const stepsPool = stepsRangeSeries.length ? stepsRangeSeries : stepsSeries;
    const stepsAvg = stepsPool.length
      ? Math.round(stepsPool.reduce((s, e) => s + e.steps, 0) / stepsPool.length)
      : null;
    const stepsTotal = stepsPool.reduce((s, e) => s + e.steps, 0);
    const stepsHigh = stepsPool.length ? stepsPool.reduce((a, b) => (b.steps > a.steps ? b : a)) : null;
    const stepsLow = stepsPool.length ? stepsPool.reduce((a, b) => (b.steps < a.steps ? b : a)) : null;
    const latestStep = stepsSeries.length ? stepsSeries[stepsSeries.length - 1] : null;

    mount.innerHTML = `
      <div class="page-view stack-md">
        <header class="page-header">
          <div>
            <div class="page-eyebrow">Single-exercise insights</div>
            <h1 class="page-title">Exercise <em>stats</em></h1>
            <p class="page-subtitle">Pick any exercise to track its weight, reps, volume, and history over time.</p>
          </div>
          <div class="page-actions">
            <div class="segmented" role="group" aria-label="Time range">
              ${[
                { k: 30, lbl: '30D' },
                { k: 90, lbl: '90D' },
                { k: 'all', lbl: 'All time' }
              ].map(opt => `
                <button type="button" class="${rangeDays === opt.k ? 'is-active' : ''}" data-ex-range="${opt.k}">${opt.lbl}</button>
              `).join('')}
            </div>
          </div>
        </header>

        <div class="stack-md" id="exercises-widgets-stack">
        <div class="stack-md" data-widget-id="exercise-detail">
        ${fullCatalog.length === 0 ? `
          <section class="card empty-state" style="padding:48px 24px;">
            <div class="empty-state-icon">${Icons.barChart}</div>
            <div style="font-weight:600;color:var(--ink-primary);">No exercises in your list</div>
            <div style="font-size:var(--text-sm);max-width:380px;">Set up your routines on <a href="#/workouts" style="color:var(--accent);font-weight:600;text-decoration:underline;text-underline-offset:3px;">Workouts</a> or start a session on <a href="#/today" style="color:var(--accent);font-weight:600;text-decoration:underline;text-underline-offset:3px;">Today</a> to inspect per-exercise stats here.</div>
            ${hiddenExercises.length ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-open-hidden-ex" style="margin-top:6px;">${Icons.refresh} Restore removed exercises (${hiddenExercises.length})</button>` : ''}
          </section>
        ` : `
          <!-- Clean Exercise Selector Card -->
          <section class="card card-compact ex-picker-card" aria-label="Choose an exercise">
            <div class="ex-picker-row">
              <div class="ex-picker-select-wrap">
                <label class="field-label" for="ex-detail-select" style="margin-bottom:6px;display:block;">Exercise</label>
                <div style="display:flex;align-items:center;gap:8px;">
                  <select id="ex-detail-select" class="select ex-detail-select" aria-label="Choose exercise" style="flex:1;min-width:0;">
                    ${filteredCatalog.length === 0 ? `<option value="">No exercises in this category</option>` : CATEGORY_ORDER.map(cat => {
                      const group = filteredCatalog.filter(c => c.category === cat);
                      if (!group.length) return '';
                      return `
                        <optgroup label="${U.escapeHtml(CATEGORY_LABEL[cat])}">
                          ${group.map(c => {
                            const cnt = c.logs.filter(l => (l.sets || []).some(s => s.done !== false)).length;
                            const suffix = cnt > 0 ? ` (${cnt} ${cnt === 1 ? 'session' : 'sessions'})` : ' (not logged yet)';
                            return `<option value="${U.escapeHtml(c.key)}" ${c.key === selectedKey ? 'selected' : ''}>${U.escapeHtml(c.name)}${suffix}</option>`;
                          }).join('')}
                        </optgroup>
                      `;
                    }).join('')}
                  </select>
                  ${currentEx ? `
                    <button type="button" class="btn-icon is-danger" id="btn-hide-current-ex" title="Remove ${U.escapeHtml(currentEx.name)} from choices" aria-label="Remove ${U.escapeHtml(currentEx.name)} from choices" style="flex-shrink:0;width:40px;height:40px;border:1px solid var(--border-hairline);border-radius:var(--radius-sm);background:var(--bg-canvas);">${Icons.trash}</button>
                  ` : ''}
                </div>
              </div>
              <div class="ex-picker-filters">
                <span class="field-label" style="margin-bottom:6px;display:block;">Filter by category</span>
                <div class="segmented" role="group" aria-label="Filter exercises by category">
                  <button type="button" class="${splitFilter === 'all' ? 'is-active' : ''}" data-ex-split="all">All</button>
                  ${CATEGORY_ORDER.map(cat => `
                    <button type="button" class="${splitFilter === cat ? 'is-active' : ''}" data-ex-split="${cat}">${U.escapeHtml(CATEGORY_LABEL[cat])}</button>
                  `).join('')}
                </div>
              </div>
            </div>

            ${currentEx ? `
              <div class="ex-picker-meta">
                ${isCardioCat
                  ? `<span class="badge split-badge-core"><span class="badge-dot"></span>Cardio</span>`
                  : UI.splitBadgeHtml(CATEGORY_ORDER.includes(currentEx.category) && currentEx.category !== 'cardio' ? currentEx.category : currentEx.split)}
                ${currentEx.muscle && currentEx.muscle.trim().toLowerCase() !== (CATEGORY_LABEL[currentEx.category] || '').toLowerCase()
                  ? `<span class="badge badge-neutral" style="font-weight:500;">${U.escapeHtml(currentEx.muscle)}</span>`
                  : ''}
                <span class="tabular" style="font-size:var(--text-xs);color:var(--ink-secondary);">
                  ${completedAll.length} ${completedAll.length === 1 ? 'session' : 'sessions'} logged
                  ${completedAll.length ? ` · Last: <strong style="color:var(--ink-primary);">${U.escapeHtml(U.formatDateShort(completedAll[completedAll.length - 1].date))}</strong>` : ''}
                  ${freqText ? ` · ${U.escapeHtml(freqText)}` : ''}
                  ${currentEx.templateItem && !completedAll.length ? ` · ${U.escapeHtml(renderRoutineTargetNote(currentEx.templateItem, unit, dUnit))}` : ''}
                </span>
                ${hiddenExercises.length ? `
                  <button type="button" class="btn btn-ghost btn-sm" id="btn-open-hidden-ex" style="margin-left:auto;font-size:0.72rem;padding:2px 8px;">${Icons.refresh} Removed (${hiddenExercises.length})</button>
                ` : ''}
              </div>
            ` : (hiddenExercises.length ? `
              <div class="ex-picker-meta">
                <button type="button" class="btn btn-ghost btn-sm" id="btn-open-hidden-ex" style="font-size:0.72rem;padding:2px 8px;">${Icons.refresh} Restore removed exercises (${hiddenExercises.length})</button>
              </div>
            ` : '')}
          </section>

          ${!currentEx ? '' : completed.length === 0 ? `
            <section class="card empty-state" style="padding:48px 24px;">
              <div class="empty-state-icon">${Icons.dumbbell}</div>
              <div style="font-weight:600;color:var(--ink-primary);">
                ${allAnalyzed.length > 0 && rangeDays !== 'all'
                  ? `No completed sets for ${U.escapeHtml(currentEx.name)} in the last ${rangeDays} days`
                  : `No completed logs for ${U.escapeHtml(currentEx.name)} yet`}
              </div>
              <div style="font-size:var(--text-sm);max-width:400px;">
                ${allAnalyzed.length > 0 && rangeDays !== 'all'
                  ? 'Switch the time range to All time above to inspect earlier sessions.'
                  : `${currentEx.templateItem ? `${U.escapeHtml(renderRoutineTargetNote(currentEx.templateItem, unit, dUnit))}. ` : ''}Start a ${U.escapeHtml(meta.name)} workout on Today to begin tracking its weight &amp; reps curve.`}
              </div>
              ${allAnalyzed.length > 0 && rangeDays !== 'all'
                ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-ex-show-all" style="margin-top:4px;">Show all time</button>`
                : `<a href="#/today?workout=1&split=${currentEx.split}" class="btn btn-secondary btn-sm" style="margin-top:4px;">Start ${U.escapeHtml(meta.name)} on Today ${Icons.arrowRight}</a>`}
            </section>
          ` : `
            <!-- Hero Trend Chart: Weight & Reps Over Time -->
            <section class="card" aria-label="${U.escapeHtml(heroTitle)}">
              <div class="card-header">
                <div>
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <h2 class="card-title">${U.escapeHtml(heroTitle)}</h2>
                    ${deltaBadgesHtml}
                  </div>
                  <div class="chart-legend" role="group" aria-label="Toggle chart series" style="margin-top:8px;">
                    <button type="button" class="legend-toggle ${showPrimary ? '' : 'is-off'}" data-dual-layer="primary">
                      <span class="legend-line" style="background:${meta.color};"></span>${U.escapeHtml(primaryLabel)} (${U.escapeHtml(primaryUnit)})
                    </button>
                    ${dualPoints.some(p => Number.isFinite(p.secondary)) ? `
                      <button type="button" class="legend-toggle ${showSecondary ? '' : 'is-off'}" data-dual-layer="secondary">
                        <span class="legend-line is-dashed" style="border-top-color:${secondaryColor};"></span>${U.escapeHtml(secondaryLabel)} (${U.escapeHtml(secondaryUnit)})
                      </button>
                    ` : ''}
                  </div>
                </div>
                ${isWeighted ? `
                  <div class="segmented" role="group" aria-label="Weight and reps view">
                    <button type="button" class="${dualMode === 'top' ? 'is-active' : ''}" data-dual-mode="top">Top set</button>
                    <button type="button" class="${dualMode === 'avg' ? 'is-active' : ''}" data-dual-mode="avg">Avg / set</button>
                    <button type="button" class="${dualMode === 'total_reps' ? 'is-active' : ''}" data-dual-mode="total_reps">Total reps</button>
                  </div>
                ` : ''}
              </div>

              <div id="ex-dual-chart-mount"></div>

              ${cueText ? `
                <div class="ex-cue-bar">
                  <span>${U.escapeHtml(cueText)}</span>
                  <span style="color:var(--ink-faint);white-space:nowrap;">Hover or tap points</span>
                </div>
              ` : ''}
            </section>

            <!-- 4 Key Statistics -->
            <section class="grid-4" aria-label="Key exercise statistics">
              ${kpis.map(k => `
                <div class="stat-card">
                  <div class="stat-label">${U.escapeHtml(k.label)}</div>
                  <div class="stat-value tabular">${U.escapeHtml(k.val)}${k.unit ? `<span class="unit">${U.escapeHtml(k.unit)}</span>` : ''}</div>
                  <div class="stat-meta tabular">${U.escapeHtml(k.meta)}</div>
                </div>
              `).join('')}
            </section>

            <!-- Secondary Charts: Overload / Volume + Set Duration / Tempo -->
            <div class="grid-2">
              <section class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title" style="font-size:1.1rem;">${isWeighted ? 'Strength &amp; volume' : U.escapeHtml(secLabel)}</h2>
                    <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">Completed sets only</div>
                  </div>
                  ${isWeighted ? `
                    <div class="segmented" role="group" aria-label="Overload metric">
                      <button type="button" class="${secondaryMetric === '1rm' ? 'is-active' : ''}" data-sec-metric="1rm">Est. 1RM</button>
                      <button type="button" class="${secondaryMetric === 'volume' ? 'is-active' : ''}" data-sec-metric="volume">Volume</button>
                      <button type="button" class="${secondaryMetric === 'reps' ? 'is-active' : ''}" data-sec-metric="reps">Reps</button>
                    </div>
                  ` : ''}
                </div>
                <div id="ex-sec-chart-mount"></div>
              </section>

              <section class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title" style="font-size:1.1rem;">Set duration</h2>
                    <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">
                      ${tempoAvgAll !== null ? `Overall avg: ${U.formatSetTime(tempoAvgAll)}/set` : 'From the optional mini set timer'}
                    </div>
                  </div>
                  ${timedLogs.length ? `
                    <div class="segmented" role="group" aria-label="Tempo metric">
                      <button type="button" class="${tempoMetric === 'avg' ? 'is-active' : ''}" data-tempo-metric="avg">Avg</button>
                      <button type="button" class="${tempoMetric === 'total' ? 'is-active' : ''}" data-tempo-metric="total">Total</button>
                      ${canPerRep ? `<button type="button" class="${tempoMetric === 'per_rep' ? 'is-active' : ''}" data-tempo-metric="per_rep">s/rep</button>` : ''}
                    </div>
                  ` : ''}
                </div>
                ${timedLogs.length ? `<div id="ex-tempo-chart-mount"></div>` : `
                  <div class="empty-state" style="padding:36px 14px;">
                    <div class="empty-state-icon" style="width:38px;height:38px;">${Icons.clock}</div>
                    <div style="font-size:var(--text-xs);max-width:260px;line-height:1.5;">
                      Tap <strong>▶</strong> in the <strong>Time</strong> column on a set during your workout to chart how long ${U.escapeHtml(currentEx.name)} sets take.
                    </div>
                  </div>
                `}
              </section>
            </div>

            <!-- Per-Exercise Session Log Table -->
            <section class="card" aria-label="Session log for ${U.escapeHtml(currentEx.name)}">
              <div class="card-header">
                <div>
                  <h2 class="card-title">${currentEx.isUnifiedWalk ? 'Walk log' : 'Session log'}</h2>
                  <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;" class="tabular">
                    ${tableRows.length} ${currentEx.isUnifiedWalk ? (tableRows.length === 1 ? 'day' : 'days') : (tableRows.length === 1 ? 'session' : 'sessions')} · ${currentEx.isUnifiedWalk ? 'includes pre/post-workout walks &amp; daily walks' : 'skipped sets shown with strikethrough'}
                  </div>
                </div>
                <a href="${currentEx.isUnifiedWalk ? '#/progress?tab=walks' : '#/progress?tab=history'}" class="card-link" style="font-size:var(--text-xs);">${currentEx.isUnifiedWalk ? 'Daily walks logbook' : 'Full workout history'} ${Icons.arrowRight}</a>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>${currentEx.isUnifiedWalk ? 'Walks' : 'Sets'}</th>
                      ${currentEx.type === 'cardio' ? `
                        <th class="th-right">Time</th>
                        <th class="th-right">Distance</th>
                      ` : currentEx.type === 'timed' ? `
                        <th class="th-right">Best hold</th>
                        <th class="th-right">Total</th>
                      ` : isWeighted ? `
                        <th class="th-right">Est. 1RM</th>
                        <th class="th-right">Reps</th>
                        <th class="th-right">Volume</th>
                      ` : `
                        <th class="th-right">Best set</th>
                        <th class="th-right">Total reps</th>
                      `}
                    </tr>
                  </thead>
                  <tbody>
                    ${tableRows.map(l => {
                      const isPrRow = bestAllLog && l.workoutId === bestAllLog.workoutId && l.doneSets.length > 0;
                      const chipsHtml = l.allSets.map(s => {
                        const skipped = s.done === false;
                        let txt = '';
                        if (currentEx.type === 'cardio') {
                          const detailTxt = [
                            Number(s.durationMin) > 0 ? `${s.durationMin}m` : '',
                            Number(s.distance) > 0 ? `${U.round1(Number(s.distance))} ${dUnit}` : '',
                            s.note || ''
                          ].filter(Boolean).join(' · ') || 'Completed';
                          txt = s.contextTag ? `${s.contextTag}: ${detailTxt}` : detailTxt;
                        } else if (currentEx.type === 'timed') {
                          txt = `${s.durationSec || 0}s`;
                        } else {
                          const wTxt = Number(s.weight) > 0 ? U.fmtLift(s.weight) : 'BW';
                          const tTxt = Number(s.setSec) > 0 ? ` (${U.formatSetTime(s.setSec)})` : '';
                          txt = `${wTxt}×${s.reps || 0}${tTxt}`;
                        }
                        return `<span class="${skipped ? 'set-chip-skipped' : 'set-chip-done'}" title="${skipped ? 'Skipped' : 'Completed'}">${U.escapeHtml(txt)}</span>`;
                      }).join('<span style="color:var(--border-strong);margin:0 4px;">·</span>');
                      return `
                        <tr>
                          <td style="white-space:nowrap;">
                            <div style="display:inline-flex;align-items:center;gap:6px;font-weight:600;">
                              ${U.escapeHtml(U.formatDateMedium(l.date))}
                              ${isPrRow ? `<span class="badge badge-honey" style="font-size:0.62rem;padding:1px 6px;">${Icons.star} PR</span>` : ''}
                            </div>
                          </td>
                          <td class="tabular" style="font-size:var(--text-xs);line-height:1.6;">
                            ${chipsHtml}
                            ${l.skippedCount > 0 ? `<span style="color:var(--ink-faint);margin-left:6px;">(${l.doneSets.length}/${l.allSets.length})</span>` : ''}
                          </td>
                          ${currentEx.type === 'cardio' ? `
                            <td class="td-right tabular" style="font-weight:600;">${l.doneSets.length && l.totalMin !== null ? `${l.totalMin} min` : '—'}</td>
                            <td class="td-right tabular" style="color:var(--ink-secondary);">${l.totalDist !== null ? `${l.totalDist} ${U.escapeHtml(dUnit)}` : '—'}</td>
                          ` : currentEx.type === 'timed' ? `
                            <td class="td-right tabular" style="font-weight:600;">${l.doneSets.length ? `${l.bestSec}s` : '—'}</td>
                            <td class="td-right tabular" style="color:var(--ink-secondary);">${l.doneSets.length ? `${l.totalSec}s` : '—'}</td>
                          ` : isWeighted ? `
                            <td class="td-right tabular" style="font-weight:600;">${l.doneSets.length && l.hasWeight ? `${Math.round(l.bestRm)} ${U.escapeHtml(unit)}` : '—'}</td>
                            <td class="td-right tabular" style="color:var(--ink-secondary);">${l.doneSets.length ? l.totalReps : '—'}</td>
                            <td class="td-right tabular" style="color:var(--ink-secondary);">${l.volume > 0 ? `${U.fmtNumber(l.volume)} ${U.escapeHtml(unit)}` : '—'}</td>
                          ` : `
                            <td class="td-right tabular" style="font-weight:600;">${l.doneSets.length ? `${l.bestReps}` : '—'}</td>
                            <td class="td-right tabular" style="color:var(--ink-secondary);">${l.doneSets.length ? `${l.totalReps}` : '—'}</td>
                          `}
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </section>
          `}
        `}
        </div>

        <!-- Daily Steps Over Time Line Chart (mirrors Weight Trend Chart) -->
        <section class="card" id="steps-chart-section" data-widget-id="steps-chart" aria-label="Daily steps over time">
          <div class="card-header">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h2 class="card-title">Daily steps over time</h2>
                ${latestStep ? `<span class="badge badge-olive tabular">Latest: ${U.fmtNumber(latestStep.steps)} (${U.escapeHtml(U.formatRelativeDay(latestStep.date))})</span>` : ''}
              </div>
              <div class="chart-legend" role="group" aria-label="Toggle step chart layers" style="margin-top:8px;">
                <button type="button" class="legend-toggle ${showStepsTrend ? '' : 'is-off'}" data-steps-layer="trend">
                  <span class="legend-line" style="background:var(--olive);"></span>7-day trend
                </button>
                <button type="button" class="legend-toggle ${showStepsRaw ? '' : 'is-off'}" data-steps-layer="raw">
                  <span class="legend-dot" style="border:1.5px solid var(--olive);background:var(--bg-surface);"></span>Daily steps
                </button>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <div class="segmented" role="group" aria-label="Steps time range">
                ${[
                  { k: 14, lbl: '14D' },
                  { k: 30, lbl: '30D' },
                  { k: 90, lbl: '90D' },
                  { k: 'all', lbl: 'All' }
                ].map(opt => `
                  <button type="button" class="${stepsRangeDays === opt.k ? 'is-active' : ''}" data-steps-range="${opt.k}">${opt.lbl}</button>
                `).join('')}
              </div>
              <a href="#/workouts?section=steps" class="btn btn-secondary btn-sm">${Icons.plus} Log steps</a>
            </div>
          </div>

          <div id="ex-steps-chart-mount"></div>

          ${stepsPool.length ? `
            <div class="steps-chart-summary tabular">
              <div>
                <span class="steps-sum-label">Daily avg</span>
                <strong class="steps-sum-val">${U.fmtNumber(stepsAvg)}</strong>
              </div>
              <div>
                <span class="steps-sum-label">Highest day</span>
                <strong class="steps-sum-val">${U.fmtNumber(stepsHigh.steps)} <span style="font-weight:500;color:var(--ink-muted);font-size:0.72rem;">(${U.escapeHtml(U.formatDateShort(stepsHigh.date))})</span></strong>
              </div>
              <div>
                <span class="steps-sum-label">Lowest day</span>
                <strong class="steps-sum-val">${U.fmtNumber(stepsLow.steps)} <span style="font-weight:500;color:var(--ink-muted);font-size:0.72rem;">(${U.escapeHtml(U.formatDateShort(stepsLow.date))})</span></strong>
              </div>
              <div>
                <span class="steps-sum-label">Total (${stepsPool.length} ${stepsPool.length === 1 ? 'day' : 'days'})</span>
                <strong class="steps-sum-val">${U.fmtNumber(stepsTotal)}</strong>
              </div>
            </div>
          ` : ''}
        </section>
        </div>
      </div>
    `;

    // Apply & bind hold-to-drag widget order on Exercises
    const exStack = mount.querySelector('#exercises-widgets-stack');
    UI.applyWidgetOrder(exStack, 'exercises', ['exercise-detail', 'steps-chart']);
    if (cleanExercisesWidgetsDrag) { cleanExercisesWidgetsDrag(); cleanExercisesWidgetsDrag = null; }
    cleanExercisesWidgetsDrag = UI.enableHoldReorder(exStack, {
      itemSelector: '[data-widget-id]',
      onReorder(_from, _to, orderedIds) {
        UI.saveWidgetOrder('exercises', orderedIds);
        UI.toast('Saved Exercises layout');
      }
    });

    // Render Daily Steps SVG chart
    Charts.renderStepsChart(mount.querySelector('#ex-steps-chart-mount'), {
      series: stepsSeries,
      rangeDays: stepsRangeDays,
      showTrend: showStepsTrend,
      showRaw: showStepsRaw
    });

    // Render SVG charts
    if (currentEx && completed.length) {
      Charts.renderDualTrendChart(mount.querySelector('#ex-dual-chart-mount'), dualPoints, {
        primaryColor: meta.color,
        secondaryColor,
        primaryLabel,
        primaryUnit,
        secondaryLabel,
        secondaryUnit,
        showPrimary,
        showSecondary
      });

      Charts.renderExerciseChart(mount.querySelector('#ex-sec-chart-mount'), secPoints, {
        color: meta.color,
        unitLabel: secUnit,
        metricLabel: secLabel
      });

      const tempoEl = mount.querySelector('#ex-tempo-chart-mount');
      if (tempoEl && timedLogs.length) {
        Charts.renderExerciseChart(tempoEl, tempoPoints, {
          color: secondaryColor,
          unitLabel: tempoUnit,
          metricLabel: tempoLabel
        });
      }
    }

    // Event bindings
    const selEl = mount.querySelector('#ex-detail-select');
    if (selEl) {
      selEl.addEventListener('change', () => {
        selectedKey = selEl.value;
        render(mount, app);
      });
    }

    const hideExBtn = mount.querySelector('#btn-hide-current-ex');
    if (hideExBtn && currentEx) {
      hideExBtn.addEventListener('click', () => {
        const splitsIn = currentEx.routineSplits || [];
        const splitNames = splitsIn.map(sp => U.SPLIT_META[sp].name).join(', ');
        UI.openModal({
          title: `Remove ${currentEx.name}?`,
          maxWidth: 420,
          bodyHtml: `
            <div class="stack-sm">
              <p style="font-size:var(--text-sm);color:var(--ink-secondary);line-height:1.55;">
                Removes <strong>${U.escapeHtml(currentEx.name)}</strong> from your Exercises dropdown and default library choices. Past workout history stays intact and you can restore it anytime.
              </p>
              ${splitsIn.length ? `
                <label style="display:flex;align-items:center;gap:9px;padding:10px 12px;border-radius:var(--radius-sm);background:var(--bg-subtle);border:1px solid var(--border-hairline);font-size:var(--text-xs);font-weight:600;color:var(--ink-primary);cursor:pointer;">
                  <input type="checkbox" id="cb-rm-from-routines" checked style="accent-color:var(--accent);width:16px;height:16px;" />
                  Also remove from ${U.escapeHtml(splitNames)} routine${splitsIn.length > 1 ? 's' : ''}
                </label>
              ` : ''}
            </div>
          `,
          footerHtml: `
            <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
            <button type="button" class="btn btn-danger-soft" id="btn-confirm-hide-ex">${Icons.trash} Remove</button>
          `,
          onMount(card, close) {
            card.querySelector('#btn-confirm-hide-ex').addEventListener('click', () => {
              const rmFromRoutines = Boolean(card.querySelector('#cb-rm-from-routines') && card.querySelector('#cb-rm-from-routines').checked);
              const keyLower = currentEx.key;
              if (rmFromRoutines && splitsIn.length) {
                for (const sp of splitsIn) {
                  const curTpl = Store.getState().templates[sp] || [];
                  const nextTpl = curTpl.filter(it => {
                    const nm = (it.name || '').trim().toLowerCase();
                    if (currentEx.isUnifiedWalk && isGeneralWalkName(nm)) return false;
                    return nm !== keyLower;
                  });
                  if (nextTpl.length !== curTpl.length) {
                    Store.updateTemplate(sp, nextTpl);
                  }
                }
              }
              Store.hideExercise(currentEx.name);
              if (currentEx.isUnifiedWalk) {
                Store.hideExercise('walk');
                Store.hideExercise('walks');
              }
              selectedKey = '';
              close();
              UI.toast(`Removed ${currentEx.name} from choices`, 'trash');
            });
          }
        });
      });
    }

    const openHiddenBtn = mount.querySelector('#btn-open-hidden-ex');
    if (openHiddenBtn) {
      openHiddenBtn.addEventListener('click', () => {
        const renderHiddenModalList = (card) => {
          const list = Store.getHiddenExercises();
          const box = card.querySelector('#hidden-ex-list');
          if (!box) return;
          if (!list.length) {
            box.innerHTML = `<div style="font-size:var(--text-sm);color:var(--ink-muted);text-align:center;padding:12px 0;">No removed exercises.</div>`;
            return;
          }
          box.innerHTML = list.map(k => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:var(--radius-sm);background:var(--bg-subtle);border:1px solid var(--border-hairline);">
              <span style="font-size:var(--text-sm);font-weight:500;color:var(--ink-primary);text-transform:capitalize;">${U.escapeHtml(k)}</span>
              <button type="button" class="btn btn-secondary btn-sm" data-unhide-ex="${U.escapeHtml(k)}">Restore</button>
            </div>
          `).join('');
          box.querySelectorAll('[data-unhide-ex]').forEach(b => {
            b.addEventListener('click', () => {
              const nm = b.getAttribute('data-unhide-ex');
              Store.unhideExercise(nm);
              UI.toast('Exercise restored', 'refresh');
              renderHiddenModalList(card);
            });
          });
        };

        UI.openModal({
          title: 'Removed exercises',
          maxWidth: 420,
          bodyHtml: `<div id="hidden-ex-list" class="stack-xs"></div>`,
          footerHtml: `
            <button type="button" class="btn btn-ghost btn-sm" id="btn-restore-all-hidden" style="margin-right:auto;">${Icons.refresh} Restore all</button>
            <button type="button" class="btn btn-secondary" data-modal-close>Done</button>
          `,
          onMount(card, close) {
            renderHiddenModalList(card);
            card.querySelector('#btn-restore-all-hidden').addEventListener('click', () => {
              Store.resetHiddenExercises();
              UI.toast('All removed exercises restored', 'refresh');
              close();
            });
          }
        });
      });
    }

    mount.querySelectorAll('[data-ex-split]').forEach(btn => {
      btn.addEventListener('click', () => {
        splitFilter = btn.getAttribute('data-ex-split');
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-ex-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-ex-range');
        rangeDays = val === 'all' ? 'all' : Number(val);
        render(mount, app);
      });
    });

    const showAllBtn = mount.querySelector('#btn-ex-show-all');
    if (showAllBtn) {
      showAllBtn.addEventListener('click', () => {
        rangeDays = 'all';
        render(mount, app);
      });
    }

    mount.querySelectorAll('[data-dual-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        dualMode = btn.getAttribute('data-dual-mode');
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-dual-layer]').forEach(btn => {
      btn.addEventListener('click', () => {
        const layer = btn.getAttribute('data-dual-layer');
        if (layer === 'primary') showPrimary = !showPrimary;
        if (layer === 'secondary') showSecondary = !showSecondary;
        if (!showPrimary && !showSecondary) showPrimary = true;
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-sec-metric]').forEach(btn => {
      btn.addEventListener('click', () => {
        secondaryMetric = btn.getAttribute('data-sec-metric');
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-tempo-metric]').forEach(btn => {
      btn.addEventListener('click', () => {
        tempoMetric = btn.getAttribute('data-tempo-metric');
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-steps-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-steps-range');
        stepsRangeDays = val === 'all' ? 'all' : Number(val);
        render(mount, app);
      });
    });

    mount.querySelectorAll('[data-steps-layer]').forEach(btn => {
      btn.addEventListener('click', () => {
        const layer = btn.getAttribute('data-steps-layer');
        if (layer === 'trend') showStepsTrend = !showStepsTrend;
        if (layer === 'raw') showStepsRaw = !showStepsRaw;
        if (!showStepsTrend && !showStepsRaw) showStepsTrend = true;
        render(mount, app);
      });
    });

    if (params && params.section === 'steps') {
      history.replaceState(null, '', '#/exercises');
      const sec = mount.querySelector('#steps-chart-section');
      if (sec) {
        requestAnimationFrame(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    }
  }

  return { render };
})();
