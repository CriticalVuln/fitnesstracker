/* ==========================================================================
   Cadence — Persistent LocalStorage Store & Data Operations
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.Store = (function () {
  const STORAGE_KEY = 'cadence_fitness_state_v1';
  const DRAFT_KEY = 'cadence_workout_draft_v1';
  const SNAPSHOTS_KEY = 'cadence_snapshots_v1';
  const HIDDEN_EXERCISES_KEY = 'cadence_hidden_exercises_v1';
  const MAX_SNAPSHOTS = 10;
  const U = window.Cadence.Utils;
  const Seed = window.Cadence.Seed;

  let state = null;
  let listeners = [];

  function safeRead(key) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function safeWrite(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {
      // Fallback gracefully in restricted environments
    }
  }

  function safeRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (_) {}
  }

  function normalizeState(raw) {
    const base = Seed.createEmptyState();
    if (!raw || typeof raw !== 'object') return Seed.createSampleState();
    return {
      version: 1,
      isDemo: Boolean(raw.isDemo),
      demoBannerDismissed: Boolean(raw.demoBannerDismissed),
      settings: { ...base.settings, ...(raw.settings || {}) },
      goal: {
        ...base.goal,
        ...(raw.goal || {}),
        milestoneRewards: {
          ...base.goal.milestoneRewards,
          ...((raw.goal && raw.goal.milestoneRewards) || {})
        }
      },
      weights: Array.isArray(raw.weights) ? raw.weights : [],
      workouts: Array.isArray(raw.workouts) ? raw.workouts : [],
      activities: Array.isArray(raw.activities) ? raw.activities : [],
      steps: Array.isArray(raw.steps) ? raw.steps : [],
      schedule: {
        mode: (raw.schedule && (raw.schedule.mode === 'rotation' || raw.schedule.mode === 'weekly'))
          ? raw.schedule.mode
          : base.schedule.mode,
        days: {
          ...base.schedule.days,
          ...((raw.schedule && raw.schedule.days) || {})
        }
      },
      templates: {
        ...base.templates,
        ...(raw.templates || {})
      }
    };
  }

  function init() {
    const stored = safeRead(STORAGE_KEY);
    if (stored) {
      state = normalizeState(stored);
    } else {
      state = Seed.createSampleState();
      safeWrite(STORAGE_KEY, state);
    }
  }

  function getState() {
    if (!state) init();
    return state;
  }

  function commit(meta = {}) {
    safeWrite(STORAGE_KEY, state);
    const info = { source: meta.source || 'local', silent: Boolean(meta.silent) };
    for (const fn of listeners) fn(state, info);
  }

  function applyRemoteState(remoteRaw) {
    if (!remoteRaw || typeof remoteRaw !== 'object') return;
    state = normalizeState(remoteRaw);
    commit({ source: 'remote', silent: false });
  }

  function subscribe(fn) {
    listeners.push(fn);
    return () => {
      listeners = listeners.filter(f => f !== fn);
    };
  }

  /* ---- Weight CRUD ---- */
  function upsertWeight({ id, date, weight, timeOfDay = 'morning', note = '' }) {
    const cleanWeight = U.round1(Number(weight));
    if (!date || !Number.isFinite(cleanWeight) || cleanWeight <= 0) return null;

    const existingIdx = id
      ? state.weights.findIndex(w => w.id === id)
      : state.weights.findIndex(w => w.date === date);

    const record = {
      id: existingIdx >= 0 ? state.weights[existingIdx].id : U.uid('w'),
      date,
      weight: cleanWeight,
      timeOfDay: timeOfDay || 'morning',
      note: (note || '').trim()
    };

    if (existingIdx >= 0) {
      // If editing changed the date onto another existing date, replace that duplicate too
      state.weights[existingIdx] = record;
      state.weights = state.weights.filter((w, i) => i === existingIdx || w.date !== date);
    } else {
      state.weights.push(record);
    }
    state.weights.sort((a, b) => a.date.localeCompare(b.date));
    commit();
    return record;
  }

  function deleteWeight(id) {
    state.weights = state.weights.filter(w => w.id !== id);
    commit();
  }

  /* ---- Workout CRUD ---- */
  function addWorkout(session) {
    const record = {
      id: session.id || U.uid('wk'),
      date: session.date || U.todayKey(),
      split: session.split || 'push',
      durationMin: session.durationMin === null || session.durationMin === undefined || session.durationMin === ''
        ? 0
        : Math.max(0, Math.round(Number(session.durationMin) || 0)),
      note: (session.note || '').trim(),
      createdAt: session.createdAt || Date.now(),
      exercises: (session.exercises || []).map(ex => {
        const clean = {
          name: ex.name.trim(),
          muscle: ex.muscle || '',
          type: ex.type || 'strength',
          sets: (ex.sets || []).map(s => ({ ...s }))
        };
        if (ex.category) clean.category = ex.category;
        return clean;
      })
    };
    const idx = state.workouts.findIndex(w => w.id === record.id);
    if (idx >= 0) {
      state.workouts[idx] = record;
    } else {
      state.workouts.push(record);
    }
    state.workouts.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    commit();
    return record;
  }

  function deleteWorkout(id) {
    state.workouts = state.workouts.filter(w => w.id !== id);
    commit();
  }

  /* ---- Daily Walks & Runs (Lightweight Activities, Separate from 4-Day Split) ---- */
  function upsertActivity(item) {
    if (!item.date) return null;
    const rawMin = item.durationMin;
    const parsedMin = rawMin === '' || rawMin === null || rawMin === undefined
      ? ''
      : Math.max(0, Math.round(Number(rawMin) || 0));
    const durationMin = parsedMin !== '' && parsedMin > 0 ? parsedMin : '';
    const rawDist = item.distance;
    const distance = rawDist === '' || rawDist === null || rawDist === undefined
      ? ''
      : Math.max(0, Number(rawDist) || 0);
    const existingIdx = item.id ? state.activities.findIndex(a => a.id === item.id) : -1;
    const record = {
      id: existingIdx >= 0 ? state.activities[existingIdx].id : U.uid('act'),
      date: item.date,
      type: item.type === 'run' ? 'run' : 'walk',
      durationMin,
      distance: distance === 0 && rawDist === '' ? '' : (distance > 0 ? distance : ''),
      note: (item.note || '').trim().slice(0, 80),
      createdAt: existingIdx >= 0 ? (state.activities[existingIdx].createdAt || Date.now()) : (item.createdAt || Date.now())
    };
    if (existingIdx >= 0) {
      state.activities[existingIdx] = record;
    } else {
      state.activities.push(record);
    }
    state.activities.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    commit();
    return record;
  }

  function deleteActivity(id) {
    state.activities = state.activities.filter(a => a.id !== id);
    commit();
  }

  /* ---- Daily Total Steps CRUD (One Entry Per Day) ---- */
  function upsertSteps({ id, date, steps, note = '' }) {
    const raw = Number(steps);
    if (!date || !Number.isFinite(raw) || raw < 0) return null;
    const cleanSteps = Math.max(0, Math.min(200000, Math.round(raw)));
    if (!Array.isArray(state.steps)) state.steps = [];

    const existingIdx = id
      ? state.steps.findIndex(s => s.id === id)
      : state.steps.findIndex(s => s.date === date);

    const record = {
      id: existingIdx >= 0 ? state.steps[existingIdx].id : U.uid('st'),
      date,
      steps: cleanSteps,
      note: (note || '').trim().slice(0, 120)
    };

    if (existingIdx >= 0) {
      state.steps[existingIdx] = record;
      state.steps = state.steps.filter((s, i) => i === existingIdx || s.date !== date);
    } else {
      state.steps.push(record);
    }
    state.steps.sort((a, b) => a.date.localeCompare(b.date));
    commit();
    return record;
  }

  function deleteSteps(id) {
    state.steps = (state.steps || []).filter(s => s.id !== id);
    commit();
  }

  function updateTemplate(split, exercises, opts = {}) {
    state.templates[split] = exercises.map(ex => ({ ...ex }));
    if (opts.silent) {
      commit({ source: 'local', silent: true });
    } else {
      commit();
    }
  }

  function resetTemplates() {
    createSnapshot('Before resetting default routines', { silent: true });
    const defaults = Seed.getDefaultTemplates();
    if (state.settings.unit === 'kg') {
      for (const split of U.SPLIT_ORDER) {
        defaults[split] = defaults[split].map(ex => ({
          ...ex,
          defaultWeight: ex.defaultWeight ? U.convertWeight(ex.defaultWeight, 'lbs', 'kg', 'lift') : ex.defaultWeight,
          defaultDist: ex.defaultDist ? U.convertDistance(ex.defaultDist, 'lbs', 'kg') : ex.defaultDist
        }));
      }
    }
    state.templates = defaults;
    commit();
  }

  /* ---- Hidden / Deleted Exercise Choices (Exercises Dropdown & Default Library) ---- */
  function getHiddenExercises() {
    const raw = safeRead(HIDDEN_EXERCISES_KEY);
    return Array.isArray(raw) ? raw.filter(x => typeof x === 'string' && x.trim()) : [];
  }

  function isExerciseHidden(name) {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return false;
    return getHiddenExercises().includes(key);
  }

  function hideExercise(name) {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return false;
    const cur = getHiddenExercises();
    if (!cur.includes(key)) {
      cur.push(key);
      safeWrite(HIDDEN_EXERCISES_KEY, cur);
      for (const fn of listeners) fn(state, { source: 'remote', silent: false });
    }
    return true;
  }

  function unhideExercise(name) {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return false;
    const cur = getHiddenExercises();
    if (!cur.includes(key)) return false;
    const next = cur.filter(k => k !== key);
    safeWrite(HIDDEN_EXERCISES_KEY, next);
    for (const fn of listeners) fn(state, { source: 'remote', silent: false });
    return true;
  }

  function resetHiddenExercises() {
    safeWrite(HIDDEN_EXERCISES_KEY, []);
    for (const fn of listeners) fn(state, { source: 'remote', silent: false });
  }

  /* ---- Draft Workout Persistence ---- */
  function getDraft() {
    return safeRead(DRAFT_KEY);
  }

  function saveDraft(draft) {
    if (!draft) safeRemove(DRAFT_KEY);
    else safeWrite(DRAFT_KEY, draft);
  }

  /* ---- Goal & Settings ---- */
  function updateGoal(patch) {
    state.goal = {
      ...state.goal,
      ...patch,
      milestoneRewards: {
        ...state.goal.milestoneRewards,
        ...(patch.milestoneRewards || {})
      }
    };
    commit();
  }

  function updateSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    commit();
  }

  function updateSchedule(patch) {
    const cur = state.schedule || Seed.getDefaultSchedule();
    state.schedule = {
      mode: patch.mode || cur.mode,
      days: {
        ...cur.days,
        ...(patch.days || {})
      }
    };
    commit();
  }

  function dismissDemoBanner() {
    state.demoBannerDismissed = true;
    commit();
  }

  function setUnit(newUnit) {
    const oldUnit = state.settings.unit;
    if (newUnit === oldUnit || (newUnit !== 'lbs' && newUnit !== 'kg')) return;

    state.settings.unit = newUnit;
    if (state.settings.height) {
      state.settings.height = U.convertHeight(state.settings.height, oldUnit, newUnit);
    }
    state.goal.startWeight = U.convertWeight(state.goal.startWeight, oldUnit, newUnit, 'body');
    state.goal.targetWeight = U.convertWeight(state.goal.targetWeight, oldUnit, newUnit, 'body');

    state.weights = state.weights.map(w => ({
      ...w,
      weight: U.convertWeight(w.weight, oldUnit, newUnit, 'body')
    }));

    state.workouts = state.workouts.map(wk => ({
      ...wk,
      exercises: (wk.exercises || []).map(ex => ({
        ...ex,
        sets: (ex.sets || []).map(s => {
          if (ex.type === 'cardio') {
            return { ...s, distance: s.distance !== '' && s.distance !== undefined ? U.convertDistance(s.distance, oldUnit, newUnit) : s.distance };
          }
          if (ex.type === 'timed') return s;
          return { ...s, weight: s.weight ? U.convertWeight(s.weight, oldUnit, newUnit, 'lift') : s.weight };
        })
      }))
    }));

    state.activities = (state.activities || []).map(a => ({
      ...a,
      distance: a.distance !== '' && a.distance !== undefined && a.distance !== null
        ? U.convertDistance(a.distance, oldUnit, newUnit)
        : a.distance
    }));

    for (const split of U.SPLIT_ORDER) {
      state.templates[split] = (state.templates[split] || []).map(ex => ({
        ...ex,
        defaultWeight: ex.defaultWeight ? U.convertWeight(ex.defaultWeight, oldUnit, newUnit, 'lift') : ex.defaultWeight,
        defaultDist: ex.defaultDist ? U.convertDistance(ex.defaultDist, oldUnit, newUnit) : ex.defaultDist,
        defaultSetList: Array.isArray(ex.defaultSetList)
          ? ex.defaultSetList.map(s => {
              if (ex.type === 'cardio' && s.distance) return { ...s, distance: U.convertDistance(s.distance, oldUnit, newUnit) };
              if (ex.type === 'strength' && s.weight) return { ...s, weight: U.convertWeight(s.weight, oldUnit, newUnit, 'lift') };
              return { ...s };
            })
          : ex.defaultSetList
      }));
    }

    // Also convert saved workout draft if present
    const draft = getDraft();
    if (draft && draft.exercises) {
      draft.exercises = draft.exercises.map(ex => ({
        ...ex,
        sets: (ex.sets || []).map(s => {
          if (ex.type === 'cardio' && s.distance) {
            return { ...s, distance: U.convertDistance(s.distance, oldUnit, newUnit) };
          }
          if (ex.type === 'strength' && s.weight) {
            return { ...s, weight: U.convertWeight(s.weight, oldUnit, newUnit, 'lift') };
          }
          return s;
        })
      }));
      saveDraft(draft);
    }

    commit();
  }

  /* ---- Restore Points (Automatic & Manual Snapshots) ---- */
  function getSnapshots() {
    const raw = safeRead(SNAPSHOTS_KEY);
    return Array.isArray(raw) ? raw : [];
  }

  function writeSnapshots(list) {
    let trimmed = list.slice(0, MAX_SNAPSHOTS);
    if (trimmed.length === 0) {
      safeWrite(SNAPSHOTS_KEY, []);
      return true;
    }
    while (trimmed.length > 0) {
      try {
        window.localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(trimmed));
        return true;
      } catch (_) {
        trimmed = trimmed.slice(0, -1);
      }
    }
    return false;
  }

  function createSnapshot(reason = 'Manual checkpoint', opts = {}) {
    if (!state) return null;
    const snap = {
      id: U.uid('snap'),
      createdAt: Date.now(),
      reason: String(reason || 'Manual checkpoint').trim().slice(0, 60),
      summary: {
        weights: (state.weights || []).length,
        workouts: (state.workouts || []).length,
        activities: (state.activities || []).length,
        steps: (state.steps || []).length,
        unit: (state.settings && state.settings.unit) || 'lbs',
        isDemo: Boolean(state.isDemo)
      },
      data: JSON.parse(JSON.stringify(state))
    };
    const list = [snap, ...getSnapshots()];
    writeSnapshots(list);
    if (!opts.silent) {
      for (const fn of listeners) fn(state);
    }
    return snap;
  }

  function restoreSnapshot(id) {
    const list = getSnapshots();
    const target = list.find(s => s.id === id);
    if (!target || !target.data) return false;
    // Save current state first so even a revert can be undone
    createSnapshot('Before reverting to checkpoint', { silent: true });
    state = normalizeState(target.data);
    saveDraft(null);
    commit();
    return true;
  }

  function deleteSnapshot(id) {
    const next = getSnapshots().filter(s => s.id !== id);
    writeSnapshots(next);
    for (const fn of listeners) fn(state);
  }

  /* ---- Data Lifecycle ---- */
  function startFresh(customGoal, opts = {}) {
    if ((state.weights && state.weights.length) || (state.workouts && state.workouts.length) || (state.activities && state.activities.length) || (state.steps && state.steps.length)) {
      createSnapshot(state.isDemo ? 'Before clearing sample data' : 'Before "Start fresh"', { silent: true });
    }
    const unit = state.settings.unit;
    const prevSettings = { ...state.settings };
    const prevSchedule = JSON.parse(JSON.stringify(state.schedule || Seed.getDefaultSchedule()));
    const prevTemplates = JSON.parse(JSON.stringify(state.templates || Seed.getDefaultTemplates()));
    const fresh = Seed.createEmptyState();
    fresh.settings = prevSettings;
    fresh.schedule = prevSchedule;
    fresh.templates = prevTemplates;
    if (unit === 'kg') {
      fresh.goal.startWeight = U.convertWeight(fresh.goal.startWeight, 'lbs', 'kg', 'body');
      fresh.goal.targetWeight = U.convertWeight(fresh.goal.targetWeight, 'lbs', 'kg', 'body');
    }
    if (customGoal) {
      fresh.goal = {
        ...fresh.goal,
        ...customGoal,
        milestoneRewards: { 25: '', 50: '', 75: '', 100: '' }
      };
    }
    if (opts.logStartWeight && fresh.goal.startWeight > 0) {
      fresh.weights.push({
        id: U.uid('w'),
        date: fresh.goal.startDate || U.todayKey(),
        weight: U.round1(Number(fresh.goal.startWeight)),
        timeOfDay: new Date().getHours() < 12 ? 'morning' : (new Date().getHours() < 17 ? 'afternoon' : 'evening'),
        note: 'Starting weight'
      });
    }
    state = fresh;
    saveDraft(null);
    commit();
  }

  function loadSampleData() {
    if (!state.isDemo && ((state.weights && state.weights.length) || (state.workouts && state.workouts.length) || (state.activities && state.activities.length))) {
      createSnapshot('Before loading sample data', { silent: true });
    }
    const lastBackupAt = state.settings && state.settings.lastBackupAt;
    state = Seed.createSampleState();
    if (lastBackupAt) state.settings.lastBackupAt = lastBackupAt;
    saveDraft(null);
    commit();
  }

  function exportJson() {
    const nowIso = new Date().toISOString();
    state.settings.lastBackupAt = nowIso;
    safeWrite(STORAGE_KEY, state);
    const payload = {
      ...state,
      app: 'Cadence',
      exportedAt: nowIso
    };
    for (const fn of listeners) fn(state);
    return JSON.stringify(payload, null, 2);
  }

  function exportWeightsCsv() {
    const series = U.computeTrendSeries(state.weights);
    const unit = state.settings.unit;
    const rows = [`date,weight_${unit},trend_7d_${unit},daily_target_${unit},time_of_day,note`];
    for (const e of series) {
      const target = U.getTargetWeightForDate(state.goal, e.date);
      const safeNote = `"${String(e.note || '').replace(/"/g, '""')}"`;
      rows.push(`${e.date},${U.fmtWeight(e.weight)},${U.fmtWeight(e.trend)},${U.fmtWeight(target)},${e.timeOfDay || ''},${safeNote}`);
    }
    return rows.join('\n');
  }

  function inspectBackupJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    const data = parsed && parsed.state && Array.isArray(parsed.state.weights) ? parsed.state : parsed;
    if (!data || typeof data !== 'object' || !Array.isArray(data.weights)) {
      throw new Error('This file is not a valid Cadence backup file.');
    }
    const unit = (data.settings && data.settings.unit) || 'lbs';
    return {
      weightsCount: data.weights.length,
      workoutsCount: Array.isArray(data.workouts) ? data.workouts.length : 0,
      activitiesCount: Array.isArray(data.activities) ? data.activities.length : 0,
      stepsCount: Array.isArray(data.steps) ? data.steps.length : 0,
      unit,
      exportedAt: parsed.exportedAt || null,
      goalMode: (data.goal && data.goal.mode) || 'lose',
      startWeight: data.goal ? data.goal.startWeight : null,
      targetWeight: data.goal ? data.goal.targetWeight : null
    };
  }

  function importJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    const data = parsed && parsed.state && Array.isArray(parsed.state.weights) ? parsed.state : parsed;
    if (!data || typeof data !== 'object' || !Array.isArray(data.weights)) {
      throw new Error('This file is not a valid Cadence backup file.');
    }
    createSnapshot('Before restoring backup file', { silent: true });
    state = normalizeState({ ...data, isDemo: false, demoBannerDismissed: true });
    saveDraft(null);
    commit();
  }

  init();

  return {
    getState,
    subscribe,
    applyRemoteState,
    upsertWeight,
    deleteWeight,
    addWorkout,
    deleteWorkout,
    upsertActivity,
    deleteActivity,
    upsertSteps,
    deleteSteps,
    updateTemplate,
    resetTemplates,
    getDraft,
    saveDraft,
    getHiddenExercises,
    isExerciseHidden,
    hideExercise,
    unhideExercise,
    resetHiddenExercises,
    updateGoal,
    updateSettings,
    updateSchedule,
    dismissDemoBanner,
    setUnit,
    getSnapshots,
    createSnapshot,
    restoreSnapshot,
    deleteSnapshot,
    startFresh,
    loadSampleData,
    exportJson,
    exportWeightsCsv,
    inspectBackupJson,
    importJson
  };
})();
