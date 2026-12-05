/* ==========================================================================
   Cadence — Utilities, Local Date Math, & Goal Analytics
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.Utils = (function () {
  const LB_TO_KG = 0.45359237;
  const MI_TO_KM = 1.609344;
  const IN_TO_CM = 2.54;
  const DAY_MS = 86400000;

  const SPLIT_META = {
    push: {
      id: 'push',
      name: 'Push',
      short: 'P',
      subtitle: 'Chest, shoulders & triceps',
      color: 'var(--split-push)',
      bg: 'var(--split-push-bg)',
      border: 'var(--split-push-border)'
    },
    pull: {
      id: 'pull',
      name: 'Pull',
      short: 'Pl',
      subtitle: 'Back, rear delts & biceps',
      color: 'var(--split-pull)',
      bg: 'var(--split-pull-bg)',
      border: 'var(--split-pull-border)'
    },
    legs: {
      id: 'legs',
      name: 'Legs',
      short: 'L',
      subtitle: 'Quads, hamstrings, glutes & calves',
      color: 'var(--split-legs)',
      bg: 'var(--split-legs-bg)',
      border: 'var(--split-legs-border)'
    },
    core: {
      id: 'core',
      name: 'Core / Cardio',
      short: 'C',
      subtitle: 'Abs, stability & conditioning',
      color: 'var(--split-core)',
      bg: 'var(--split-core-bg)',
      border: 'var(--split-core-border)'
    }
  };

  const SPLIT_ORDER = ['push', 'pull', 'legs', 'core'];

  const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const WEEKDAY_SHORT = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
  const WEEKDAY_LONG = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

  function weekdayKeyOf(dateKey) {
    const dow = parseDateKey(dateKey || todayKey()).getDay(); // 0=Sun..6=Sat
    return dow === 0 ? 'sun' : WEEKDAY_KEYS[dow - 1];
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  /* ---- Local Noon Date Helpers (zero UTC drift) ---- */
  function toDateKey(date) {
    const d = date instanceof Date ? date : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDateKey(key) {
    if (!key) return new Date();
    const parts = String(key).split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12, 0, 0, 0);
  }

  function todayKey() {
    return toDateKey(new Date());
  }

  function addDays(key, delta) {
    const d = parseDateKey(key);
    d.setDate(d.getDate() + delta);
    return toDateKey(d);
  }

  function diffDays(fromKey, toKey) {
    const a = parseDateKey(fromKey);
    const b = parseDateKey(toKey);
    return Math.round((b.getTime() - a.getTime()) / DAY_MS);
  }

  function formatDateLong(key) {
    return parseDateKey(key).toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    });
  }

  function formatDateShort(key) {
    return parseDateKey(key).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric'
    });
  }

  function formatDateMedium(key) {
    const d = parseDateKey(key);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(undefined, sameYear
      ? { weekday: 'short', month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatRelativeDay(key) {
    const diff = diffDays(key, todayKey());
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff === -1) return 'Tomorrow';
    if (diff > 1 && diff < 7) return `${diff} days ago`;
    return formatDateShort(key);
  }

  function getGreeting() {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function getWeekDates(anchorKey) {
    // Monday to Sunday containing anchorKey
    const d = parseDateKey(anchorKey || todayKey());
    const dow = d.getDay(); // 0=Sun..6=Sat
    const mondayOffset = dow === 0 ? -6 : 1 - dow;
    const monday = addDays(toDateKey(d), mondayOffset);
    const out = [];
    for (let i = 0; i < 7; i++) {
      out.push(addDays(monday, i));
    }
    return out;
  }

  /* ---- Number & Unit Helpers ---- */
  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function roundHalf(n) {
    return Math.round(n * 2) / 2;
  }

  function fmtWeight(n, digits = 1) {
    if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '—';
    return Number(n).toFixed(digits);
  }

  function fmtLift(n) {
    if (n === null || n === undefined || n === '' || Number.isNaN(Number(n))) return '';
    const v = roundHalf(Number(n));
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }

  function snapNear(val, step) {
    const nearest = Math.round(val / step) * step;
    if (Math.abs(val - nearest) < 0.005) return Math.round(nearest * 100) / 100;
    return Math.round(val * 10000) / 10000;
  }

  function fmtSigned(n, unit = '', digits = 1) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
    const val = Number(n);
    const sign = val > 0.001 ? '+' : val < -0.001 ? '−' : '';
    const abs = Math.abs(val).toFixed(digits);
    return unit ? `${sign}${abs} ${unit}` : `${sign}${abs}`;
  }

  function fmtNumber(n) {
    if (!Number.isFinite(n)) return '0';
    return Math.round(n).toLocaleString();
  }

  function convertWeight(val, fromUnit, toUnit, mode = 'body') {
    if (val === null || val === undefined || val === '' || fromUnit === toUnit) return val;
    const num = Number(val);
    if (!Number.isFinite(num)) return val;
    const raw = fromUnit === 'lbs' ? num * LB_TO_KG : num / LB_TO_KG;
    return mode === 'lift' ? snapNear(raw, 0.5) : snapNear(raw, 0.1);
  }

  function convertDistance(val, fromUnit, toUnit) {
    if (val === null || val === undefined || val === '' || fromUnit === toUnit) return val;
    const num = Number(val);
    if (!Number.isFinite(num)) return val;
    const raw = fromUnit === 'lbs' ? num * MI_TO_KM : num / MI_TO_KM;
    return snapNear(raw, 0.1);
  }

  function convertHeight(val, fromUnit, toUnit) {
    if (!val || fromUnit === toUnit) return val;
    const num = Number(val);
    if (!Number.isFinite(num)) return val;
    const raw = fromUnit === 'lbs' ? num * IN_TO_CM : num / IN_TO_CM;
    return snapNear(raw, 0.5);
  }

  function distUnit(weightUnit) {
    return weightUnit === 'kg' ? 'km' : 'mi';
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  }

  function formatElapsed(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${mins}:${String(rem).padStart(2, '0')}`;
  }

  function formatSetTime(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return `${s}s`;
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  }

  /* ---- Weight Analytics ---- */
  function sortWeightsAsc(weights) {
    return [...weights].sort((a, b) => a.date.localeCompare(b.date));
  }

  function computeTrendSeries(weights) {
    // Returns sorted entries with 7-day rolling window average (calendar days)
    const sorted = sortWeightsAsc(weights);
    return sorted.map((entry, idx) => {
      const windowVals = [];
      for (let j = idx; j >= 0; j--) {
        const gap = diffDays(sorted[j].date, entry.date);
        if (gap >= 0 && gap <= 6) {
          windowVals.push(sorted[j].weight);
        } else if (gap > 6) {
          break;
        }
      }
      const avg = windowVals.reduce((s, v) => s + v, 0) / windowVals.length;
      const prev = idx > 0 ? sorted[idx - 1].weight : null;
      return {
        ...entry,
        trend: round1(avg),
        rawTrend: avg,
        dayDelta: prev !== null ? round1(entry.weight - prev) : null
      };
    });
  }

  function computeStepsTrendSeries(stepsList) {
    // Returns sorted daily step entries with 7-day rolling window average (calendar days)
    const sorted = [...(stepsList || [])]
      .filter(e => e && e.date && Number.isFinite(Number(e.steps)))
      .map(e => ({ ...e, steps: Math.max(0, Math.round(Number(e.steps))) }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return sorted.map((entry, idx) => {
      const windowVals = [];
      for (let j = idx; j >= 0; j--) {
        const gap = diffDays(sorted[j].date, entry.date);
        if (gap >= 0 && gap <= 6) {
          windowVals.push(sorted[j].steps);
        } else if (gap > 6) {
          break;
        }
      }
      const avg = windowVals.reduce((s, v) => s + v, 0) / windowVals.length;
      const prev = idx > 0 ? sorted[idx - 1].steps : null;
      return {
        ...entry,
        trend: Math.round(avg),
        rawTrend: avg,
        dayDelta: prev !== null ? entry.steps - prev : null
      };
    });
  }

  function getTargetWeightForDate(goal, dateKey) {
    if (!goal) return null;
    if (goal.mode === 'maintain') return Number(goal.targetWeight);
    const totalDays = Math.max(1, diffDays(goal.startDate, goal.targetDate));
    const elapsed = diffDays(goal.startDate, dateKey);
    const ratio = Math.max(0, Math.min(1, elapsed / totalDays));
    return goal.startWeight + (goal.targetWeight - goal.startWeight) * ratio;
  }

  function linearRegressionSlopePerDay(entries) {
    // entries sorted asc, returns slope in weight-units per calendar day
    if (!entries || entries.length < 2) return null;
    const baseDate = entries[0].date;
    const pts = entries.map(e => ({
      x: diffDays(baseDate, e.date),
      y: Number(e.weight)
    }));
    const n = pts.length;
    const span = pts[n - 1].x - pts[0].x;
    if (span < 2) return null;
    let sx = 0, sy = 0, sxy = 0, sxx = 0;
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
      sxy += p.x * p.y;
      sxx += p.x * p.x;
    }
    const denom = n * sxx - sx * sx;
    if (Math.abs(denom) < 1e-6) return null;
    return (n * sxy - sx * sy) / denom;
  }

  function computeWeighInStreak(weights) {
    if (!weights.length) return 0;
    const set = new Set(weights.map(w => w.date));
    const today = todayKey();
    let cursor = set.has(today) ? today : addDays(today, -1);
    if (!set.has(cursor)) return 0;
    let streak = 0;
    while (set.has(cursor)) {
      streak++;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function computeGoalSummary(weights, goal, unit) {
    const today = todayKey();
    const series = computeTrendSeries(weights);
    const latest = series.length ? series[series.length - 1] : null;
    const todayEntry = series.find(e => e.date === today) || null;
    const currentWeight = latest ? latest.weight : goal.startWeight;
    const currentTrend = latest ? latest.trend : goal.startWeight;

    const totalDays = Math.max(1, diffDays(goal.startDate, goal.targetDate));
    const elapsedDays = Math.max(0, diffDays(goal.startDate, today));
    const daysRemaining = diffDays(today, goal.targetDate);
    const dayNumber = Math.max(1, elapsedDays + 1);

    const todayTarget = round1(getTargetWeightForDate(goal, today));
    const totalGoalChange = goal.targetWeight - goal.startWeight;
    const achievedChange = currentWeight - goal.startWeight;
    const remainingToGoal = round1(goal.targetWeight - currentWeight);
    const maintainBand = unit === 'kg' ? 0.7 : 1.5;

    let progressPct = 0;
    let pacePct = Math.max(0, Math.min(100, (elapsedDays / totalDays) * 100));
    let statusTone = 'olive'; // olive | honey | fig | neutral
    let statusShort = 'On track';
    let vsTargetDiff = round1(currentWeight - todayTarget);
    let aheadAmount = 0;
    let reached = false;

    if (goal.mode === 'lose') {
      const denom = goal.startWeight - goal.targetWeight;
      progressPct = denom > 0 ? ((goal.startWeight - currentWeight) / denom) * 100 : 100;
      reached = currentWeight <= goal.targetWeight;
      aheadAmount = round1(todayTarget - currentWeight); // positive = ahead
      const tol = unit === 'kg' ? 0.25 : 0.5;
      if (reached) {
        statusTone = 'olive';
        statusShort = 'Goal reached';
      } else if (aheadAmount >= tol) {
        statusTone = 'olive';
        statusShort = 'Ahead of pace';
      } else if (aheadAmount >= -tol) {
        statusTone = 'olive';
        statusShort = 'Right on pace';
      } else if (aheadAmount >= -(tol * 3)) {
        statusTone = 'honey';
        statusShort = 'Slightly behind';
      } else {
        statusTone = 'fig';
        statusShort = 'Behind pace';
      }
    } else if (goal.mode === 'gain') {
      const denom = goal.targetWeight - goal.startWeight;
      progressPct = denom > 0 ? ((currentWeight - goal.startWeight) / denom) * 100 : 100;
      reached = currentWeight >= goal.targetWeight;
      aheadAmount = round1(currentWeight - todayTarget); // positive = ahead
      const tol = unit === 'kg' ? 0.25 : 0.5;
      if (reached) {
        statusTone = 'olive';
        statusShort = 'Goal reached';
      } else if (aheadAmount >= tol) {
        statusTone = 'olive';
        statusShort = 'Ahead of pace';
      } else if (aheadAmount >= -tol) {
        statusTone = 'olive';
        statusShort = 'Right on pace';
      } else if (aheadAmount >= -(tol * 3)) {
        statusTone = 'honey';
        statusShort = 'Slightly behind';
      } else {
        statusTone = 'fig';
        statusShort = 'Behind pace';
      }
    } else {
      // maintain
      const absOff = Math.abs(currentWeight - goal.targetWeight);
      reached = absOff <= maintainBand;
      progressPct = reached ? 100 : Math.max(0, 100 - (absOff - maintainBand) * 20);
      if (absOff <= maintainBand * 0.6) {
        statusTone = 'olive';
        statusShort = 'In target zone';
      } else if (absOff <= maintainBand) {
        statusTone = 'olive';
        statusShort = 'Within range';
      } else {
        statusTone = 'honey';
        statusShort = currentWeight > goal.targetWeight ? 'Above zone' : 'Below zone';
      }
    }

    progressPct = Math.max(0, Math.min(100, progressPct));

    // Required pace from today
    const requiredDaily = goal.mode === 'maintain'
      ? 0
      : daysRemaining > 0
        ? (goal.targetWeight - currentWeight) / daysRemaining
        : 0;
    const requiredWeekly = requiredDaily * 7;

    // Actual rate from last 21 days
    const recentCutoff = addDays(today, -21);
    const recentEntries = series.filter(e => e.date >= recentCutoff);
    const slopePool = recentEntries.length >= 3 ? recentEntries : series.slice(-14);
    const actualDailyRate = linearRegressionSlopePerDay(slopePool);
    const actualWeeklyRate = actualDailyRate !== null ? actualDailyRate * 7 : null;

    // Previous 7-day avg comparison
    const last7 = series.filter(e => diffDays(e.date, today) <= 6 && diffDays(e.date, today) >= 0);
    const prev7 = series.filter(e => diffDays(e.date, today) >= 7 && diffDays(e.date, today) <= 13);
    const avg7 = last7.length ? last7.reduce((s, e) => s + e.weight, 0) / last7.length : (latest ? latest.trend : null);
    const avgPrev7 = prev7.length ? prev7.reduce((s, e) => s + e.weight, 0) / prev7.length : null;
    const avg7Delta = avg7 !== null && avgPrev7 !== null ? round1(avg7 - avgPrev7) : null;

    // Projected completion date
    let projectedLabel = 'Need more data';
    let projectedDateKey = null;
    if (goal.mode === 'maintain') {
      projectedLabel = reached ? 'Steady' : `${fmtWeight(Math.abs(currentWeight - goal.targetWeight))} ${unit} off`;
    } else if (reached) {
      projectedLabel = 'Reached';
    } else if (actualDailyRate !== null && series.length >= 3) {
      const movingRightWay =
        (goal.mode === 'lose' && actualDailyRate < -0.005) ||
        (goal.mode === 'gain' && actualDailyRate > 0.005);
      if (!movingRightWay) {
        projectedLabel = 'Pace paused';
      } else {
        const estDays = Math.ceil((goal.targetWeight - currentTrend) / actualDailyRate);
        if (estDays <= 0) {
          projectedLabel = 'Any day now';
        } else if (estDays > 365) {
          projectedLabel = '> 1 year';
        } else {
          projectedDateKey = addDays(today, estDays);
          projectedLabel = formatDateShort(projectedDateKey);
        }
      }
    }

    // 30-day consistency
    const last30Count = series.filter(e => {
      const d = diffDays(e.date, today);
      return d >= 0 && d < 30;
    }).length;

    return {
      series,
      latest,
      todayEntry,
      hasData: series.length > 0,
      currentWeight: round1(currentWeight),
      currentTrend: round1(currentTrend),
      todayTarget,
      vsTargetDiff,
      aheadAmount,
      totalGoalChange: round1(totalGoalChange),
      achievedChange: round1(achievedChange),
      remainingToGoal,
      maintainBand,
      progressPct: Math.round(progressPct),
      pacePct: Math.round(pacePct),
      totalDays,
      elapsedDays,
      dayNumber,
      daysRemaining,
      statusTone,
      statusShort,
      reached,
      requiredDaily,
      requiredWeekly,
      actualDailyRate,
      actualWeeklyRate,
      avg7: avg7 !== null ? round1(avg7) : null,
      avg7Delta,
      projectedLabel,
      projectedDateKey,
      streak: computeWeighInStreak(weights),
      last30Count
    };
  }

  function evaluatePaceBand(mode, weeklyRate, unit) {
    if (mode === 'maintain') {
      return {
        level: 1,
        label: 'Maintenance',
        tone: 'olive',
        note: 'Focus on holding steady within your target zone while building strength.'
      };
    }
    const absLb = unit === 'kg' ? Math.abs(weeklyRate) / LB_TO_KG : Math.abs(weeklyRate);
    if (mode === 'lose') {
      if (absLb < 0.45) {
        return { level: 0, label: 'Gentle', tone: 'olive', note: 'Very comfortable pace — great for preserving muscle and energy.' };
      }
      if (absLb <= 1.25) {
        return { level: 1, label: 'Steady & Sustainable', tone: 'olive', note: 'Sweet spot for consistent fat loss without draining your workouts.' };
      }
      if (absLb <= 1.85) {
        return { level: 2, label: 'Ambitious', tone: 'honey', note: 'Doable with tight consistency, though recovery may feel tighter.' };
      }
      return { level: 3, label: 'Aggressive', tone: 'fig', note: 'Very steep pace. Consider extending your target date by a few weeks.' };
    }
    // gain
    if (absLb < 0.25) {
      return { level: 0, label: 'Lean & Slow', tone: 'olive', note: 'Minimal fat gain while steadily progressing lifts.' };
    }
    if (absLb <= 0.75) {
      return { level: 1, label: 'Steady & Sustainable', tone: 'olive', note: 'Ideal range for quality muscle gain across your 4-day split.' };
    }
    if (absLb <= 1.2) {
      return { level: 2, label: 'Ambitious', tone: 'honey', note: 'Strong surplus — pair with progressive overload and good sleep.' };
    }
    return { level: 3, label: 'Aggressive', tone: 'fig', note: 'Likely faster than needed for lean gain. Consider extending your date.' };
  }

  /* ---- Workout Analytics ---- */
  function estimate1RM(weight, reps) {
    const w = Number(weight) || 0;
    const r = Number(reps) || 0;
    if (w <= 0 || r <= 0) return 0;
    if (r === 1) return w;
    return w * (1 + r / 30);
  }

  function getNextSplit(workouts) {
    if (!workouts || !workouts.length) return 'push';
    const sorted = [...workouts].sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      if (cmp !== 0) return cmp;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    const last = sorted[0].split;
    const idx = SPLIT_ORDER.indexOf(last);
    return SPLIT_ORDER[(idx + 1) % SPLIT_ORDER.length];
  }

  function getScheduledSplitForDate(schedule, workouts, dateKey) {
    const dk = dateKey || todayKey();
    const dayKey = weekdayKeyOf(dk);
    const dayName = WEEKDAY_LONG[dayKey];
    if (schedule && schedule.mode === 'weekly' && schedule.days) {
      const assigned = schedule.days[dayKey] || 'rest';
      const valid = assigned === 'rest' || SPLIT_ORDER.includes(assigned) ? assigned : 'rest';
      return { mode: 'weekly', dayKey, dayName, split: valid, isRest: valid === 'rest' };
    }
    return { mode: 'rotation', dayKey, dayName, split: getNextSplit(workouts), isRest: false };
  }

  function summarizeWorkout(session) {
    let totalSets = 0;
    let plannedSets = 0;
    let totalVolume = 0;
    let totalCardioMin = 0;
    let totalTimedSec = 0;
    let totalReps = 0;
    let totalExercises = 0;
    let doneExercises = 0;
    let partialExercises = 0;
    let skippedExercises = 0;
    for (const ex of session.exercises || []) {
      const sets = ex.sets || [];
      if (!sets.length) continue;
      totalExercises++;
      plannedSets += sets.length;
      const doneSets = sets.filter(s => s.done !== false);
      totalSets += doneSets.length;
      if (doneSets.length === sets.length) doneExercises++;
      else if (doneSets.length === 0) skippedExercises++;
      else partialExercises++;
      if (ex.type === 'cardio') {
        for (const s of doneSets) totalCardioMin += Number(s.durationMin) || 0;
      } else if (ex.type === 'timed') {
        for (const s of doneSets) totalTimedSec += Number(s.durationSec) || 0;
      } else {
        for (const s of doneSets) {
          const w = Number(s.weight) || 0;
          const r = Number(s.reps) || 0;
          totalReps += r;
          totalVolume += w * r;
        }
      }
    }
    const skippedSets = Math.max(0, plannedSets - totalSets);
    const completionPct = plannedSets > 0 ? Math.round((totalSets / plannedSets) * 100) : 0;
    return {
      totalSets,
      plannedSets,
      skippedSets,
      completionPct,
      isFull: plannedSets > 0 && totalSets === plannedSets,
      isPartial: totalSets > 0 && totalSets < plannedSets,
      isMissed: plannedSets > 0 && totalSets === 0,
      totalExercises,
      doneExercises,
      partialExercises,
      skippedExercises,
      totalVolume: Math.round(totalVolume),
      totalCardioMin: round1(totalCardioMin),
      totalTimedSec: Math.round(totalTimedSec),
      totalReps
    };
  }

  function computeCompletionStats(workouts) {
    const list = workouts || [];
    let fullCount = 0;
    let partialCount = 0;
    let missedCount = 0;
    let doneSets = 0;
    let plannedSets = 0;
    const bySplit = {};
    for (const sp of SPLIT_ORDER) {
      bySplit[sp] = { sessions: 0, fullCount: 0, doneSets: 0, plannedSets: 0, pct: null };
    }
    for (const wk of list) {
      const st = summarizeWorkout(wk);
      doneSets += st.totalSets;
      plannedSets += st.plannedSets;
      if (st.isFull) fullCount++;
      else if (st.isMissed) missedCount++;
      else if (st.isPartial) partialCount++;
      if (bySplit[wk.split]) {
        bySplit[wk.split].sessions++;
        if (st.isFull) bySplit[wk.split].fullCount++;
        bySplit[wk.split].doneSets += st.totalSets;
        bySplit[wk.split].plannedSets += st.plannedSets;
      }
    }
    for (const sp of SPLIT_ORDER) {
      const b = bySplit[sp];
      b.pct = b.plannedSets > 0 ? Math.round((b.doneSets / b.plannedSets) * 100) : null;
    }

    // Consecutive most-recent workouts finished at 100%
    const desc = [...list].sort(
      (a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)
    );
    let fullStreak = 0;
    for (const wk of desc) {
      if (summarizeWorkout(wk).isFull) fullStreak++;
      else break;
    }

    const skippedSets = Math.max(0, plannedSets - doneSets);
    const avgPct = plannedSets > 0 ? Math.round((doneSets / plannedSets) * 100) : null;
    const fullRatePct = list.length > 0 ? Math.round((fullCount / list.length) * 100) : null;

    return {
      totalSessions: list.length,
      fullCount,
      partialCount,
      missedCount,
      doneSets,
      plannedSets,
      skippedSets,
      avgPct,
      fullRatePct,
      fullStreak,
      bySplit
    };
  }

  function getLastExerciseLog(workouts, exerciseName, excludeSessionId = null) {
    const target = exerciseName.trim().toLowerCase();
    const sorted = [...workouts].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    for (const s of sorted) {
      if (excludeSessionId && s.id === excludeSessionId) continue;
      const found = (s.exercises || []).find(ex => ex.name.trim().toLowerCase() === target && ex.sets && ex.sets.length);
      if (found) return { date: s.date, createdAt: s.createdAt || 0, exercise: found };
    }
    return null;
  }

  function getExerciseBestScore(workouts, exerciseName, type) {
    const target = exerciseName.trim().toLowerCase();
    let best = 0;
    for (const s of workouts) {
      for (const ex of s.exercises || []) {
        if (ex.name.trim().toLowerCase() !== target) continue;
        for (const set of ex.sets || []) {
          if (set.done === false) continue;
          if (type === 'cardio') {
            best = Math.max(best, Number(set.durationMin) || 0);
          } else if (type === 'timed') {
            best = Math.max(best, Number(set.durationSec) || 0);
          } else {
            const w = Number(set.weight) || 0;
            const r = Number(set.reps) || 0;
            const score = w > 0 ? estimate1RM(w, r) : r;
            best = Math.max(best, score);
          }
        }
      }
    }
    return best;
  }

  function computeBMI(weight, height, unit) {
    if (!weight || !height || height <= 0) return null;
    if (unit === 'kg') {
      const m = height / 100;
      return round1(weight / (m * m));
    }
    return round1((weight / (height * height)) * 703);
  }

  /* ---- Daily Walks & Runs Helpers ---- */
  function summarizeActivities(activities) {
    let walks = 0;
    let runs = 0;
    let totalMin = 0;
    let totalDist = 0;
    const days = new Set();
    for (const a of activities || []) {
      if (a.type === 'run') runs++;
      else walks++;
      totalMin += Number(a.durationMin) || 0;
      totalDist += Number(a.distance) || 0;
      if (a.date) days.add(a.date);
    }
    return {
      count: walks + runs,
      walks,
      runs,
      totalMin: Math.round(totalMin),
      totalDist: round1(totalDist),
      activeDays: days.size
    };
  }

  function formatActivityCounts(walks, runs) {
    const parts = [];
    if (walks > 0) parts.push(`${walks} ${walks === 1 ? 'walk' : 'walks'}`);
    if (runs > 0) parts.push(`${runs} ${runs === 1 ? 'run' : 'runs'}`);
    return parts.join(' · ');
  }

  function groupActivitiesByDate(activities) {
    const map = new Map();
    const sorted = [...(activities || [])].sort(
      (a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)
    );
    for (const item of sorted) {
      if (!map.has(item.date)) map.set(item.date, []);
      map.get(item.date).push(item);
    }
    return [...map.entries()].map(([date, items]) => ({
      date,
      items,
      summary: summarizeActivities(items)
    }));
  }

  return {
    SPLIT_META,
    SPLIT_ORDER,
    WEEKDAY_KEYS,
    WEEKDAY_SHORT,
    WEEKDAY_LONG,
    weekdayKeyOf,
    escapeHtml,
    uid,
    toDateKey,
    parseDateKey,
    todayKey,
    addDays,
    diffDays,
    formatDateLong,
    formatDateShort,
    formatDateMedium,
    formatRelativeDay,
    getGreeting,
    getWeekDates,
    round1,
    roundHalf,
    fmtWeight,
    fmtLift,
    fmtSigned,
    fmtNumber,
    convertWeight,
    convertDistance,
    convertHeight,
    distUnit,
    formatDuration,
    formatElapsed,
    formatSetTime,
    sortWeightsAsc,
    computeTrendSeries,
    computeStepsTrendSeries,
    getTargetWeightForDate,
    linearRegressionSlopePerDay,
    computeWeighInStreak,
    computeGoalSummary,
    evaluatePaceBand,
    estimate1RM,
    getNextSplit,
    getScheduledSplitForDate,
    summarizeWorkout,
    computeCompletionStats,
    getLastExerciseLog,
    getExerciseBestScore,
    computeBMI,
    summarizeActivities,
    formatActivityCounts,
    groupActivitiesByDate
  };
})();
