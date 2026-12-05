/* ==========================================================================
   Cadence — Firebase Auth (Google Sign-In) & Cloud Firestore Two-Way Sync
   Zero-build modular Web SDK loaded dynamically from Google's official CDN.
   Gracefully stays local-only over file:// or when offline.
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.Cloud = (function () {
  const U = window.Cadence.Utils;
  const Store = window.Cadence.Store;
  const Seed = window.Cadence.Seed;

  const SDK_VERSION = '13.4.0';
  const SYNCED_UID_KEY = 'cadence_synced_uid_v1';
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const VALID_SPLITS = new Set(['push', 'pull', 'legs', 'core']);
  const VALID_DAY_VALS = new Set(['push', 'pull', 'legs', 'core', 'rest']);
  const VALID_TIMES = new Set(['morning', 'afternoon', 'evening', '']);
  const VALID_MODES = new Set(['lose', 'gain', 'maintain']);
  const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBx4bJUsUugNaTcViO15JUyHU8fDcI6MNc',
    authDomain: 'cadence-d042a.firebaseapp.com',
    projectId: 'cadence-d042a',
    storageBucket: 'cadence-d042a.firebasestorage.app',
    messagingSenderId: '434170618065',
    appId: '1:434170618065:web:371300283f391ccab665f0',
    measurementId: 'G-M9X04DMX3R'
  };

  let appMod = null;
  let authMod = null;
  let fsMod = null;
  let fbApp = null;
  let auth = null;
  let db = null;

  let initialized = false;
  let initPromise = null;
  let statusListeners = [];
  let unsubAuth = null;
  let unsubSnapshots = [];
  let unsubStore = null;

  let pushTimer = null;
  let pushInFlight = false;
  let pushQueued = false;
  let suppressLocalPush = false;
  let explicitSignInRequested = false;

  // In-memory mirrors of the last known Firestore state for diff-only writes
  let activeUid = null;
  let syncedProfile = null;
  let syncedWeights = new Map();
  let syncedWorkouts = new Map();
  let syncedActivities = new Map();
  let syncedSteps = new Map();

  let status = {
    supported: false,
    ready: false,
    user: null,
    syncState: 'local', // 'local' | 'initializing' | 'signed_out' | 'syncing' | 'synced' | 'offline' | 'error'
    lastSyncedAt: null,
    error: '',
    errorCode: ''
  };

  function isHttpOrigin() {
    const p = window.location.protocol;
    return p === 'http:' || p === 'https:';
  }

  function safeStorageGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }

  function safeStorageSet(key, val) {
    try {
      if (val === null || val === undefined) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, String(val));
    } catch (_) {}
  }

  function emitStatus(patch) {
    status = { ...status, ...patch };
    const snap = getStatus();
    for (const fn of statusListeners) {
      try { fn(snap); } catch (_) {}
    }
  }

  function getStatus() {
    return {
      ...status,
      user: status.user ? { ...status.user } : null
    };
  }

  function subscribe(fn) {
    statusListeners.push(fn);
    return () => {
      statusListeners = statusListeners.filter(f => f !== fn);
    };
  }

  /* ---- Deep Sanitizers Matching firestore.rules Exactly ---- */
  function stripUndefined(val) {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (typeof val === 'string' || typeof val === 'boolean') return val;
    if (Array.isArray(val)) {
      const out = [];
      for (const item of val) {
        const cleaned = stripUndefined(item);
        if (cleaned !== undefined) out.push(cleaned);
      }
      return out;
    }
    if (typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        const cleaned = stripUndefined(v);
        if (cleaned !== undefined) out[k] = cleaned;
      }
      return out;
    }
    return undefined;
  }

  function cleanDateKey(val, fallback) {
    const s = String(val || '').trim();
    return DATE_RE.test(s) ? s : fallback;
  }

  function clampNum(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function serializeProfile(st, updatedAt) {
    const base = Seed.createEmptyState();
    const s = { ...base.settings, ...(st.settings || {}) };
    const g = { ...base.goal, ...(st.goal || {}) };
    const sc = st.schedule || base.schedule;
    const t = st.templates || base.templates;

    let cleanHeight = '';
    if (s.height !== '' && s.height !== null && s.height !== undefined) {
      const hNum = Number(s.height);
      if (Number.isFinite(hNum) && hNum >= 0 && hNum <= 300) {
        cleanHeight = hNum;
      } else {
        cleanHeight = String(s.height).slice(0, 16);
      }
    }

    const mrRaw = (g.milestoneRewards && typeof g.milestoneRewards === 'object') ? g.milestoneRewards : {};
    const milestoneRewards = {
      '25': String(mrRaw['25'] || '').slice(0, 120),
      '50': String(mrRaw['50'] || '').slice(0, 120),
      '75': String(mrRaw['75'] || '').slice(0, 120),
      '100': String(mrRaw['100'] || '').slice(0, 120)
    };

    const daysRaw = (sc && sc.days && typeof sc.days === 'object') ? sc.days : base.schedule.days;
    const days = {};
    for (const d of DAY_KEYS) {
      const v = String(daysRaw[d] || base.schedule.days[d] || 'rest');
      days[d] = VALID_DAY_VALS.has(v) ? v : 'rest';
    }

    const templates = {};
    for (const sp of ['push', 'pull', 'legs', 'core']) {
      const list = Array.isArray(t[sp]) ? t[sp] : (base.templates[sp] || []);
      templates[sp] = stripUndefined(list.slice(0, 40));
    }

    const startW = clampNum(g.startWeight, 1, 1999, 180);
    const targetW = clampNum(g.targetWeight, 1, 1999, 170);

    return {
      version: 1,
      isDemo: Boolean(st.isDemo),
      demoBannerDismissed: Boolean(st.demoBannerDismissed),
      settings: {
        name: String(s.name || '').slice(0, 64),
        unit: s.unit === 'kg' ? 'kg' : 'lbs',
        height: cleanHeight,
        showBmi: Boolean(s.showBmi),
        weeklyWorkoutGoal: Math.round(clampNum(s.weeklyWorkoutGoal, 1, 7, 4)),
        weeklyWeighGoal: Math.round(clampNum(s.weeklyWeighGoal, 1, 7, 7)),
        lastBackupAt: s.lastBackupAt ? String(s.lastBackupAt).slice(0, 64) : null
      },
      goal: {
        mode: VALID_MODES.has(g.mode) ? g.mode : 'lose',
        startWeight: startW,
        targetWeight: targetW,
        startDate: cleanDateKey(g.startDate, U.todayKey()),
        targetDate: cleanDateKey(g.targetDate, U.addDays(U.todayKey(), 70)),
        milestoneRewards
      },
      schedule: {
        mode: sc && sc.mode === 'rotation' ? 'rotation' : 'weekly',
        days
      },
      templates,
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now()
    };
  }

  function serializeWeight(w, updatedAt) {
    if (!w || typeof w !== 'object') return null;
    const id = String(w.id || '').trim().slice(0, 64);
    const date = cleanDateKey(w.date, '');
    const weight = Number(w.weight);
    const rounded = U.round1(weight);
    if (!id || !date || !Number.isFinite(rounded) || rounded <= 0 || rounded >= 2000) return null;
    const tod = String(w.timeOfDay || '');
    return {
      id,
      date,
      weight: rounded,
      timeOfDay: VALID_TIMES.has(tod) ? tod : 'morning',
      note: String(w.note || '').slice(0, 200),
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now()
    };
  }

  function serializeWorkout(wk, updatedAt) {
    if (!wk || typeof wk !== 'object') return null;
    const id = String(wk.id || '').trim().slice(0, 64);
    const date = cleanDateKey(wk.date, '');
    if (!id || !date) return null;
    const split = VALID_SPLITS.has(wk.split) ? wk.split : 'push';
    return {
      id,
      date,
      split,
      durationMin: Math.round(clampNum(wk.durationMin, 0, 1440, 0)),
      note: String(wk.note || '').slice(0, 500),
      createdAt: Math.max(0, Number(wk.createdAt) || Date.now()),
      exercises: stripUndefined((Array.isArray(wk.exercises) ? wk.exercises : []).slice(0, 50)),
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now()
    };
  }

  function serializeActivity(a, updatedAt) {
    if (!a || typeof a !== 'object') return null;
    const id = String(a.id || '').trim().slice(0, 64);
    const date = cleanDateKey(a.date, '');
    if (!id || !date) return null;
    const durationMin = (a.durationMin === '' || a.durationMin === null || a.durationMin === undefined)
      ? ''
      : Math.round(clampNum(a.durationMin, 0, 1440, 0));
    const distance = (a.distance === '' || a.distance === null || a.distance === undefined)
      ? ''
      : clampNum(a.distance, 0, 500, 0);
    return {
      id,
      date,
      type: a.type === 'run' ? 'run' : 'walk',
      durationMin,
      distance,
      note: String(a.note || '').slice(0, 200),
      createdAt: Math.max(0, Number(a.createdAt) || Date.now()),
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now()
    };
  }

  function serializeStep(st, updatedAt) {
    if (!st || typeof st !== 'object') return null;
    const id = String(st.id || '').trim().slice(0, 64);
    const date = cleanDateKey(st.date, '');
    const stepsNum = Number(st.steps);
    if (!id || !date || !Number.isFinite(stepsNum) || stepsNum < 0) return null;
    return {
      id,
      date,
      steps: Math.max(0, Math.min(200000, Math.round(stepsNum))),
      note: String(st.note || '').slice(0, 200),
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now()
    };
  }

  function fpProfile(st) {
    return JSON.stringify(serializeProfile(st, 0));
  }

  function fpWeight(w) {
    const s = serializeWeight(w, 0);
    return s ? JSON.stringify(s) : '';
  }

  function fpWorkout(wk) {
    const s = serializeWorkout(wk, 0);
    return s ? JSON.stringify(s) : '';
  }

  function fpActivity(a) {
    const s = serializeActivity(a, 0);
    return s ? JSON.stringify(s) : '';
  }

  function fpStep(st) {
    const s = serializeStep(st, 0);
    return s ? JSON.stringify(s) : '';
  }

  function fpState(st) {
    const wList = (st.weights || []).map(fpWeight).filter(Boolean).sort();
    const wkList = (st.workouts || []).map(fpWorkout).filter(Boolean).sort();
    const aList = (st.activities || []).map(fpActivity).filter(Boolean).sort();
    const sList = (st.steps || []).map(fpStep).filter(Boolean).sort();
    return `${fpProfile(st)}|${wList.join(';')}|${wkList.join(';')}|${aList.join(';')}|${sList.join(';')}`;
  }

  function hasNonSeedLocalRecords(st) {
    if (!st) return false;
    const anyCustomWeight = (st.weights || []).some(w => w.id && !String(w.id).startsWith('w_seed_'));
    const anyCustomWorkout = (st.workouts || []).some(wk => wk.id && !String(wk.id).startsWith('wk_seed_'));
    const anyCustomActivity = (st.activities || []).some(a => a.id && !String(a.id).startsWith('act_seed_'));
    const anyCustomStep = (st.steps || []).some(s => s.id && !String(s.id).startsWith('st_seed_'));
    return anyCustomWeight || anyCustomWorkout || anyCustomActivity || anyCustomStep;
  }

  function isRealUserState(st) {
    if (!st) return false;
    if (!st.isDemo) return true;
    return hasNonSeedLocalRecords(st);
  }

  function hasAnyData(st) {
    return Boolean(
      (st.weights && st.weights.length) ||
      (st.workouts && st.workouts.length) ||
      (st.activities && st.activities.length) ||
      (st.steps && st.steps.length)
    );
  }

  /* ---- Firestore Doc / Batch Helpers ---- */
  function userDocRef(uid) {
    return fsMod.doc(db, 'users', uid);
  }

  function subColRef(uid, name) {
    return fsMod.collection(db, 'users', uid, name);
  }

  function subDocRef(uid, name, id) {
    return fsMod.doc(db, 'users', uid, name, id);
  }

  async function commitOps(ops) {
    if (!ops.length) return;
    const CHUNK = 350;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const slice = ops.slice(i, i + CHUNK);
      const batch = fsMod.writeBatch(db);
      for (const op of slice) {
        if (op.type === 'set') batch.set(op.ref, op.data);
        else if (op.type === 'delete') batch.delete(op.ref);
      }
      await batch.commit();
    }
  }

  function stripUpdatedAt(docData) {
    if (!docData || typeof docData !== 'object') return docData;
    const copy = { ...docData };
    delete copy.updatedAt;
    return copy;
  }

  function buildStateFromMirrors() {
    if (!syncedProfile) return null;
    const weights = Array.from(syncedWeights.values())
      .map(stripUpdatedAt)
      .sort((a, b) => a.date.localeCompare(b.date));
    const workouts = Array.from(syncedWorkouts.values())
      .map(stripUpdatedAt)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    const activities = Array.from(syncedActivities.values())
      .map(stripUpdatedAt)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    const steps = Array.from(syncedSteps.values())
      .map(stripUpdatedAt)
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      version: 1,
      isDemo: Boolean(syncedProfile.isDemo),
      demoBannerDismissed: Boolean(syncedProfile.demoBannerDismissed),
      settings: { ...(syncedProfile.settings || {}) },
      goal: { ...(syncedProfile.goal || {}) },
      schedule: { ...(syncedProfile.schedule || {}) },
      templates: { ...(syncedProfile.templates || {}) },
      weights,
      workouts,
      activities,
      steps
    };
  }

  function setMirrorsFromState(st, now) {
    syncedProfile = serializeProfile(st, now);
    syncedWeights = new Map();
    for (const w of (st.weights || [])) {
      const sw = serializeWeight(w, now);
      if (sw) syncedWeights.set(sw.id, sw);
    }
    syncedWorkouts = new Map();
    for (const wk of (st.workouts || [])) {
      const swk = serializeWorkout(wk, now);
      if (swk) syncedWorkouts.set(swk.id, swk);
    }
    syncedActivities = new Map();
    for (const a of (st.activities || [])) {
      const sa = serializeActivity(a, now);
      if (sa) syncedActivities.set(sa.id, sa);
    }
    syncedSteps = new Map();
    for (const s of (st.steps || [])) {
      const ss = serializeStep(s, now);
      if (ss) syncedSteps.set(ss.id, ss);
    }
  }

  function buildDiffOps(uid, targetState, now) {
    const ops = [];
    const nextProfile = serializeProfile(targetState, now);

    if (!syncedProfile || fpProfile(syncedProfile) !== fpProfile(nextProfile)) {
      ops.push({ type: 'set', ref: userDocRef(uid), data: nextProfile });
    }

    // Weights diff
    const nextWeights = new Map();
    for (const w of (targetState.weights || [])) {
      const sw = serializeWeight(w, now);
      if (sw) nextWeights.set(sw.id, sw);
    }
    for (const [id, sw] of nextWeights.entries()) {
      const prev = syncedWeights.get(id);
      if (!prev || fpWeight(prev) !== fpWeight(sw)) {
        ops.push({ type: 'set', ref: subDocRef(uid, 'weights', id), data: sw });
      }
    }
    for (const id of syncedWeights.keys()) {
      if (!nextWeights.has(id)) {
        ops.push({ type: 'delete', ref: subDocRef(uid, 'weights', id) });
      }
    }

    // Workouts diff
    const nextWorkouts = new Map();
    for (const wk of (targetState.workouts || [])) {
      const swk = serializeWorkout(wk, now);
      if (swk) nextWorkouts.set(swk.id, swk);
    }
    for (const [id, swk] of nextWorkouts.entries()) {
      const prev = syncedWorkouts.get(id);
      if (!prev || fpWorkout(prev) !== fpWorkout(swk)) {
        ops.push({ type: 'set', ref: subDocRef(uid, 'workouts', id), data: swk });
      }
    }
    for (const id of syncedWorkouts.keys()) {
      if (!nextWorkouts.has(id)) {
        ops.push({ type: 'delete', ref: subDocRef(uid, 'workouts', id) });
      }
    }

    // Activities diff
    const nextActivities = new Map();
    for (const a of (targetState.activities || [])) {
      const sa = serializeActivity(a, now);
      if (sa) nextActivities.set(sa.id, sa);
    }
    for (const [id, sa] of nextActivities.entries()) {
      const prev = syncedActivities.get(id);
      if (!prev || fpActivity(prev) !== fpActivity(sa)) {
        ops.push({ type: 'set', ref: subDocRef(uid, 'activities', id), data: sa });
      }
    }
    for (const id of syncedActivities.keys()) {
      if (!nextActivities.has(id)) {
        ops.push({ type: 'delete', ref: subDocRef(uid, 'activities', id) });
      }
    }

    // Steps diff
    const nextSteps = new Map();
    for (const s of (targetState.steps || [])) {
      const ss = serializeStep(s, now);
      if (ss) nextSteps.set(ss.id, ss);
    }
    for (const [id, ss] of nextSteps.entries()) {
      const prev = syncedSteps.get(id);
      if (!prev || fpStep(prev) !== fpStep(ss)) {
        ops.push({ type: 'set', ref: subDocRef(uid, 'steps', id), data: ss });
      }
    }
    for (const id of syncedSteps.keys()) {
      if (!nextSteps.has(id)) {
        ops.push({ type: 'delete', ref: subDocRef(uid, 'steps', id) });
      }
    }

    return { ops, nextProfile, nextWeights, nextWorkouts, nextActivities, nextSteps };
  }

  function mergeStates(cloudState, localState) {
    // Union records by id (and dedupe weights by date, preferring cloud on exact date collision)
    const weightByDate = new Map();
    for (const w of (localState.weights || [])) {
      if (w && w.date) weightByDate.set(w.date, w);
    }
    for (const w of (cloudState.weights || [])) {
      if (w && w.date) weightByDate.set(w.date, w);
    }
    const weights = Array.from(weightByDate.values()).sort((a, b) => a.date.localeCompare(b.date));

    const workoutMap = new Map();
    for (const wk of (localState.workouts || [])) {
      if (wk && wk.id) workoutMap.set(wk.id, wk);
    }
    for (const wk of (cloudState.workouts || [])) {
      if (wk && wk.id) workoutMap.set(wk.id, wk);
    }
    const workouts = Array.from(workoutMap.values())
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

    const actMap = new Map();
    for (const a of (localState.activities || [])) {
      if (a && a.id) actMap.set(a.id, a);
    }
    for (const a of (cloudState.activities || [])) {
      if (a && a.id) actMap.set(a.id, a);
    }
    const activities = Array.from(actMap.values())
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

    const stepsByDate = new Map();
    for (const s of (localState.steps || [])) {
      if (s && s.date) stepsByDate.set(s.date, s);
    }
    for (const s of (cloudState.steps || [])) {
      if (s && s.date) stepsByDate.set(s.date, s);
    }
    const steps = Array.from(stepsByDate.values()).sort((a, b) => a.date.localeCompare(b.date));

    return {
      ...cloudState,
      isDemo: false,
      demoBannerDismissed: true,
      weights,
      workouts,
      activities,
      steps
    };
  }

  function clearRealtimeListeners() {
    for (const unsub of unsubSnapshots) {
      try { unsub(); } catch (_) {}
    }
    unsubSnapshots = [];
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    pushInFlight = false;
    pushQueued = false;
  }

  function humanizeError(err) {
    const code = (err && err.code) || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { code, message: '', silent: true };
    }
    if (code === 'auth/unauthorized-domain') {
      const host = window.location.hostname || 'this domain';
      return {
        code,
        message: `"${host}" needs to be added under Firebase Console → Authentication → Settings → Authorized domains.`
      };
    }
    if (code === 'auth/network-request-failed' || code === 'unavailable') {
      return { code, message: 'No internet connection — changes are saved locally and will sync when you reconnect.' };
    }
    if (code === 'permission-denied') {
      return { code, message: 'Cloud sync permission denied. Try signing out and back in.' };
    }
    return {
      code,
      message: (err && err.message) ? err.message : 'Cloud sync encountered an unexpected error.'
    };
  }

  async function flushPush() {
    if (!activeUid || !db || suppressLocalPush) return;
    if (pushInFlight) {
      pushQueued = true;
      return;
    }

    const uid = activeUid;
    const current = Store.getState();
    const now = Date.now();
    const { ops, nextProfile, nextWeights, nextWorkouts, nextActivities, nextSteps } = buildDiffOps(uid, current, now);

    if (!ops.length) {
      if (status.syncState === 'syncing') {
        emitStatus({ syncState: navigator.onLine ? 'synced' : 'offline', lastSyncedAt: Date.now(), error: '', errorCode: '' });
      }
      return;
    }

    pushInFlight = true;
    emitStatus({ syncState: navigator.onLine ? 'syncing' : 'offline', error: '', errorCode: '' });

    try {
      await commitOps(ops);
      if (activeUid === uid) {
        syncedProfile = nextProfile;
        syncedWeights = nextWeights;
        syncedWorkouts = nextWorkouts;
        syncedActivities = nextActivities;
        syncedSteps = nextSteps;
        emitStatus({
          syncState: navigator.onLine ? 'synced' : 'offline',
          lastSyncedAt: Date.now(),
          error: '',
          errorCode: ''
        });
      }
    } catch (err) {
      const info = humanizeError(err);
      if (activeUid === uid) {
        const offline = !navigator.onLine || info.code === 'unavailable' || info.code === 'auth/network-request-failed';
        emitStatus({
          syncState: offline ? 'offline' : 'error',
          error: info.message,
          errorCode: info.code
        });
      }
    } finally {
      pushInFlight = false;
      if (pushQueued && activeUid === uid) {
        pushQueued = false;
        flushPush();
      }
    }
  }

  function schedulePush(delayMs = 320) {
    if (!activeUid || !db || suppressLocalPush) return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      flushPush();
    }, delayMs);
  }

  function applyMirrorToLocalIfChanged() {
    const combined = buildStateFromMirrors();
    if (!combined) return;
    const localNow = Store.getState();
    if (fpState(combined) === fpState(localNow)) return;
    suppressLocalPush = true;
    try {
      Store.applyRemoteState(combined);
    } finally {
      suppressLocalPush = false;
    }
  }

  function startRealtimeListeners(uid) {
    clearRealtimeListeners();

    const handleSnapshotError = (err) => {
      const info = humanizeError(err);
      if (activeUid !== uid) return;
      const offline = !navigator.onLine || info.code === 'unavailable';
      emitStatus({
        syncState: offline ? 'offline' : 'error',
        error: info.message,
        errorCode: info.code
      });
    };

    const uProfile = fsMod.onSnapshot(userDocRef(uid), (snap) => {
      if (activeUid !== uid) return;
      if (!snap.exists()) return;
      syncedProfile = snap.data();
      if (!snap.metadata.hasPendingWrites) {
        applyMirrorToLocalIfChanged();
        emitStatus({
          syncState: navigator.onLine ? 'synced' : 'offline',
          lastSyncedAt: Date.now(),
          error: '',
          errorCode: ''
        });
      }
    }, handleSnapshotError);

    const uWeights = fsMod.onSnapshot(subColRef(uid, 'weights'), (qs) => {
      if (activeUid !== uid) return;
      const next = new Map();
      qs.forEach(d => next.set(d.id, d.data()));
      syncedWeights = next;
      if (!qs.metadata.hasPendingWrites) {
        applyMirrorToLocalIfChanged();
        emitStatus({
          syncState: navigator.onLine ? 'synced' : 'offline',
          lastSyncedAt: Date.now(),
          error: '',
          errorCode: ''
        });
      }
    }, handleSnapshotError);

    const uWorkouts = fsMod.onSnapshot(subColRef(uid, 'workouts'), (qs) => {
      if (activeUid !== uid) return;
      const next = new Map();
      qs.forEach(d => next.set(d.id, d.data()));
      syncedWorkouts = next;
      if (!qs.metadata.hasPendingWrites) {
        applyMirrorToLocalIfChanged();
        emitStatus({
          syncState: navigator.onLine ? 'synced' : 'offline',
          lastSyncedAt: Date.now(),
          error: '',
          errorCode: ''
        });
      }
    }, handleSnapshotError);

    const uActivities = fsMod.onSnapshot(subColRef(uid, 'activities'), (qs) => {
      if (activeUid !== uid) return;
      const next = new Map();
      qs.forEach(d => next.set(d.id, d.data()));
      syncedActivities = next;
      if (!qs.metadata.hasPendingWrites) {
        applyMirrorToLocalIfChanged();
        emitStatus({
          syncState: navigator.onLine ? 'synced' : 'offline',
          lastSyncedAt: Date.now(),
          error: '',
          errorCode: ''
        });
      }
    }, handleSnapshotError);

    const uSteps = fsMod.onSnapshot(subColRef(uid, 'steps'), (qs) => {
      if (activeUid !== uid) return;
      const next = new Map();
      qs.forEach(d => next.set(d.id, d.data()));
      syncedSteps = next;
      if (!qs.metadata.hasPendingWrites) {
        applyMirrorToLocalIfChanged();
        emitStatus({
          syncState: navigator.onLine ? 'synced' : 'offline',
          lastSyncedAt: Date.now(),
          error: '',
          errorCode: ''
        });
      }
    }, handleSnapshotError);

    unsubSnapshots = [uProfile, uWeights, uWorkouts, uActivities, uSteps];
  }

  async function hydrateAndBindUser(fbUser) {
    const uid = fbUser.uid;
    activeUid = uid;
    clearRealtimeListeners();
    syncedProfile = null;
    syncedWeights = new Map();
    syncedWorkouts = new Map();
    syncedActivities = new Map();
    syncedSteps = new Map();

    const userSummary = {
      uid,
      displayName: fbUser.displayName || '',
      email: fbUser.email || '',
      photoURL: fbUser.photoURL || ''
    };

    emitStatus({
      ready: true,
      user: userSummary,
      syncState: 'syncing',
      error: '',
      errorCode: ''
    });

    const UI = window.Cadence.UI;
    const isFreshSignIn = explicitSignInRequested;
    explicitSignInRequested = false;

    try {
      const [profileSnap, weightsSnap, workoutsSnap, activitiesSnap, stepsSnap] = await Promise.all([
        fsMod.getDoc(userDocRef(uid)),
        fsMod.getDocs(subColRef(uid, 'weights')),
        fsMod.getDocs(subColRef(uid, 'workouts')),
        fsMod.getDocs(subColRef(uid, 'activities')),
        fsMod.getDocs(subColRef(uid, 'steps'))
      ]);

      if (activeUid !== uid) return;

      const cloudExists = profileSnap.exists();
      if (cloudExists) {
        syncedProfile = profileSnap.data();
      }
      weightsSnap.forEach(d => syncedWeights.set(d.id, d.data()));
      workoutsSnap.forEach(d => syncedWorkouts.set(d.id, d.data()));
      activitiesSnap.forEach(d => syncedActivities.set(d.id, d.data()));
      stepsSnap.forEach(d => syncedSteps.set(d.id, d.data()));

      const localState = Store.getState();
      const cloudState = cloudExists ? buildStateFromMirrors() : null;
      const prevSyncedUid = safeStorageGet(SYNCED_UID_KEY);
      const localIsReal = isRealUserState(localState);
      const cloudIsReal = cloudState ? isRealUserState(cloudState) : false;

      if (!cloudExists) {
        // Brand-new cloud account: upload current local browser data automatically
        const now = Date.now();
        // Pre-fill display name if empty and Google gave us a first name
        let uploadState = localState;
        if (!localState.settings.name && fbUser.displayName) {
          const firstName = fbUser.displayName.split(' ')[0].slice(0, 32);
          suppressLocalPush = true;
          try {
            Store.updateSettings({ name: firstName });
            uploadState = Store.getState();
          } finally {
            suppressLocalPush = false;
          }
        }
        const { ops, nextProfile, nextWeights, nextWorkouts, nextActivities, nextSteps } = buildDiffOps(uid, uploadState, now);
        await commitOps(ops);
        syncedProfile = nextProfile;
        syncedWeights = nextWeights;
        syncedWorkouts = nextWorkouts;
        syncedActivities = nextActivities;
        syncedSteps = nextSteps;
        if (UI && isFreshSignIn) {
          UI.toast(localIsReal ? 'Signed in — synced your local data to the cloud' : 'Signed in — cloud sync is active', 'cloud');
        }
      } else if (!cloudIsReal && localIsReal) {
        // Cloud only had demo/sample data, while this device has real user logs — real data wins!
        const now = Date.now();
        const { ops, nextProfile, nextWeights, nextWorkouts, nextActivities, nextSteps } = buildDiffOps(uid, localState, now);
        await commitOps(ops);
        syncedProfile = nextProfile;
        syncedWeights = nextWeights;
        syncedWorkouts = nextWorkouts;
        syncedActivities = nextActivities;
        syncedSteps = nextSteps;
        if (UI && isFreshSignIn) {
          UI.toast('Signed in — uploaded your local data to the cloud', 'cloud');
        }
      } else if (cloudIsReal && localIsReal && prevSyncedUid !== uid && hasAnyData(localState)) {
        // Both cloud and this newly signed-in browser have real data: save safety checkpoint & merge
        Store.createSnapshot('Before cloud sync merge', { silent: true });
        const merged = mergeStates(cloudState, localState);
        const now = Date.now();
        const { ops, nextProfile, nextWeights, nextWorkouts, nextActivities, nextSteps } = buildDiffOps(uid, merged, now);
        await commitOps(ops);
        syncedProfile = nextProfile;
        syncedWeights = nextWeights;
        syncedWorkouts = nextWorkouts;
        syncedActivities = nextActivities;
        syncedSteps = nextSteps;
        suppressLocalPush = true;
        try {
          Store.applyRemoteState(merged);
        } finally {
          suppressLocalPush = false;
        }
        if (UI && isFreshSignIn) {
          UI.toast('Signed in — merged local & cloud data', 'cloud');
        }
      } else {
        // Normal case: load cloud state cleanly (save safety snapshot first if local had unlinked real data)
        if (prevSyncedUid !== uid && localIsReal && hasAnyData(localState)) {
          Store.createSnapshot('Before cloud sync', { silent: true });
        }
        applyMirrorToLocalIfChanged();
        if (UI && isFreshSignIn) {
          UI.toast('Signed in — loaded your cloud data', 'cloud');
        }
      }

      safeStorageSet(SYNCED_UID_KEY, uid);
      startRealtimeListeners(uid);
      emitStatus({
        syncState: navigator.onLine ? 'synced' : 'offline',
        lastSyncedAt: Date.now(),
        error: '',
        errorCode: ''
      });
    } catch (err) {
      const info = humanizeError(err);
      if (activeUid === uid) {
        const offline = !navigator.onLine || info.code === 'unavailable' || info.code === 'auth/network-request-failed';
        emitStatus({
          syncState: offline ? 'offline' : 'error',
          error: info.message,
          errorCode: info.code
        });
        if (UI && isFreshSignIn && info.message) {
          UI.toast(info.message, 'x');
        }
      }
    }
  }

  async function init() {
    if (initialized) return initPromise;
    initialized = true;

    if (!isHttpOrigin()) {
      emitStatus({
        supported: false,
        ready: true,
        user: null,
        syncState: 'local',
        error: ''
      });
      return Promise.resolve();
    }

    emitStatus({
      supported: true,
      ready: false,
      syncState: 'initializing',
      error: ''
    });

    initPromise = (async () => {
      try {
        const base = `https://www.gstatic.com/firebasejs/${SDK_VERSION}`;
        const [aMod, auMod, fMod] = await Promise.all([
          import(`${base}/firebase-app.js`),
          import(`${base}/firebase-auth.js`),
          import(`${base}/firebase-firestore.js`)
        ]);
        appMod = aMod;
        authMod = auMod;
        fsMod = fMod;

        fbApp = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
        auth = authMod.getAuth(fbApp);

        try {
          db = fsMod.initializeFirestore(fbApp, {
            localCache: fsMod.persistentLocalCache({
              tabManager: fsMod.persistentMultipleTabManager()
            })
          });
        } catch (_) {
          db = fsMod.getFirestore(fbApp);
        }

        // Complete any pending mobile redirect sign-in cleanly
        try {
          const redir = await authMod.getRedirectResult(auth);
          if (redir && redir.user) {
            explicitSignInRequested = true;
          }
        } catch (redirErr) {
          const info = humanizeError(redirErr);
          if (info.message) {
            emitStatus({ error: info.message, errorCode: info.code });
          }
        }

        if (!unsubStore) {
          unsubStore = Store.subscribe((_state, meta) => {
            if (!activeUid || suppressLocalPush) return;
            if (meta && meta.source === 'remote') return;
            const delay = (meta && meta.silent) ? 750 : 300;
            schedulePush(delay);
          });
        }

        window.addEventListener('online', () => {
          if (activeUid) {
            emitStatus({ syncState: 'syncing', error: '', errorCode: '' });
            flushPush();
          }
        });

        window.addEventListener('offline', () => {
          if (activeUid) {
            emitStatus({ syncState: 'offline', error: '', errorCode: '' });
          }
        });

        unsubAuth = authMod.onAuthStateChanged(auth, (fbUser) => {
          if (fbUser) {
            hydrateAndBindUser(fbUser);
          } else {
            activeUid = null;
            clearRealtimeListeners();
            syncedProfile = null;
            syncedWeights = new Map();
            syncedWorkouts = new Map();
            syncedActivities = new Map();
            syncedSteps = new Map();
            emitStatus({
              ready: true,
              user: null,
              syncState: 'signed_out',
              lastSyncedAt: null,
              error: '',
              errorCode: ''
            });
          }
        });
      } catch (err) {
        const offline = !navigator.onLine;
        emitStatus({
          supported: true,
          ready: true,
          user: null,
          syncState: offline ? 'offline' : 'error',
          error: offline
            ? 'Offline — using data saved on this device.'
            : 'Could not reach Firebase right now. Your data is still saved locally.',
          errorCode: (err && err.code) || 'sdk-load-failed'
        });
      }
    })();

    return initPromise;
  }

  async function signInWithGoogle() {
    if (!isHttpOrigin()) {
      const UI = window.Cadence.UI;
      if (UI) UI.toast('Open Cadence from your hosted URL or local server to sign in with Google.', 'cloud');
      return false;
    }
    if (!initialized) init();
    if (initPromise) await initPromise;
    if (!auth || !authMod) {
      const UI = window.Cadence.UI;
      if (UI) UI.toast('Could not connect to Google Sign-In. Check your internet connection.', 'x');
      return false;
    }

    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    explicitSignInRequested = true;
    emitStatus({ error: '', errorCode: '' });

    try {
      await authMod.signInWithPopup(auth, provider);
      return true;
    } catch (err) {
      if (err && err.code === 'auth/popup-blocked') {
        try {
          await authMod.signInWithRedirect(auth, provider);
          return true;
        } catch (redirErr) {
          explicitSignInRequested = false;
          const info = humanizeError(redirErr);
          emitStatus({ syncState: 'error', error: info.message, errorCode: info.code });
          if (window.Cadence.UI && info.message) window.Cadence.UI.toast(info.message, 'x');
          return false;
        }
      }
      explicitSignInRequested = false;
      const info = humanizeError(err);
      if (!info.silent) {
        emitStatus({ syncState: 'error', error: info.message, errorCode: info.code });
        if (window.Cadence.UI && info.message) window.Cadence.UI.toast(info.message, 'x');
      }
      return false;
    }
  }

  async function signOut() {
    if (!auth || !authMod) return;
    try {
      // Flush any queued edits before signing out so nothing is left unsynced
      if (pushTimer) {
        clearTimeout(pushTimer);
        pushTimer = null;
        await flushPush();
      }
      activeUid = null;
      clearRealtimeListeners();
      await authMod.signOut(auth);
      safeStorageSet(SYNCED_UID_KEY, null);
      if (window.Cadence.UI) {
        window.Cadence.UI.toast('Signed out — your data stays saved on this device', 'cloud');
      }
    } catch (err) {
      const info = humanizeError(err);
      if (window.Cadence.UI && info.message) {
        window.Cadence.UI.toast(info.message, 'x');
      }
    }
  }

  async function syncNow() {
    if (!activeUid || !db) return false;
    if (!navigator.onLine) {
      emitStatus({ syncState: 'offline' });
      if (window.Cadence.UI) window.Cadence.UI.toast('You appear to be offline — changes will sync once connected', 'cloud');
      return false;
    }
    emitStatus({ syncState: 'syncing', error: '', errorCode: '' });
    await flushPush();
    if (status.syncState === 'synced' && window.Cadence.UI) {
      window.Cadence.UI.toast('Synced with cloud', 'cloud');
    }
    return status.syncState === 'synced';
  }

  return {
    init,
    getStatus,
    subscribe,
    signInWithGoogle,
    signOut,
    syncNow
  };
})();
