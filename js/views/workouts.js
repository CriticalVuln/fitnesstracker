/* ==========================================================================
   Cadence — View: Workouts (Day 1 Push → Day 2 Pull → Day 3 Legs → Day 4 Core / Cardio)
   Full inline customizability: add, delete, reorder, rename, edit weight/reps/sets
   across active sessions, saved default routines, and past logged history.
   ========================================================================== */

window.Cadence = window.Cadence || {};
window.Cadence.Views = window.Cadence.Views || {};

window.Cadence.Views.Workouts = (function () {
  const U = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;
  const Store = window.Cadence.Store;
  const Seed = window.Cadence.Seed;
  const UI = window.Cadence.UI;

  let historyFilter = 'all';
  let walksFilter = 'all'; // 'all' | 'walk' | 'run'
  let quickActType = 'walk';
  let quickActMin = '';
  let expandedSessionIds = new Set();
  let expandedWalkDates = new Set();
  let templateSplit = 'push';
  let draft = null;
  let logOpts = { inline: false, onDraftChange: null, onSaved: null, onDiscarded: null };
  let cleanDraftDrag = null;
  let cleanRoutineDrag = null;
  let cleanWorkoutsWidgetsDrag = null;

  const CATEGORY_OPTIONS = [
    { id: 'push', label: 'Push' },
    { id: 'pull', label: 'Pull' },
    { id: 'legs', label: 'Legs' },
    { id: 'core', label: 'Core' },
    { id: 'cardio', label: 'Cardio' }
  ];
  const CATEGORY_LABEL_MAP = {
    push: 'Push',
    pull: 'Pull',
    legs: 'Legs',
    core: 'Core',
    cardio: 'Cardio'
  };

  function guessExerciseCategory(ex, fallbackSplit = 'push') {
    if (ex && ex.category && CATEGORY_LABEL_MAP[ex.category]) return ex.category;
    const m = String((ex && ex.muscle) || '').trim().toLowerCase();
    if (CATEGORY_LABEL_MAP[m]) return m;
    if (ex && ex.type === 'cardio') return 'cardio';
    if (/cardio/i.test(m)) return 'cardio';
    return CATEGORY_LABEL_MAP[fallbackSplit] ? fallbackSplit : 'push';
  }

  function hasDraftWork(d = draft) {
    const cur = d || Store.getDraft();
    return Boolean(
      cur && !cur.editingId && Array.isArray(cur.exercises) && (
        cur.timerStartedAt ||
        (cur.timerElapsedSec || 0) > 0 ||
        (cur.activeSetTimer && cur.activeSetTimer.startedAt) ||
        cur.exercises.some(ex => (ex.sets || []).some(s => s.done || Number(s.setSec) > 0))
      )
    );
  }

  function hasCheckedOrTimedSets(d = draft) {
    const cur = d || Store.getDraft();
    return Boolean(
      cur && Array.isArray(cur.exercises) &&
      cur.exercises.some(ex => (ex.sets || []).some(s => s.done || Number(s.setSec) > 0))
    );
  }

  function dayNumberOf(split) {
    const idx = U.SPLIT_ORDER.indexOf(split);
    return idx >= 0 ? idx + 1 : 1;
  }

  function makeSetsFromTemplateItem(item) {
    if (Array.isArray(item.defaultSetList) && item.defaultSetList.length) {
      return item.defaultSetList.map(s => ({ ...s, done: false }));
    }
    const sets = [];
    const count = Math.max(1, Number(item.defaultSets) || (item.type === 'cardio' ? 1 : 3));
    for (let i = 0; i < count; i++) {
      if (item.type === 'cardio') {
        sets.push({
          durationMin: item.defaultMin !== undefined && item.defaultMin !== null && item.defaultMin !== '' && Number(item.defaultMin) > 0 ? Number(item.defaultMin) : '',
          distance: item.defaultDist ?? '',
          note: item.defaultNote || '',
          done: false
        });
      } else if (item.type === 'timed') {
        sets.push({
          durationSec: item.defaultSec ?? 60,
          note: item.defaultNote || '',
          done: false
        });
      } else {
        sets.push({
          weight: item.defaultWeight ?? 0,
          reps: item.defaultReps ?? 10,
          done: false
        });
      }
    }
    return sets;
  }

  function templateItemFromDraftExercise(ex) {
    const sets = ex.sets || [];
    const first = sets[0] || {};
    const base = {
      name: ex.name.trim(),
      muscle: ex.muscle || '',
      type: ex.type || 'strength',
      defaultSets: Math.max(1, sets.length),
      updatedAt: Date.now()
    };
    if (ex.category) base.category = ex.category;
    if (ex.type === 'cardio') {
      base.defaultMin = first.durationMin !== undefined && first.durationMin !== null && first.durationMin !== '' && Number(first.durationMin) > 0 ? Number(first.durationMin) : '';
      base.defaultDist = first.distance ?? '';
      base.defaultNote = first.note || '';
    } else if (ex.type === 'timed') {
      base.defaultSec = first.durationSec ?? 60;
      base.defaultNote = first.note || '';
    } else {
      base.defaultWeight = first.weight ?? 0;
      base.defaultReps = first.reps ?? 10;
    }
    // Preserve varied per-set weights/reps (e.g. pyramid sets) if sets differ
    const allUniform = sets.every(s => {
      if (ex.type === 'cardio') return s.durationMin === first.durationMin && s.distance === first.distance && (s.note || '') === (first.note || '');
      if (ex.type === 'timed') return s.durationSec === first.durationSec && (s.note || '') === (first.note || '');
      return s.weight === first.weight && s.reps === first.reps;
    });
    if (!allUniform && sets.length > 1) {
      base.defaultSetList = sets.map(s => {
        const copy = { ...s };
        delete copy.done;
        delete copy.setSec;
        return copy;
      });
    }
    return base;
  }

  function buildDraftFromSplit(split) {
    const state = Store.getState();
    const tpl = state.templates[split] || [];
    const exercises = tpl.map(item => {
      const last = U.getLastExerciseLog(state.workouts, item.name);
      const templateIsNewer = Boolean(item.updatedAt) && (!last || item.updatedAt > (last.createdAt || 0));
      let sets;
      if (!templateIsNewer && last && last.exercise && last.exercise.sets && last.exercise.sets.length && (last.exercise.type || 'strength') === (item.type || 'strength')) {
        sets = last.exercise.sets.map(s => {
          if (item.type === 'cardio') {
            return {
              durationMin: s.durationMin !== undefined && s.durationMin !== null && s.durationMin !== '' && Number(s.durationMin) > 0 ? Number(s.durationMin) : '',
              distance: s.distance ?? '',
              note: s.note || '',
              done: false
            };
          }
          if (item.type === 'timed') {
            return { durationSec: s.durationSec ?? 60, note: s.note || '', done: false };
          }
          return { weight: s.weight ?? 0, reps: s.reps ?? 10, done: false };
        });
      } else {
        sets = makeSetsFromTemplateItem(item);
      }
      const built = {
        name: item.name,
        muscle: item.muscle || '',
        type: item.type || 'strength',
        sets
      };
      if (item.category) built.category = item.category;
      return built;
    });

    return {
      editingId: null,
      editingCreatedAt: null,
      split,
      date: U.todayKey(),
      timerElapsedSec: 0,
      timerStartedAt: null,
      activeSetTimer: null,
      note: '',
      exercises
    };
  }

  function isSetTimerRunning(exIdx, sIdx, d = draft) {
    return Boolean(
      d && d.activeSetTimer && d.activeSetTimer.startedAt &&
      d.activeSetTimer.exIdx === exIdx && d.activeSetTimer.sIdx === sIdx
    );
  }

  function getActiveSetElapsedSec(d = draft) {
    if (!d || !d.activeSetTimer || !d.activeSetTimer.startedAt) return 0;
    return Math.max(0, Math.floor((Date.now() - Number(d.activeSetTimer.startedAt)) / 1000));
  }

  function commitActiveSetTimer(d = draft) {
    if (!d || !d.activeSetTimer || !d.activeSetTimer.startedAt) return null;
    const { exIdx, sIdx, startedAt } = d.activeSetTimer;
    const elapsed = Math.max(1, Math.round((Date.now() - Number(startedAt)) / 1000));
    d.activeSetTimer = null;
    const ex = d.exercises && d.exercises[exIdx];
    const setObj = ex && ex.sets && ex.sets[sIdx];
    if (!setObj) return null;
    setObj.setSec = elapsed;
    if (ex.type === 'timed') {
      setObj.durationSec = elapsed;
    } else if (ex.type === 'cardio' && elapsed >= 60) {
      setObj.durationMin = Math.max(1, Math.round(elapsed / 60));
    }
    return { exIdx, sIdx, sec: elapsed, type: ex.type };
  }

  function formatExerciseAvgSetTime(ex) {
    const times = (ex.sets || [])
      .map(s => Number(s.setSec) || 0)
      .filter(v => v > 0);
    if (!times.length) return '';
    const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    return `Avg ${U.formatSetTime(avg)}/set`;
  }

  function openEditSetTimeModal(exIdx, sIdx, mount, app) {
    const ex = draft && draft.exercises && draft.exercises[exIdx];
    const setObj = ex && ex.sets && ex.sets[sIdx];
    if (!setObj) return;
    const curSec = Math.max(1, Math.round(Number(setObj.setSec) || 0));

    UI.openModal({
      title: `Set ${sIdx + 1} duration`,
      maxWidth: 380,
      bodyHtml: `
        <form id="edit-set-time-form" class="stack-sm">
          <div style="font-size:var(--text-xs);color:var(--ink-muted);">${U.escapeHtml(ex.name)}</div>
          <div class="field">
            <label class="field-label" for="est-sec">Duration (seconds)</label>
            <div class="input-with-unit">
              <input type="number" id="est-sec" min="1" max="3600" step="1" class="input tabular" value="${curSec}" required />
              <span class="input-unit-tag">sec</span>
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-ghost btn-sm" data-est-clear style="margin-right:auto;color:var(--fig);">Clear</button>
        <button type="button" class="btn btn-secondary btn-sm" data-est-retime>${Icons.play} Re-time</button>
        <button type="submit" form="edit-set-time-form" class="btn btn-primary btn-sm">Save</button>
      `,
      onMount(card, close) {
        const inp = card.querySelector('#est-sec');
        inp.focus();
        inp.select();
        card.querySelector('[data-est-clear]').addEventListener('click', () => {
          delete setObj.setSec;
          Store.saveDraft(draft);
          close();
          renderLogTab(mount, Store.getState(), app);
        });
        card.querySelector('[data-est-retime]').addEventListener('click', () => {
          commitActiveSetTimer(draft);
          delete setObj.setSec;
          draft.activeSetTimer = { exIdx, sIdx, startedAt: Date.now() };
          Store.saveDraft(draft);
          app.syncSessionTimerUI();
          close();
          renderLogTab(mount, Store.getState(), app);
        });
        card.querySelector('#edit-set-time-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const val = Math.max(1, Math.round(Number(inp.value) || 0));
          if (!Number.isFinite(val) || val < 1) return;
          setObj.setSec = val;
          if (ex.type === 'timed') setObj.durationSec = val;
          Store.saveDraft(draft);
          close();
          renderLogTab(mount, Store.getState(), app);
        });
      }
    });
  }

  function getDraftElapsedSec(d = draft) {
    if (!d) return 0;
    const base = Math.max(0, Number(d.timerElapsedSec) || 0);
    if (d.timerStartedAt) {
      return base + Math.max(0, Math.floor((Date.now() - Number(d.timerStartedAt)) / 1000));
    }
    return base;
  }

  function isDraftTimerRunning(d = draft) {
    return Boolean(d && d.timerStartedAt);
  }

  function openEditSessionDurationModal(mount, app) {
    if (!draft) return;
    const curSec = getDraftElapsedSec(draft);
    const curMin = curSec > 0 ? Math.max(1, Math.round(curSec / 60)) : 45;

    UI.openModal({
      title: 'Workout duration',
      maxWidth: 380,
      bodyHtml: `
        <form id="edit-wk-dur-form" class="stack-sm">
          <div style="font-size:var(--text-xs);color:var(--ink-secondary);line-height:1.5;">
            Enter how long you worked out if you started the timer late or logged after finishing.
          </div>
          <div class="field">
            <label class="field-label" for="ewd-min">Total time (minutes)</label>
            <div class="input-with-unit">
              <input type="number" id="ewd-min" min="0" max="480" step="1" class="input tabular" value="${curMin}" required />
              <span class="input-unit-tag">min</span>
            </div>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-ghost btn-sm" data-ewd-clear style="margin-right:auto;color:var(--fig);">Clear</button>
        <button type="button" class="btn btn-secondary btn-sm" data-modal-close>Cancel</button>
        <button type="submit" form="edit-wk-dur-form" class="btn btn-primary btn-sm">Set duration</button>
      `,
      onMount(card, close) {
        const inp = card.querySelector('#ewd-min');
        inp.focus();
        inp.select();
        card.querySelector('[data-ewd-clear]').addEventListener('click', () => {
          draft.timerElapsedSec = 0;
          draft.timerStartedAt = null;
          Store.saveDraft(draft);
          app.syncSessionTimerUI();
          close();
          renderLogTab(mount, Store.getState(), app);
        });
        card.querySelector('#edit-wk-dur-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const mins = Math.max(0, Math.min(480, Math.round(Number(inp.value) || 0)));
          draft.timerElapsedSec = mins * 60;
          draft.timerStartedAt = null;
          Store.saveDraft(draft);
          app.syncSessionTimerUI();
          close();
          renderLogTab(mount, Store.getState(), app);
          UI.toast(mins > 0 ? `Workout duration set to ${mins} min` : 'Workout duration cleared', 'clock');
        });
      }
    });
  }

  function refreshDraftIfUnstartedFor(split) {
    if (!draft) {
      const saved = Store.getDraft();
      if (saved && saved.split && Array.isArray(saved.exercises)) draft = saved;
    }
    if (!draft || draft.editingId || draft.split !== split) return;
    if (!hasCheckedOrTimedSets(draft)) {
      const prevElapsed = draft.timerElapsedSec || 0;
      const prevStarted = draft.timerStartedAt || null;
      draft = buildDraftFromSplit(split);
      draft.timerElapsedSec = prevElapsed;
      draft.timerStartedAt = prevStarted;
      Store.saveDraft(draft);
    }
  }

  function ensureDraft(requestedSplit) {
    const state = Store.getState();
    if (!draft) {
      const saved = Store.getDraft();
      if (saved && saved.split && Array.isArray(saved.exercises)) {
        draft = saved;
      }
    }
    const targetSplit = requestedSplit && U.SPLIT_ORDER.includes(requestedSplit) ? requestedSplit : null;
    if (!draft) {
      draft = buildDraftFromSplit(targetSplit || U.getNextSplit(state.workouts));
      Store.saveDraft(draft);
    } else if (targetSplit && draft.split !== targetSplit && !draft.editingId) {
      const hasWork = Boolean(
        draft.timerStartedAt ||
        (draft.timerElapsedSec || 0) > 0 ||
        (draft.activeSetTimer && draft.activeSetTimer.startedAt) ||
        (draft.exercises || []).some(ex => (ex.sets || []).some(s => s.done || Number(s.setSec) > 0))
      );
      if (!hasWork) {
        draft = buildDraftFromSplit(targetSplit);
        Store.saveDraft(draft);
      }
    }
  }

  function convertSetsForType(oldSets, newType) {
    const count = Math.max(1, (oldSets || []).length);
    if (newType === 'cardio') {
      return [{ durationMin: '', distance: '', note: '', done: false }];
    }
    if (newType === 'timed') {
      return Array.from({ length: count }, () => ({ durationSec: 60, note: '', done: false }));
    }
    return Array.from({ length: count }, () => ({ weight: 0, reps: 10, done: false }));
  }

  function formatLastSummary(last, type, unit) {
    if (!last || !last.exercise) return 'First time logging this exercise';
    const dUnit = U.distUnit(unit);
    const sets = last.exercise.sets || [];
    const doneSets = sets.filter(s => s.done !== false);
    const skippedCount = sets.length - doneSets.length;
    const when = U.formatDateShort(last.date);
    if (sets.length > 0 && doneSets.length === 0) {
      return `Last (${when}): all ${sets.length} ${sets.length === 1 ? 'set' : 'sets'} skipped`;
    }
    const skipNote = skippedCount > 0 ? ` · ${skippedCount} skipped` : '';
    if (type === 'cardio') {
      const first = doneSets[0];
      if (!first) return `Last (${when})`;
      const bits = [];
      if (Number(first.durationMin) > 0) bits.push(`${first.durationMin} min`);
      if (Number(first.distance) > 0) bits.push(`${U.round1(Number(first.distance))} ${dUnit}`);
      if (first.note) bits.push(first.note);
      return `Last (${when}): ${bits.length ? bits.join(' · ') : 'Completed'}${skipNote}`;
    }
    if (type === 'timed') {
      return `Last (${when}): ${doneSets.map(s => `${s.durationSec || 0}s`).join(', ')}${skipNote}`;
    }
    const allSameWeight = doneSets.length > 0 && doneSets.every(s => U.fmtLift(s.weight) === U.fmtLift(doneSets[0].weight));
    if (allSameWeight) {
      const w = Number(doneSets[0].weight) || 0;
      const wLbl = w > 0 ? `${U.fmtLift(w)} ${unit} × ` : 'BW × ';
      return `Last (${when}): ${wLbl}${doneSets.map(s => s.reps || 0).join(', ')}${skipNote}`;
    }
    return `Last (${when}): ${doneSets.map(s => `${Number(s.weight) > 0 ? U.fmtLift(s.weight) : 'BW'}×${s.reps || 0}`).join(', ')}${skipNote}`;
  }

  function isExercisePR(ex, workouts, excludeId) {
    const pool = excludeId ? workouts.filter(w => w.id !== excludeId) : workouts;
    const prevBest = U.getExerciseBestScore(pool, ex.name, ex.type);
    if (prevBest <= 0) return false;
    for (const s of ex.sets || []) {
      if (!s.done) continue;
      if (ex.type === 'cardio' && (Number(s.durationMin) || 0) > prevBest) return true;
      if (ex.type === 'timed' && (Number(s.durationSec) || 0) > prevBest) return true;
      if (ex.type === 'strength') {
        const w = Number(s.weight) || 0;
        const r = Number(s.reps) || 0;
        const score = w > 0 ? U.estimate1RM(w, r) : r;
        if (score > prevBest + 0.05) return true;
      }
    }
    return false;
  }

  function computeDraftStats() {
    let totalSets = 0;
    let doneSets = 0;
    let volume = 0;
    let cardioMin = 0;
    for (const ex of draft.exercises) {
      for (const s of ex.sets) {
        totalSets++;
        if (s.done) {
          doneSets++;
          if (ex.type === 'cardio') cardioMin += Number(s.durationMin) || 0;
          else if (ex.type === 'strength') volume += (Number(s.weight) || 0) * (Number(s.reps) || 0);
        }
      }
    }
    return { totalSets, doneSets, skippedSets: Math.max(0, totalSets - doneSets), volume: Math.round(volume), cardioMin: U.round1(cardioMin) };
  }

  /* ---- Add Exercise Modal (supports all 4 libraries + custom w/ sets, weight & reps) ---- */
  function openAddExerciseModal(split, { allowSaveToTemplate = false, onAdd }) {
    const unit = Store.getState().settings.unit;
    const dUnit = U.distUnit(unit);
    let libSplit = split;

    UI.openModal({
      title: `Add exercise to ${U.SPLIT_META[split].name}`,
      maxWidth: 540,
      bodyHtml: `
        <div class="stack-md">
          ${allowSaveToTemplate ? `
            <label style="display:flex;align-items:center;gap:9px;padding:10px 13px;border-radius:var(--radius-sm);background:var(--bg-subtle);border:1px solid var(--border-hairline);font-size:var(--text-xs);font-weight:600;color:var(--ink-primary);cursor:pointer;">
              <input type="checkbox" id="add-save-tpl" checked style="accent-color:var(--accent);width:16px;height:16px;" />
              Also save to my default ${U.escapeHtml(U.SPLIT_META[split].name)} routine
            </label>
          ` : ''}

          <div class="field">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <label class="field-label" for="lib-search" style="margin:0;">Pick from library</label>
              <div class="segmented" style="padding:2px;" role="group" aria-label="Library category">
                ${U.SPLIT_ORDER.map(sp => `
                  <button type="button" style="padding:3px 9px;font-size:0.68rem;" class="${libSplit === sp ? 'is-active' : ''}" data-lib-split="${sp}">
                    ${U.escapeHtml(sp === 'core' ? 'Core/Cardio' : U.SPLIT_META[sp].name)}
                  </button>
                `).join('')}
              </div>
            </div>
            <input type="search" id="lib-search" class="input" placeholder="Search exercises..." />
            <div class="exercise-library-list" id="lib-list"></div>
          </div>

          <div style="border-top:1px solid var(--border-hairline);padding-top:16px;">
            <div class="card-kicker" style="margin-bottom:10px;">Or build a custom exercise</div>
            <form id="custom-ex-form" class="stack-sm">
              <div class="field">
                <label class="field-label" for="ce-name">Exercise name</label>
                <input type="text" id="ce-name" class="input" maxlength="60" placeholder="e.g. Pec Deck Fly, Cable Crunch, Jump Rope" required />
              </div>
              <div class="grid-2">
                <div class="field">
                  <label class="field-label" for="ce-category">Target workout</label>
                  <select id="ce-category" class="select">
                    ${CATEGORY_OPTIONS.map(opt => `
                      <option value="${opt.id}" ${opt.id === split ? 'selected' : ''}>${U.escapeHtml(opt.label)}</option>
                    `).join('')}
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="ce-type">Tracking type</label>
                  <select id="ce-type" class="select">
                    <option value="strength" selected>Weight &amp; reps</option>
                    <option value="timed">Timed hold (seconds)</option>
                    <option value="cardio">Cardio (min &amp; distance)</option>
                  </select>
                </div>
              </div>

              <!-- Dynamic starting values -->
              <div id="ce-strength-fields" class="grid-3">
                <div class="field">
                  <label class="field-label" for="ce-sets">Sets</label>
                  <input type="number" id="ce-sets" min="1" max="12" class="input tabular" value="3" />
                </div>
                <div class="field">
                  <label class="field-label" for="ce-weight">Weight (${U.escapeHtml(unit)})</label>
                  <input type="number" id="ce-weight" step="0.5" min="0" class="input tabular" value="0" placeholder="0 = BW" />
                </div>
                <div class="field">
                  <label class="field-label" for="ce-reps">Reps</label>
                  <input type="number" id="ce-reps" min="1" max="100" class="input tabular" value="10" />
                </div>
              </div>

              <div id="ce-timed-fields" class="grid-2" hidden>
                <div class="field">
                  <label class="field-label" for="ce-tsets">Sets</label>
                  <input type="number" id="ce-tsets" min="1" max="12" class="input tabular" value="3" />
                </div>
                <div class="field">
                  <label class="field-label" for="ce-sec">Seconds / hold</label>
                  <input type="number" id="ce-sec" step="5" min="5" max="600" class="input tabular" value="60" />
                </div>
              </div>

              <div id="ce-cardio-fields" class="stack-xs" hidden>
                <div class="grid-3">
                  <div class="field">
                    <label class="field-label" for="ce-min">Minutes (opt.)</label>
                    <input type="number" id="ce-min" min="0" max="300" autocomplete="off" class="input tabular" value="" placeholder="Optional" />
                  </div>
                  <div class="field">
                    <label class="field-label" for="ce-dist">Distance (${U.escapeHtml(dUnit)})</label>
                    <input type="number" id="ce-dist" step="0.1" min="0" autocomplete="off" class="input tabular" value="" placeholder="Optional" />
                  </div>
                  <div class="field">
                    <label class="field-label" for="ce-cnote">Pace / incline</label>
                    <input type="text" id="ce-cnote" maxlength="50" autocomplete="off" class="input" placeholder="e.g. 2.8 mph" />
                  </div>
                </div>
                <span class="field-hint">All cardio fields are optional — leave Minutes blank if you just aim for a distance or pace.</span>
              </div>

              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:4px;">
                <label style="display:inline-flex;align-items:center;gap:7px;font-size:var(--text-xs);color:var(--ink-secondary);cursor:pointer;">
                  <input type="checkbox" id="ce-at-top" style="accent-color:var(--accent);width:15px;height:15px;" />
                  Add at top (before working sets)
                </label>
                <button type="submit" class="btn btn-primary btn-sm">${Icons.plus} Add custom exercise</button>
              </div>
            </form>
          </div>
        </div>
      `,
      onMount(card, close) {
        const listEl = card.querySelector('#lib-list');
        const searchEl = card.querySelector('#lib-search');
        const catSel = card.querySelector('#ce-category');
        const typeSel = card.querySelector('#ce-type');
        const fStr = card.querySelector('#ce-strength-fields');
        const fTim = card.querySelector('#ce-timed-fields');
        const fCar = card.querySelector('#ce-cardio-fields');

        function shouldSaveTpl() {
          const cb = card.querySelector('#add-save-tpl');
          return cb ? cb.checked : false;
        }

        function syncTypeFields() {
          const t = typeSel.value;
          fStr.hidden = t !== 'strength';
          fTim.hidden = t !== 'timed';
          fCar.hidden = t !== 'cardio';
          if (t === 'cardio' && catSel) {
            catSel.value = 'cardio';
          }
        }
        typeSel.addEventListener('change', syncTypeFields);

        function renderList(q = '') {
          const query = q.trim().toLowerCase();
          const hiddenSet = new Set(Store.getHiddenExercises());
          const pool = query
            ? U.SPLIT_ORDER.flatMap(sp => (Seed.EXERCISE_LIBRARY[sp] || []).map(it => ({ ...it, fromSplit: sp })))
            : (Seed.EXERCISE_LIBRARY[libSplit] || []).map(it => ({ ...it, fromSplit: libSplit }));

          const items = pool.filter(it =>
            !hiddenSet.has(it.name.trim().toLowerCase()) &&
            (!query || it.name.toLowerCase().includes(query) || it.muscle.toLowerCase().includes(query))
          );

          const restoreRowHtml = hiddenSet.size > 0
            ? `<div style="display:flex;justify-content:flex-end;padding:6px 4px 2px;">
                <button type="button" class="btn btn-ghost btn-sm" id="btn-restore-lib-defaults" style="font-size:0.7rem;padding:3px 8px;">${Icons.refresh} Restore removed defaults (${hiddenSet.size})</button>
              </div>`
            : '';

          if (!items.length) {
            listEl.innerHTML = `<div style="padding:12px;font-size:var(--text-xs);color:var(--ink-muted);text-align:center;">No matches — create it in the custom form below.</div>${restoreRowHtml}`;
          } else {
            listEl.innerHTML = items.map((it, idx) => `
              <div class="exercise-library-row">
                <button type="button" class="exercise-library-item" data-pick-idx="${idx}">
                  <div>
                    <div style="font-weight:600;color:var(--ink-primary);">${U.escapeHtml(it.name)}</div>
                    <div style="font-size:0.72rem;color:var(--ink-muted);">${U.escapeHtml(it.muscle)}${query ? ` · ${U.escapeHtml(U.SPLIT_META[it.fromSplit].name)}` : ''}</div>
                  </div>
                  <span class="badge badge-neutral" style="font-size:0.66rem;">${it.type === 'cardio' ? 'Cardio' : it.type === 'timed' ? 'Timed' : 'Weight/Reps'}</span>
                </button>
                <button type="button" class="btn-icon is-danger exercise-library-del" data-hide-lib="${U.escapeHtml(it.name)}" title="Delete from default choices" aria-label="Delete ${U.escapeHtml(it.name)} from default choices">${Icons.trash}</button>
              </div>
            `).join('') + restoreRowHtml;
          }

          listEl.querySelectorAll('[data-pick-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
              const chosen = items[Number(btn.getAttribute('data-pick-idx'))];
              const saveTpl = shouldSaveTpl();
              const resolvedCat = chosen.type === 'cardio' ? 'cardio' : chosen.fromSplit;
              Store.unhideExercise(chosen.name);
              close();
              onAdd({
                name: chosen.name,
                muscle: chosen.muscle,
                category: resolvedCat,
                type: chosen.type,
                defaultSets: chosen.type === 'cardio' ? 1 : 3,
                defaultWeight: 0,
                defaultReps: 10,
                defaultSec: 60,
                defaultMin: '',
                defaultDist: '',
                defaultNote: '',
                saveToTemplate: saveTpl,
                isCustom: false
              });
            });
          });

          listEl.querySelectorAll('[data-hide-lib]').forEach(btn => {
            btn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              const exName = btn.getAttribute('data-hide-lib');
              Store.hideExercise(exName);
              UI.toast(`Removed ${exName} from default choices`, 'trash');
              renderList(searchEl.value);
            });
          });

          const restoreBtn = listEl.querySelector('#btn-restore-lib-defaults');
          if (restoreBtn) {
            restoreBtn.addEventListener('click', () => {
              Store.resetHiddenExercises();
              UI.toast('Restored removed default exercises', 'refresh');
              renderList(searchEl.value);
            });
          }
        }

        card.querySelectorAll('[data-lib-split]').forEach(btn => {
          btn.addEventListener('click', () => {
            libSplit = btn.getAttribute('data-lib-split');
            card.querySelectorAll('[data-lib-split]').forEach(b => b.classList.toggle('is-active', b === btn));
            searchEl.value = '';
            renderList('');
          });
        });

        renderList();
        searchEl.addEventListener('input', () => renderList(searchEl.value));

        card.querySelector('#custom-ex-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const name = card.querySelector('#ce-name').value.trim();
          const category = (catSel && catSel.value) || split;
          const muscle = CATEGORY_LABEL_MAP[category] || U.SPLIT_META[split].name;
          const type = typeSel.value;
          if (!name) return;
          Store.unhideExercise(name);
          const rawMin = card.querySelector('#ce-min').value.trim();
          const parsedMin = rawMin === '' ? '' : Math.max(0, Number(rawMin) || 0);
          const rawDist = card.querySelector('#ce-dist').value.trim();
          const parsedDist = rawDist === '' ? '' : Math.max(0, Number(rawDist) || 0);
          const payload = {
            name,
            muscle,
            category,
            type,
            defaultSets: type === 'cardio' ? 1 : (type === 'timed' ? Math.max(1, Number(card.querySelector('#ce-tsets').value) || 3) : Math.max(1, Number(card.querySelector('#ce-sets').value) || 3)),
            defaultWeight: Math.max(0, Number(card.querySelector('#ce-weight').value) || 0),
            defaultReps: Math.max(1, Number(card.querySelector('#ce-reps').value) || 10),
            defaultSec: Math.max(5, Number(card.querySelector('#ce-sec').value) || 60),
            defaultMin: type === 'cardio' && parsedMin !== '' && parsedMin > 0 ? parsedMin : '',
            defaultDist: type === 'cardio' && parsedDist !== '' && parsedDist > 0 ? parsedDist : '',
            defaultNote: type === 'cardio' ? card.querySelector('#ce-cnote').value.trim() : '',
            addAtTop: Boolean(card.querySelector('#ce-at-top') && card.querySelector('#ce-at-top').checked),
            saveToTemplate: shouldSaveTpl(),
            isCustom: true
          };
          close();
          onAdd(payload);
        });
      }
    });
  }

  /* ---- Edit Exercise Metadata Modal (rename, target workout category, tracking type) ---- */
  function openEditExerciseModal(ex, { split, showTemplateSync = false, onSave }) {
    const initialCat = guessExerciseCategory(ex, split);
    UI.openModal({
      title: 'Edit exercise',
      maxWidth: 440,
      bodyHtml: `
        <form id="edit-ex-form" class="stack-sm">
          <div class="field">
            <label class="field-label" for="ee-name">Exercise name</label>
            <input type="text" id="ee-name" class="input" maxlength="60" value="${U.escapeHtml(ex.name)}" required />
          </div>
          <div class="field">
            <label class="field-label" for="ee-category">Target workout</label>
            <select id="ee-category" class="select">
              ${CATEGORY_OPTIONS.map(opt => `
                <option value="${opt.id}" ${opt.id === initialCat ? 'selected' : ''}>${U.escapeHtml(opt.label)}</option>
              `).join('')}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="ee-type">Tracking type</label>
            <select id="ee-type" class="select">
              <option value="strength" ${(ex.type || 'strength') === 'strength' ? 'selected' : ''}>Weight &amp; reps</option>
              <option value="timed" ${ex.type === 'timed' ? 'selected' : ''}>Timed hold (seconds)</option>
              <option value="cardio" ${ex.type === 'cardio' ? 'selected' : ''}>Cardio (min &amp; distance)</option>
            </select>
            <span class="field-hint">Changing tracking type resets this exercise's input columns to match.</span>
          </div>
          ${showTemplateSync ? `
            <label style="display:flex;align-items:center;gap:9px;margin-top:4px;font-size:var(--text-xs);font-weight:600;color:var(--ink-secondary);cursor:pointer;">
              <input type="checkbox" id="ee-sync-tpl" checked style="accent-color:var(--accent);width:16px;height:16px;" />
              Also update in default ${U.escapeHtml(U.SPLIT_META[split].name)} routine
            </label>
          ` : ''}
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
        <button type="submit" form="edit-ex-form" class="btn btn-primary">Save changes</button>
      `,
      onMount(card, close) {
        const nameInp = card.querySelector('#ee-name');
        const catSel = card.querySelector('#ee-category');
        const typeSel = card.querySelector('#ee-type');
        typeSel.addEventListener('change', () => {
          if (typeSel.value === 'cardio') catSel.value = 'cardio';
        });
        nameInp.focus();
        nameInp.select();
        card.querySelector('#edit-ex-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const name = nameInp.value.trim();
          const category = catSel.value || split;
          const muscle = CATEGORY_LABEL_MAP[category] || U.SPLIT_META[split].name;
          const type = typeSel.value;
          const syncCb = card.querySelector('#ee-sync-tpl');
          if (!name) return;
          Store.unhideExercise(name);
          close();
          onSave({ name, muscle, category, type, syncTemplate: syncCb ? syncCb.checked : false });
        });
      }
    });
  }

  /* ---- Shared 4-Day Ordered Split Selector (1. Push → 2. Pull → 3. Legs → 4. Core / Cardio) ---- */
  function renderSplitCardsHtml(activeSplit, state, { showUpNext = true, dataAttr = 'data-select-split' }) {
    const nextSplit = U.getNextSplit(state.workouts);
    return `
      <div class="split-selector" role="tablist" aria-label="4-day workout order: Push, Pull, Legs, Core / Cardio">
        ${U.SPLIT_ORDER.map((sp, idx) => {
          const m = U.SPLIT_META[sp];
          const isActive = activeSplit === sp;
          const isNext = showUpNext && nextSplit === sp;
          const tplCount = (state.templates[sp] || []).length;
          return `
            <button type="button" role="tab" aria-selected="${isActive}"
              class="split-tab is-${sp} ${isActive ? 'is-active' : ''}" ${dataAttr}="${sp}">
              <div class="split-tab-top">
                <span class="split-tab-day">Day ${idx + 1}</span>
                <span class="split-tab-swatch" style="background:${m.color};"></span>
              </div>
              <span class="split-tab-name">${U.escapeHtml(m.name)}</span>
              <span class="split-tab-sub">${U.escapeHtml(m.subtitle)}</span>
              <div class="split-tab-foot tabular">
                <span>${tplCount} ${tplCount === 1 ? 'exercise' : 'exercises'}</span>
                ${isNext ? `<span class="split-upnext-tag">Up next</span>` : ''}
              </div>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  /* ---- Tab 1: Log Session ---- */
  function renderLogTab(mount, state, app) {
    const unit = state.settings.unit;
    const dUnit = U.distUnit(unit);
    const stats = computeDraftStats();
    const timer = app.getTimerState();
    const sessionElapsed = getDraftElapsedSec(draft);
    const sessionRunning = isDraftTimerRunning(draft);
    const isEditingPast = Boolean(draft.editingId);
    const splitMeta = U.SPLIT_META[draft.split];
    const dayNum = dayNumberOf(draft.split);

    const restPresets = [
      { sec: 30, label: '30s' },
      { sec: 60, label: '1m' },
      { sec: 180, label: '3m' }
    ];

    const container = mount.querySelector('#workouts-tab-body') || mount;
    const isInline = Boolean(logOpts.inline);
    const recordedMinNow = sessionElapsed > 0 ? Math.max(1, Math.round(sessionElapsed / 60)) : 0;
    container.innerHTML = `
      <div class="stack-md ${isInline ? 'inline-workout-body' : ''}">
        ${isEditingPast ? `
          <div class="editing-banner">
            <div>
              <strong>Editing saved ${U.escapeHtml(splitMeta.name)} workout</strong>
              <span style="color:var(--ink-secondary);margin-left:6px;font-size:var(--text-xs);">(${U.escapeHtml(U.formatDateMedium(draft.date))}) — update completed/skipped sets, duration, weights, or reps.</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-edit">Cancel edit</button>
          </div>
        ` : ''}

        ${!isInline ? renderSplitCardsHtml(draft.split, state, { showUpNext: !isEditingPast, dataAttr: 'data-select-split' }) : ''}

        <!-- Session Date, Live Workout Timer & Quiet Rest Timer -->
        <div class="timer-bar">
          <div class="timer-group" style="gap:12px;">
            <div class="timer-group" role="group" aria-label="Workout timer">
              <span style="display:inline-flex;align-items:center;gap:6px;font-size:var(--text-xs);color:var(--ink-muted);font-weight:600;">
                ${sessionRunning ? '<span class="session-live-dot" aria-hidden="true"></span>' : Icons.clock}
                Workout
              </span>
              <button type="button" class="timer-display timer-display-btn tabular ${sessionRunning ? 'is-session-running' : ''}" id="wk-session-timer-display" title="Click to enter total duration manually" aria-label="Workout duration ${U.formatElapsed(sessionElapsed)}, click to set manually">
                ${U.formatElapsed(sessionElapsed)}
              </button>
              ${sessionRunning ? `
                <button type="button" class="btn btn-danger-soft btn-sm" id="btn-session-end">Pause</button>
              ` : sessionElapsed > 0 ? `
                <button type="button" class="btn btn-olive-soft btn-sm" id="btn-session-start">Resume</button>
                <button type="button" class="btn btn-ghost btn-sm" id="btn-session-reset">Reset</button>
              ` : `
                <button type="button" class="btn btn-olive-soft btn-sm" id="btn-session-start">Start</button>
              `}
            </div>

            <span class="timer-divider" aria-hidden="true"></span>

            <label style="display:inline-flex;align-items:center;gap:7px;font-size:var(--text-xs);font-weight:600;color:var(--ink-secondary);">
              Date
              <input type="date" id="wk-date" class="input" style="width:auto;padding:5px 9px;font-size:var(--text-xs);" value="${U.escapeHtml(draft.date)}" />
            </label>
          </div>

          <div class="timer-group" role="group" aria-label="Rest timer">
            <span style="display:inline-flex;align-items:center;gap:5px;font-size:var(--text-xs);color:var(--ink-muted);font-weight:600;">
              ${Icons.clock} Rest
            </span>
            <span class="timer-display tabular ${timer.running ? 'is-running' : ''}" id="wk-timer-display">
              ${U.formatDuration(timer.remainingSec)}
            </span>
            <div class="timer-presets">
              ${restPresets.map(p => `
                <button type="button" class="btn btn-secondary btn-sm" data-timer-start="${p.sec}">${p.label}</button>
              `).join('')}
              ${timer.remainingSec > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-timer-stop>Clear</button>` : ''}
            </div>
          </div>
        </div>

        <!-- Live Completion Progress Bar -->
        ${(() => {
          const pctNow = stats.totalSets > 0 ? Math.round((stats.doneSets / stats.totalSets) * 100) : 0;
          return `
            <div class="wk-progress-track" role="progressbar" aria-valuenow="${pctNow}" aria-valuemin="0" aria-valuemax="100" aria-label="Workout set completion">
              <div class="wk-progress-fill ${pctNow === 100 && stats.totalSets > 0 ? 'is-complete' : ''}" id="wk-progress-fill" style="width:${pctNow}%;background:${pctNow === 100 && stats.totalSets > 0 ? 'var(--olive)' : splitMeta.color};"></div>
            </div>
          `;
        })()}

        <!-- Above-the-fold Quick Action Toolbar -->
        <div class="session-toolbar">
          <div class="session-toolbar-left">
            ${isInline ? `
              <span class="session-toolbar-meta tabular" id="wk-toolbar-meta" style="font-size:var(--text-xs);color:var(--ink-secondary);">
                <strong>${stats.doneSets}/${stats.totalSets}</strong> sets done (${stats.totalSets > 0 ? Math.round((stats.doneSets / stats.totalSets) * 100) : 0}%) · unchecked sets stay skipped
              </span>
            ` : `
              <h2 class="session-toolbar-title">Day ${dayNum} · ${U.escapeHtml(splitMeta.name)}</h2>
              <span class="session-toolbar-meta tabular" id="wk-toolbar-meta">
                ${draft.exercises.length} ${draft.exercises.length === 1 ? 'exercise' : 'exercises'} · ${stats.totalSets} ${stats.totalSets === 1 ? 'set' : 'sets'}
              </span>
            `}
          </div>
          <div class="session-toolbar-actions">
            ${!isEditingPast ? `
              <a href="#/workouts?split=${draft.split}" class="btn btn-ghost btn-sm" title="Edit your saved ${U.escapeHtml(splitMeta.name)} routine setup">
                Edit routine
              </a>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-save-as-default" title="Save these exercises, sets, weights &amp; reps as your default ${U.escapeHtml(splitMeta.name)} routine">
                ${Icons.sliders} Save as default
              </button>
            ` : ''}
            <button type="button" class="btn btn-secondary btn-sm" id="btn-add-ex-top">
              ${Icons.plus} Add exercise
            </button>
          </div>
        </div>

        <!-- Exercises List -->
        <div class="stack-sm" id="draft-exercises" data-drag-nested>
          ${draft.exercises.length === 0 ? `
            <div class="card empty-state">
              <div class="empty-state-icon">${Icons.dumbbell}</div>
              <div style="font-weight:600;color:var(--ink-primary);">No exercises in this ${U.escapeHtml(splitMeta.name)} workout yet</div>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);">Add exercises from the library or create your own custom movements.</div>
              <button type="button" class="btn btn-primary btn-sm" id="btn-add-ex-empty" style="margin-top:4px;">${Icons.plus} Add exercise</button>
            </div>
          ` : draft.exercises.map((ex, exIdx) => {
            const last = U.getLastExerciseLog(state.workouts, ex.name, draft.editingId);
            const isPr = isExercisePR(ex, state.workouts, draft.editingId);
            const rowClass = ex.type === 'cardio' ? 'is-cardio' : ex.type === 'timed' ? 'is-timed' : '';
            return `
              <article class="exercise-card" data-ex-idx="${exIdx}">
                <div class="exercise-card-head">
                  <div style="display:flex;align-items:flex-start;gap:8px;min-width:0;flex:1;">
                    <span class="drag-grip" data-drag-handle title="Hold &amp; drag to reorder" aria-hidden="true">${Icons.grip}</span>
                    <div style="min-width:0;">
                      <h3 class="exercise-name">
                        ${U.escapeHtml(ex.name)}
                        ${ex.muscle ? `<span class="badge badge-neutral" style="font-weight:500;font-size:0.68rem;">${U.escapeHtml(ex.muscle)}</span>` : ''}
                        <span class="badge badge-honey pr-pill" style="${isPr ? '' : 'display:none;'}font-size:0.68rem;">${Icons.star} New PR</span>
                      </h3>
                      <div class="exercise-last tabular">${U.escapeHtml(formatLastSummary(last, ex.type, unit))}</div>
                    </div>
                  </div>
                  <div class="exercise-card-actions">
                    <button type="button" class="btn-icon" data-move-ex-up="${exIdx}" ${exIdx === 0 ? 'disabled' : ''} aria-label="Move ${U.escapeHtml(ex.name)} up" title="Move up">↑</button>
                    <button type="button" class="btn-icon" data-move-ex-down="${exIdx}" ${exIdx === draft.exercises.length - 1 ? 'disabled' : ''} aria-label="Move ${U.escapeHtml(ex.name)} down" title="Move down">↓</button>
                    <button type="button" class="btn-icon" data-edit-ex="${exIdx}" aria-label="Edit ${U.escapeHtml(ex.name)}" title="Rename or change type">${Icons.edit}</button>
                    <button type="button" class="btn-icon is-danger" data-remove-ex="${exIdx}" aria-label="Delete ${U.escapeHtml(ex.name)}" title="Delete exercise">${Icons.trash}</button>
                  </div>
                </div>

                <div class="set-grid">
                  <div class="set-row set-row-header ${rowClass}">
                    <span>Set</span>
                    ${ex.type === 'cardio' ? `
                      <span style="text-align:center;">Minutes</span>
                      <span style="text-align:center;">Distance (${U.escapeHtml(dUnit)})</span>
                      <span class="cardio-note-col">Incline / Pace</span>
                    ` : ex.type === 'timed' ? `
                      <span style="text-align:center;">Seconds</span>
                      <span>Note</span>
                    ` : `
                      <span style="text-align:center;">Weight (${U.escapeHtml(unit)})</span>
                      <span style="text-align:center;">Reps</span>
                    `}
                    <span style="text-align:center;">Time</span>
                    <span style="text-align:center;">Done</span>
                    <span></span>
                  </div>

                  ${ex.sets.map((s, sIdx) => {
                    const runningHere = isSetTimerRunning(exIdx, sIdx);
                    const savedSec = Number(s.setSec) || 0;
                    const timerCls = runningHere ? 'is-running' : (savedSec > 0 ? 'is-recorded' : '');
                    const timerLabel = runningHere
                      ? `${Icons.stop}<span data-st-val>${U.formatDuration(getActiveSetElapsedSec())}</span>`
                      : (savedSec > 0
                          ? `<span data-st-val>${U.formatSetTime(savedSec)}</span>`
                          : `${Icons.play}`);
                    const timerTitle = runningHere
                      ? 'Stop set timer & save'
                      : (savedSec > 0 ? `Recorded ${U.formatSetTime(savedSec)} — click to adjust, re-time, or clear` : 'Optional: time this set');
                    return `
                    <div class="set-row ${rowClass} ${s.done ? 'is-done' : ''}" data-set-row="${exIdx}:${sIdx}">
                      <span class="set-num tabular">${sIdx + 1}</span>
                      ${ex.type === 'cardio' ? `
                        <input type="number" step="1" min="0" class="set-input tabular" data-field="durationMin" data-pos="${exIdx}:${sIdx}" value="${s.durationMin !== '' && s.durationMin !== undefined && Number(s.durationMin) > 0 ? s.durationMin : ''}" placeholder="Opt." aria-label="Minutes (optional)" />
                        <input type="number" step="0.1" min="0" class="set-input tabular" data-field="distance" data-pos="${exIdx}:${sIdx}" value="${s.distance !== '' && s.distance !== undefined && Number(s.distance) > 0 ? U.round1(Number(s.distance)) : ''}" placeholder="Opt." aria-label="Distance (optional)" />
                        <input type="text" class="set-input is-text cardio-note-col" data-field="note" data-pos="${exIdx}:${sIdx}" value="${U.escapeHtml(s.note || '')}" placeholder="e.g. 2.8 mph" aria-label="Pace or incline (optional)" />
                      ` : ex.type === 'timed' ? `
                        <input type="number" step="5" min="0" class="set-input tabular" data-field="durationSec" data-pos="${exIdx}:${sIdx}" value="${s.durationSec ?? ''}" placeholder="60" aria-label="Seconds" />
                        <input type="text" class="set-input is-text" data-field="note" data-pos="${exIdx}:${sIdx}" value="${U.escapeHtml(s.note || '')}" placeholder="Optional note" aria-label="Hold note" />
                      ` : `
                        <input type="number" step="0.5" min="0" class="set-input tabular" data-field="weight" data-pos="${exIdx}:${sIdx}" value="${s.weight !== '' && s.weight !== undefined ? U.fmtLift(s.weight) : ''}" placeholder="0 = BW" aria-label="Weight" />
                        <input type="number" step="1" min="0" class="set-input tabular" data-field="reps" data-pos="${exIdx}:${sIdx}" value="${s.reps ?? ''}" placeholder="10" aria-label="Reps" />
                      `}
                      <button type="button" class="set-timer-btn tabular ${timerCls}" data-set-timer="${exIdx}:${sIdx}" title="${U.escapeHtml(timerTitle)}" aria-label="${U.escapeHtml(timerTitle)}">
                        ${timerLabel}
                      </button>
                      <button type="button" class="set-check ${s.done ? 'is-checked' : ''}" data-toggle-done="${exIdx}:${sIdx}" aria-label="Mark set ${sIdx + 1} complete" aria-pressed="${Boolean(s.done)}">
                        ${Icons.check}
                      </button>
                      <button type="button" class="btn-icon" style="width:26px;height:26px;" data-del-set="${exIdx}:${sIdx}" aria-label="Remove set">${Icons.x}</button>
                    </div>
                  `;
                  }).join('')}
                </div>

                <div class="exercise-card-foot">
                  <div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-ghost btn-sm" data-add-set="${exIdx}">${Icons.plus} Add set</button>
                    ${ex.sets.length >= 2 ? `
                      <button type="button" class="btn btn-ghost btn-sm" style="color:var(--ink-muted);font-weight:500;" data-match-set1="${exIdx}" title="Copy set 1 values to every set below">
                        Match all to set 1
                      </button>
                    ` : ''}
                  </div>
                  <span style="font-size:0.7rem;color:var(--ink-faint);" class="tabular" data-ex-foot-note="${exIdx}">
                    ${(() => {
                      const avgStr = formatExerciseAvgSetTime(ex);
                      if (ex.type === 'strength') return avgStr ? `${avgStr} · 0 = bodyweight` : '0 = bodyweight';
                      return avgStr;
                    })()}
                  </span>
                </div>
              </article>
            `;
          }).join('')}
        </div>

        <!-- Session Footer -->
        <section class="${isInline ? 'inline-workout-foot' : 'card card-compact'} stack-sm">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-add-ex">${Icons.plus} Add exercise</button>
            ${!isEditingPast ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-reset-draft">${Icons.refresh} Reload default routine</button>` : ''}
          </div>
          <div class="field">
            <label class="field-label" for="wk-note">Session note (optional)</label>
            <input type="text" id="wk-note" class="input" maxlength="140" placeholder="How did energy, recovery, and form feel today?" value="${U.escapeHtml(draft.note || '')}" />
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--border-hairline);">
            <div style="font-size:var(--text-sm);color:var(--ink-secondary);" class="tabular" id="wk-live-summary">
              <strong>${stats.doneSets}/${stats.totalSets}</strong> sets done (${stats.totalSets > 0 ? Math.round((stats.doneSets / stats.totalSets) * 100) : 0}%)
              ${stats.volume > 0 ? ` · <strong>${U.fmtNumber(stats.volume)}</strong> ${U.escapeHtml(unit)} volume` : ''}
              ${stats.cardioMin > 0 ? ` · <strong>${stats.cardioMin}</strong> min cardio` : ''}
              <span id="wk-summary-dur">${recordedMinNow > 0 ? ` · <strong>${recordedMinNow}m</strong>` : ''}</span>
            </div>
            <div style="display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap;">
              ${isEditingPast ? `<button type="button" class="btn btn-secondary" id="btn-cancel-edit-foot">Cancel</button>` : ''}
              <button type="button" class="btn btn-primary" id="btn-save-workout">
                ${Icons.check} ${isEditingPast
                  ? `Update ${U.escapeHtml(splitMeta.name)} (${stats.doneSets}/${stats.totalSets})`
                  : (stats.totalSets > 0 && stats.doneSets === stats.totalSets
                      ? `Finish full ${U.escapeHtml(splitMeta.name)} (${stats.totalSets}/${stats.totalSets})`
                      : `Finish & save (${stats.doneSets}/${stats.totalSets} done)`)}
              </button>
            </div>
          </div>
        </section>
      </div>
    `;

    function updateSummaryAndPR(exIdx) {
      const st = computeDraftStats();
      const pct = st.totalSets > 0 ? Math.round((st.doneSets / st.totalSets) * 100) : 0;
      const elSec = getDraftElapsedSec(draft);
      const elMin = elSec > 0 ? Math.max(1, Math.round(elSec / 60)) : 0;
      const sumEl = container.querySelector('#wk-live-summary');
      if (sumEl) {
        sumEl.innerHTML = `
          <strong>${st.doneSets}/${st.totalSets}</strong> sets done (${pct}%)
          ${st.volume > 0 ? ` · <strong>${U.fmtNumber(st.volume)}</strong> ${U.escapeHtml(unit)} volume` : ''}
          ${st.cardioMin > 0 ? ` · <strong>${st.cardioMin}</strong> min cardio` : ''}
          <span id="wk-summary-dur">${elMin > 0 ? ` · <strong>${elMin}m</strong>` : ''}</span>
        `;
      }
      const progFill = container.querySelector('#wk-progress-fill');
      if (progFill) {
        progFill.style.width = `${pct}%`;
        progFill.style.background = pct === 100 && st.totalSets > 0 ? 'var(--olive)' : splitMeta.color;
        progFill.classList.toggle('is-complete', pct === 100 && st.totalSets > 0);
        if (progFill.parentElement) progFill.parentElement.setAttribute('aria-valuenow', String(pct));
      }
      const saveBtnEl = container.querySelector('#btn-save-workout');
      if (saveBtnEl) {
        const label = isEditingPast
          ? `Update ${U.escapeHtml(splitMeta.name)} (${st.doneSets}/${st.totalSets})`
          : (st.totalSets > 0 && st.doneSets === st.totalSets
              ? `Finish full ${U.escapeHtml(splitMeta.name)} (${st.totalSets}/${st.totalSets})`
              : `Finish & save (${st.doneSets}/${st.totalSets} done)`);
        saveBtnEl.innerHTML = `${Icons.check} ${label}`;
      }
      if (isInline) {
        const metaEl = container.querySelector('#wk-toolbar-meta');
        if (metaEl) {
          metaEl.innerHTML = `<strong>${st.doneSets}/${st.totalSets}</strong> sets done (${pct}%) · unchecked sets stay skipped`;
        }
      }
      if (exIdx !== undefined) {
        const card = container.querySelector(`[data-ex-idx="${exIdx}"]`);
        const pill = card && card.querySelector('.pr-pill');
        if (pill) {
          pill.style.display = isExercisePR(draft.exercises[exIdx], state.workouts, draft.editingId) ? '' : 'none';
        }
      }
      if (logOpts.onDraftChange) logOpts.onDraftChange(draft, st);
    }

    if (logOpts.onDraftChange) logOpts.onDraftChange(draft, stats);

    // Cancel edit of past session
    const cancelEdit = () => {
      draft = null;
      Store.saveDraft(null);
      app.syncSessionTimerUI();
      window.location.hash = '#/progress?tab=history';
    };
    const cancelTop = container.querySelector('#btn-cancel-edit');
    const cancelFoot = container.querySelector('#btn-cancel-edit-foot');
    if (cancelTop) cancelTop.addEventListener('click', cancelEdit);
    if (cancelFoot) cancelFoot.addEventListener('click', cancelEdit);

    // Split switch (Day 1 Push → Day 2 Pull → Day 3 Legs → Day 4 Core / Cardio)
    container.querySelectorAll('[data-select-split]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sp = btn.getAttribute('data-select-split');
        if (sp === draft.split) return;
        if (isEditingPast) {
          draft.split = sp;
          Store.saveDraft(draft);
          renderLogTab(mount, Store.getState(), app);
          return;
        }
        const anyChecked = draft.exercises.some(ex => ex.sets.some(s => s.done));
        const apply = () => {
          const carryElapsed = anyChecked ? 0 : (draft.timerElapsedSec || 0);
          const carryStarted = anyChecked ? null : (draft.timerStartedAt || null);
          draft = buildDraftFromSplit(sp);
          draft.timerElapsedSec = carryElapsed;
          draft.timerStartedAt = carryStarted;
          Store.saveDraft(draft);
          app.syncSessionTimerUI();
          renderLogTab(mount, Store.getState(), app);
        };
        if (anyChecked) {
          UI.confirmDialog({
            title: `Switch to ${U.SPLIT_META[sp].name}?`,
            message: `You have checked sets in your current ${splitMeta.name} draft. Switching will load your ${U.SPLIT_META[sp].name} workout instead.`,
            confirmLabel: `Switch to ${U.SPLIT_META[sp].name}`,
            onConfirm: apply
          });
        } else {
          apply();
        }
      });
    });

    // Save current layout & weights/reps as default routine
    const saveDefaultBtn = container.querySelector('#btn-save-as-default');
    if (saveDefaultBtn) {
      saveDefaultBtn.addEventListener('click', () => {
        const nextTpl = draft.exercises.map(templateItemFromDraftExercise);
        Store.updateTemplate(draft.split, nextTpl);
        UI.toast(`Saved as your default ${splitMeta.name} routine`);
      });
    }

    // Meta inputs
    container.querySelector('#wk-date').addEventListener('change', e => {
      draft.date = e.target.value || U.todayKey();
      Store.saveDraft(draft);
    });
    container.querySelector('#wk-note').addEventListener('input', e => {
      draft.note = e.target.value;
      Store.saveDraft(draft);
    });

    // Click workout elapsed readout to enter total duration manually
    const editDurBtn = container.querySelector('#wk-session-timer-display');
    if (editDurBtn) {
      editDurBtn.addEventListener('click', () => openEditSessionDurationModal(mount, app));
    }

    // Live Workout Timer controls (Start / Pause / Resume / Reset)
    const startSessionBtn = container.querySelector('#btn-session-start');
    if (startSessionBtn) {
      startSessionBtn.addEventListener('click', () => {
        const wasPaused = (draft.timerElapsedSec || 0) > 0;
        draft.timerStartedAt = Date.now();
        Store.saveDraft(draft);
        app.syncSessionTimerUI();
        renderLogTab(mount, Store.getState(), app);
        UI.toast(wasPaused ? 'Workout timer resumed' : 'Workout timer started', 'clock');
      });
    }
    const endSessionBtn = container.querySelector('#btn-session-end');
    if (endSessionBtn) {
      endSessionBtn.addEventListener('click', () => {
        const total = getDraftElapsedSec(draft);
        draft.timerElapsedSec = total;
        draft.timerStartedAt = null;
        Store.saveDraft(draft);
        app.syncSessionTimerUI();
        renderLogTab(mount, Store.getState(), app);
        UI.toast(`Workout timer paused at ${U.formatElapsed(total)}`, 'clock');
      });
    }
    const resetSessionBtn = container.querySelector('#btn-session-reset');
    if (resetSessionBtn) {
      resetSessionBtn.addEventListener('click', () => {
        draft.timerElapsedSec = 0;
        draft.timerStartedAt = null;
        Store.saveDraft(draft);
        app.syncSessionTimerUI();
        renderLogTab(mount, Store.getState(), app);
      });
    }

    // Timer controls
    container.querySelectorAll('[data-timer-start]').forEach(btn => {
      btn.addEventListener('click', () => {
        app.startTimer(Number(btn.getAttribute('data-timer-start')));
        renderLogTab(mount, Store.getState(), app);
      });
    });
    const stopTimerBtn = container.querySelector('[data-timer-stop]');
    if (stopTimerBtn) {
      stopTimerBtn.addEventListener('click', () => {
        app.stopTimer();
        renderLogTab(mount, Store.getState(), app);
      });
    }

    // Live set inputs (update in-place to preserve typing focus)
    container.querySelectorAll('[data-field]').forEach(inp => {
      inp.addEventListener('input', () => {
        const [exIdx, sIdx] = inp.getAttribute('data-pos').split(':').map(Number);
        const field = inp.getAttribute('data-field');
        const setObj = draft.exercises[exIdx].sets[sIdx];
        if (field === 'note') setObj.note = inp.value;
        else setObj[field] = inp.value === '' ? '' : Number(inp.value);
        Store.saveDraft(draft);
        updateSummaryAndPR(exIdx);
      });
    });

    function syncSetTimerButtonInPlace(exIdx, sIdx) {
      const btn = container.querySelector(`[data-set-timer="${exIdx}:${sIdx}"]`);
      const ex = draft.exercises[exIdx];
      const s = ex && ex.sets[sIdx];
      if (!btn || !s) return;
      const runningHere = isSetTimerRunning(exIdx, sIdx);
      const savedSec = Number(s.setSec) || 0;
      btn.classList.toggle('is-running', runningHere);
      btn.classList.toggle('is-recorded', !runningHere && savedSec > 0);
      if (runningHere) {
        btn.innerHTML = `${Icons.stop}<span data-st-val>${U.formatDuration(getActiveSetElapsedSec())}</span>`;
        btn.title = 'Stop set timer & save';
      } else if (savedSec > 0) {
        btn.innerHTML = `<span data-st-val>${U.formatSetTime(savedSec)}</span>`;
        btn.title = `Recorded ${U.formatSetTime(savedSec)} — click to adjust, re-time, or clear`;
      } else {
        btn.innerHTML = Icons.play;
        btn.title = 'Optional: time this set';
      }
      btn.setAttribute('aria-label', btn.title);

      const footEl = container.querySelector(`[data-ex-foot-note="${exIdx}"]`);
      if (footEl) {
        const avgStr = formatExerciseAvgSetTime(ex);
        footEl.textContent = ex.type === 'strength'
          ? (avgStr ? `${avgStr} · 0 = bodyweight` : '0 = bodyweight')
          : avgStr;
      }
    }

    // Optional mini per-set timer (1-tap start/stop, tap recorded chip to edit/re-time/clear)
    container.querySelectorAll('[data-set-timer]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [exIdx, sIdx] = btn.getAttribute('data-set-timer').split(':').map(Number);
        const ex = draft.exercises[exIdx];
        const setObj = ex && ex.sets[sIdx];
        if (!setObj) return;

        if (isSetTimerRunning(exIdx, sIdx)) {
          const stopped = commitActiveSetTimer(draft);
          Store.saveDraft(draft);
          app.syncSessionTimerUI();
          syncSetTimerButtonInPlace(exIdx, sIdx);
          if (stopped && stopped.type === 'timed') {
            const secInp = container.querySelector(`[data-field="durationSec"][data-pos="${exIdx}:${sIdx}"]`);
            if (secInp) secInp.value = stopped.sec;
          } else if (stopped && stopped.type === 'cardio' && stopped.sec >= 60) {
            const minInp = container.querySelector(`[data-field="durationMin"][data-pos="${exIdx}:${sIdx}"]`);
            if (minInp) minInp.value = setObj.durationMin;
          }
          updateSummaryAndPR(exIdx);
          return;
        }

        if ((Number(setObj.setSec) || 0) > 0) {
          openEditSetTimeModal(exIdx, sIdx, mount, app);
          return;
        }

        // Stop any other running set timer first so indices & elapsed stay accurate
        const prevStopped = commitActiveSetTimer(draft);
        if (prevStopped) {
          syncSetTimerButtonInPlace(prevStopped.exIdx, prevStopped.sIdx);
          if (prevStopped.type === 'timed') {
            const secInp = container.querySelector(`[data-field="durationSec"][data-pos="${prevStopped.exIdx}:${prevStopped.sIdx}"]`);
            if (secInp) secInp.value = prevStopped.sec;
          }
        }
        draft.activeSetTimer = { exIdx, sIdx, startedAt: Date.now() };
        Store.saveDraft(draft);
        app.syncSessionTimerUI();
        syncSetTimerButtonInPlace(exIdx, sIdx);
      });
    });

    // Check / uncheck set in-place (auto-stops that set's mini timer if running!)
    container.querySelectorAll('[data-toggle-done]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [exIdx, sIdx] = btn.getAttribute('data-toggle-done').split(':').map(Number);
        const setObj = draft.exercises[exIdx].sets[sIdx];
        if (!setObj.done && isSetTimerRunning(exIdx, sIdx)) {
          const stopped = commitActiveSetTimer(draft);
          syncSetTimerButtonInPlace(exIdx, sIdx);
          if (stopped && stopped.type === 'timed') {
            const secInp = container.querySelector(`[data-field="durationSec"][data-pos="${exIdx}:${sIdx}"]`);
            if (secInp) secInp.value = stopped.sec;
          }
        }
        setObj.done = !setObj.done;
        Store.saveDraft(draft);
        app.syncSessionTimerUI();
        btn.classList.toggle('is-checked', setObj.done);
        btn.setAttribute('aria-pressed', String(setObj.done));
        const row = container.querySelector(`[data-set-row="${exIdx}:${sIdx}"]`);
        if (row) row.classList.toggle('is-done', setObj.done);
        updateSummaryAndPR(exIdx);
      });
    });

    // Reorder exercises
    container.querySelectorAll('[data-move-ex-up]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-move-ex-up'));
        if (i <= 0) return;
        commitActiveSetTimer(draft);
        [draft.exercises[i - 1], draft.exercises[i]] = [draft.exercises[i], draft.exercises[i - 1]];
        Store.saveDraft(draft);
        app.syncSessionTimerUI();
        renderLogTab(mount, Store.getState(), app);
      });
    });

    container.querySelectorAll('[data-move-ex-down]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-move-ex-down'));
        if (i >= draft.exercises.length - 1) return;
        commitActiveSetTimer(draft);
        [draft.exercises[i], draft.exercises[i + 1]] = [draft.exercises[i + 1], draft.exercises[i]];
        Store.saveDraft(draft);
        app.syncSessionTimerUI();
        renderLogTab(mount, Store.getState(), app);
      });
    });

    // Edit exercise (rename / target / type)
    container.querySelectorAll('[data-edit-ex]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-edit-ex'));
        const ex = draft.exercises[i];
        const prevName = ex.name.trim().toLowerCase();
        const curTpl = Store.getState().templates[draft.split] || [];
        const tplIdx = curTpl.findIndex(t => t.name.trim().toLowerCase() === prevName);

        openEditExerciseModal(ex, {
          split: draft.split,
          showTemplateSync: !isEditingPast && tplIdx >= 0,
          onSave({ name, muscle, category, type, syncTemplate }) {
            const typeChanged = type !== (ex.type || 'strength');
            ex.name = name;
            ex.muscle = muscle;
            ex.category = category;
            ex.type = type;
            if (typeChanged) {
              ex.sets = convertSetsForType(ex.sets, type);
            }
            Store.saveDraft(draft);
            if (syncTemplate && tplIdx >= 0) {
              const nextTpl = [...(Store.getState().templates[draft.split] || [])];
              nextTpl[tplIdx] = templateItemFromDraftExercise(ex);
              Store.updateTemplate(draft.split, nextTpl);
            } else {
              renderLogTab(mount, Store.getState(), app);
            }
            UI.toast(`Updated ${name}`);
          }
        });
      });
    });

    // Hold-to-drag reorder exercises inside the active workout
    if (cleanDraftDrag) { cleanDraftDrag(); cleanDraftDrag = null; }
    const draftExListEl = container.querySelector('#draft-exercises');
    if (draftExListEl && draft.exercises.length >= 2) {
      cleanDraftDrag = UI.enableHoldReorder(draftExListEl, {
        itemSelector: '.exercise-card',
        onReorder(fromIdx, toIdx) {
          if (fromIdx < 0 || toIdx < 0 || fromIdx >= draft.exercises.length || toIdx >= draft.exercises.length) return;
          const [moved] = draft.exercises.splice(fromIdx, 1);
          draft.exercises.splice(toIdx, 0, moved);
          if (draft.activeSetTimer && draft.activeSetTimer.startedAt) {
            const cur = draft.activeSetTimer.exIdx;
            if (cur === fromIdx) draft.activeSetTimer.exIdx = toIdx;
            else if (fromIdx < cur && cur <= toIdx) draft.activeSetTimer.exIdx = cur - 1;
            else if (toIdx <= cur && cur < fromIdx) draft.activeSetTimer.exIdx = cur + 1;
          }
          Store.saveDraft(draft);
          renderLogTab(mount, Store.getState(), app);
          UI.toast(`Moved ${moved.name}`);
        }
      });
    }

    // Delete exercise (smart option to also remove from default routine)
    container.querySelectorAll('[data-remove-ex]').forEach(btn => {
      btn.addEventListener('click', () => {
        const exIdx = Number(btn.getAttribute('data-remove-ex'));
        const ex = draft.exercises[exIdx];
        if (!ex) return;
        const tpl = Store.getState().templates[draft.split] || [];
        const inTemplate = !isEditingPast && tpl.some(t => t.name.trim().toLowerCase() === ex.name.trim().toLowerCase());

        if (inTemplate) {
          UI.openModal({
            title: `Remove ${ex.name}?`,
            bodyHtml: `<p style="font-size:var(--text-sm);color:var(--ink-secondary);line-height:1.6;">Remove this exercise just from today's session, or also remove it from your default <strong>${U.escapeHtml(splitMeta.name)}</strong> routine?</p>`,
            footerHtml: `
              <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
              <button type="button" class="btn btn-secondary" data-rm-once>Just today</button>
              <button type="button" class="btn btn-danger-soft" data-rm-both>Today &amp; routine</button>
            `,
            onMount(card, close) {
              card.querySelector('[data-rm-once]').addEventListener('click', () => {
                commitActiveSetTimer(draft);
                draft.exercises.splice(exIdx, 1);
                Store.saveDraft(draft);
                app.syncSessionTimerUI();
                close();
                renderLogTab(mount, Store.getState(), app);
                UI.toast(`Removed ${ex.name} from this session`, 'trash');
              });
              card.querySelector('[data-rm-both]').addEventListener('click', () => {
                commitActiveSetTimer(draft);
                const target = ex.name.trim().toLowerCase();
                draft.exercises.splice(exIdx, 1);
                Store.saveDraft(draft);
                app.syncSessionTimerUI();
                close();
                const curTpl = [...(Store.getState().templates[draft.split] || [])];
                const rmIdx = curTpl[exIdx] && curTpl[exIdx].name.trim().toLowerCase() === target
                  ? exIdx
                  : curTpl.findIndex(t => t.name.trim().toLowerCase() === target);
                if (rmIdx >= 0) curTpl.splice(rmIdx, 1);
                Store.updateTemplate(draft.split, curTpl);
                UI.toast(`Removed ${ex.name} from ${splitMeta.name} routine`, 'trash');
              });
            }
          });
        } else {
          commitActiveSetTimer(draft);
          draft.exercises.splice(exIdx, 1);
          Store.saveDraft(draft);
          app.syncSessionTimerUI();
          renderLogTab(mount, Store.getState(), app);
          UI.toast(`Removed ${ex.name}`, 'trash');
        }
      });
    });

    // Add / match / delete set
    container.querySelectorAll('[data-add-set]').forEach(btn => {
      btn.addEventListener('click', () => {
        const exIdx = Number(btn.getAttribute('data-add-set'));
        const ex = draft.exercises[exIdx];
        const prev = ex.sets[ex.sets.length - 1];
        const clonePrev = () => {
          const copy = { ...prev, done: false };
          delete copy.setSec;
          return copy;
        };
        if (ex.type === 'cardio') {
          ex.sets.push(prev ? clonePrev() : { durationMin: '', distance: '', note: '', done: false });
        } else if (ex.type === 'timed') {
          ex.sets.push(prev ? clonePrev() : { durationSec: 60, note: '', done: false });
        } else {
          ex.sets.push(prev ? clonePrev() : { weight: 0, reps: 10, done: false });
        }
        Store.saveDraft(draft);
        renderLogTab(mount, Store.getState(), app);
      });
    });

    container.querySelectorAll('[data-match-set1]').forEach(btn => {
      btn.addEventListener('click', () => {
        const exIdx = Number(btn.getAttribute('data-match-set1'));
        const ex = draft.exercises[exIdx];
        if (!ex || ex.sets.length < 2) return;
        const firstBase = { ...ex.sets[0] };
        delete firstBase.done;
        delete firstBase.setSec;
        ex.sets = ex.sets.map((s, idx) => idx === 0 ? s : {
          ...firstBase,
          done: s.done,
          ...(s.setSec ? { setSec: s.setSec } : {})
        });
        Store.saveDraft(draft);
        renderLogTab(mount, Store.getState(), app);
        UI.toast(`Applied set 1 values across all ${ex.sets.length} sets`);
      });
    });

    container.querySelectorAll('[data-del-set]').forEach(btn => {
      btn.addEventListener('click', () => {
        commitActiveSetTimer(draft);
        const [exIdx, sIdx] = btn.getAttribute('data-del-set').split(':').map(Number);
        if (draft.exercises[exIdx].sets.length <= 1) {
          draft.exercises.splice(exIdx, 1);
        } else {
          draft.exercises[exIdx].sets.splice(sIdx, 1);
        }
        Store.saveDraft(draft);
        app.syncSessionTimerUI();
        renderLogTab(mount, Store.getState(), app);
      });
    });

    // Add exercise handlers (top toolbar, empty state, bottom card)
    const addExHandler = () => {
      openAddExerciseModal(draft.split, {
        allowSaveToTemplate: !isEditingPast,
        onAdd(chosen) {
          const curState = Store.getState();
          const last = !chosen.isCustom ? U.getLastExerciseLog(curState.workouts, chosen.name) : null;
          let sets;
          if (last && last.exercise.sets.length && (last.exercise.type || 'strength') === chosen.type) {
            sets = last.exercise.sets.map(s => {
              const copy = { ...s, done: false };
              delete copy.setSec;
              return copy;
            });
          } else {
            sets = makeSetsFromTemplateItem(chosen);
          }
          const newEx = { name: chosen.name, muscle: chosen.muscle, category: chosen.category || draft.split, type: chosen.type, sets };
          if (chosen.addAtTop) draft.exercises.unshift(newEx);
          else draft.exercises.push(newEx);
          Store.saveDraft(draft);

          if (chosen.saveToTemplate && !isEditingPast) {
            const curTpl = curState.templates[draft.split] || [];
            const tplEntry = templateItemFromDraftExercise(newEx);
            const nextTpl = chosen.addAtTop ? [tplEntry, ...curTpl] : [...curTpl, tplEntry];
            Store.updateTemplate(draft.split, nextTpl);
            UI.toast(`Added ${chosen.name} & saved to ${splitMeta.name} routine`);
            return;
          }
          renderLogTab(mount, Store.getState(), app);
          UI.toast(`Added ${chosen.name}`);
        }
      });
    };
    container.querySelector('#btn-add-ex-top').addEventListener('click', addExHandler);
    container.querySelector('#btn-add-ex').addEventListener('click', addExHandler);
    const emptyBtn = container.querySelector('#btn-add-ex-empty');
    if (emptyBtn) emptyBtn.addEventListener('click', addExHandler);

    const resetBtn = container.querySelector('#btn-reset-draft');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        const prevElapsed = draft.timerElapsedSec || 0;
        const prevStarted = draft.timerStartedAt || null;
        draft = buildDraftFromSplit(draft.split);
        draft.timerElapsedSec = prevElapsed;
        draft.timerStartedAt = prevStarted;
        Store.saveDraft(draft);
        renderLogTab(mount, Store.getState(), app);
        UI.toast(`Reloaded ${splitMeta.name} routine`, 'refresh');
      });
    }

    // Save / Update workout session
    container.querySelector('#btn-save-workout').addEventListener('click', () => {
      if (!draft.exercises.length) {
        UI.toast('Add at least one exercise before saving.', 'x');
        return;
      }
      const saveExercises = () => {
        // Always preserves exact per-set done:true/false — never auto-marks unchecked sets as done
        commitActiveSetTimer(draft);
        const cleaned = draft.exercises.map(ex => ({
          ...ex,
          sets: ex.sets.map(s => ({
            ...s,
            done: Boolean(s.done)
          }))
        })).filter(ex => ex.sets.length > 0);

        if (!cleaned.length) {
          UI.toast('No sets to save.', 'x');
          return;
        }
        const savedSplit = draft.split;
        const wasEditing = Boolean(draft.editingId);
        const recordId = draft.editingId || U.uid('wk');
        const elapsedSec = getDraftElapsedSec(draft);
        const recordedMin = elapsedSec > 0 ? Math.max(1, Math.round(elapsedSec / 60)) : 0;
        const doneCount = cleaned.reduce((sum, ex) => sum + ex.sets.filter(s => s.done).length, 0);
        const plannedCount = cleaned.reduce((sum, ex) => sum + ex.sets.length, 0);
        const pct = plannedCount > 0 ? Math.round((doneCount / plannedCount) * 100) : 0;
        const payload = {
          id: recordId,
          date: draft.date,
          split: savedSplit,
          durationMin: recordedMin,
          note: draft.note,
          createdAt: draft.editingCreatedAt || Date.now(),
          exercises: cleaned
        };
        app.stopTimer();
        draft = null;
        Store.saveDraft(null);
        app.syncSessionTimerUI();
        expandedSessionIds.add(recordId);
        if (wasEditing) {
          if (logOpts.onSaved) logOpts.onSaved({ wasEditing: true, split: savedSplit, doneCount, plannedCount, recordedMin });
          history.replaceState(null, '', '#/progress?tab=history');
          Store.addWorkout(payload);
          UI.toast(`Updated ${U.SPLIT_META[savedSplit].name} (${doneCount}/${plannedCount} sets · ${pct}%)`);
        } else {
          if (logOpts.onSaved) logOpts.onSaved({ wasEditing: false, split: savedSplit, doneCount, plannedCount, recordedMin });
          history.replaceState(null, '', '#/today');
          Store.addWorkout(payload);
          const durSuffix = recordedMin > 0 ? ` · ${recordedMin}m` : '';
          UI.toast(doneCount === plannedCount
            ? `Full ${U.SPLIT_META[savedSplit].name} workout saved (100%${durSuffix})!`
            : (doneCount === 0
                ? `${U.SPLIT_META[savedSplit].name} logged as skipped (0/${plannedCount})`
                : `${U.SPLIT_META[savedSplit].name} saved (${doneCount}/${plannedCount} sets · ${pct}%${durSuffix})`));
        }
      };

      const previewSummary = U.summarizeWorkout({
        exercises: draft.exercises.map(ex => ({
          ...ex,
          sets: (ex.sets || []).map(s => ({ ...s, done: Boolean(s.done) }))
        }))
      });
      const totalSets = previewSummary.plannedSets;
      const doneSets = previewSummary.totalSets;
      const skippedSets = previewSummary.skippedSets;
      const pct = previewSummary.completionPct;

      if (isEditingPast || (totalSets > 0 && doneSets === totalSets)) {
        saveExercises();
      } else if (doneSets === 0) {
        UI.openModal({
          title: 'No sets checked off',
          bodyHtml: `
            <p style="font-size:var(--text-sm);color:var(--ink-secondary);line-height:1.6;">
              Unchecked sets are <strong>never</strong> marked done automatically. Tap <strong>✓</strong> on each set you completed to track consistency honestly, discard this session, or log it as missed (<strong>0/${totalSets}</strong> sets).
            </p>
          `,
          footerHtml: `
            <button type="button" class="btn btn-ghost btn-sm" data-discard-zero style="margin-right:auto;color:var(--fig);">Discard</button>
            <button type="button" class="btn btn-secondary" data-save-missed>Log as skipped (0/${totalSets})</button>
            <button type="button" class="btn btn-primary" data-modal-close>Keep editing</button>
          `,
          onMount(card, close) {
            card.querySelector('[data-save-missed]').addEventListener('click', () => {
              close();
              saveExercises();
            });
            card.querySelector('[data-discard-zero]').addEventListener('click', () => {
              close();
              discardDraft(app);
              if (logOpts.onDiscarded) logOpts.onDiscarded();
              UI.toast('Active workout discarded');
            });
          }
        });
      } else {
        const exParts = [];
        if (previewSummary.doneExercises > 0) exParts.push(`${previewSummary.doneExercises} completed`);
        if (previewSummary.partialExercises > 0) exParts.push(`${previewSummary.partialExercises} partial`);
        if (previewSummary.skippedExercises > 0) exParts.push(`${previewSummary.skippedExercises} skipped`);
        UI.openModal({
          title: 'Finish partial workout?',
          bodyHtml: `
            <div class="stack-sm">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:var(--text-sm);" class="tabular">
                <strong>${doneSets} of ${totalSets} sets done</strong>
                <span class="badge badge-honey">${pct}% complete</span>
              </div>
              <div class="wk-progress-track">
                <div class="wk-progress-fill" style="width:${pct}%;background:var(--honey);"></div>
              </div>
              ${exParts.length ? `<div style="font-size:var(--text-xs);color:var(--ink-muted);" class="tabular">Exercises (${previewSummary.totalExercises}): ${U.escapeHtml(exParts.join(' · '))}</div>` : ''}
              <p style="font-size:var(--text-sm);color:var(--ink-secondary);line-height:1.6;">
                The remaining <strong>${skippedSets} unchecked ${skippedSets === 1 ? 'set' : 'sets'}</strong> will stay saved as <strong>skipped</strong> so your workout completion consistency stays accurate (they won't count toward lifted volume or PRs).
              </p>
            </div>
          `,
          footerHtml: `
            <button type="button" class="btn btn-secondary" data-modal-close>Keep editing</button>
            <button type="button" class="btn btn-primary" data-save-logged>Finish &amp; save (${doneSets}/${totalSets})</button>
          `,
          onMount(card, close) {
            card.querySelector('[data-save-logged]').addEventListener('click', () => { close(); saveExercises(); });
          }
        });
      }
    });
  }

  /* ---- Tab 2: Edit Routines (Full Default Weight, Reps, Sets & Exercise Customizer) ---- */
  function renderRoutinesTab(mount, state, app) {
    const unit = state.settings.unit;
    const dUnit = U.distUnit(unit);
    const list = state.templates[templateSplit] || [];
    const meta = U.SPLIT_META[templateSplit];
    const dayNum = dayNumberOf(templateSplit);
    const totalSets = list.reduce((s, ex) => s + (Number(ex.defaultSets) || (ex.type === 'cardio' ? 1 : 3)), 0);

    const schedule = state.schedule || Seed.getDefaultSchedule();
    const todayDow = U.weekdayKeyOf(U.todayKey());

    const scheduleSlot = mount.querySelector('#workouts-schedule-slot');
    const routinesSlot = mount.querySelector('#workouts-routines-slot');
    if (!scheduleSlot || !routinesSlot) return;

    scheduleSlot.innerHTML = `
      <!-- Compact Weekly Schedule Card (controls what Today prompts you to start) -->
      <section class="card card-compact" aria-label="Weekly workout schedule">
        <div class="card-header" style="margin-bottom:${schedule.mode === 'weekly' ? '14px' : '8px'};">
          <div>
            <h2 class="card-title" style="font-size:1.08rem;">Weekly schedule</h2>
            <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">
              ${schedule.mode === 'weekly'
                ? 'Assign which workout Today prompts you to start on each day of the week.'
                : 'Auto-advances Push → Pull → Legs → Core / Cardio after each completed workout.'}
            </div>
          </div>
          <div class="segmented" role="group" aria-label="Schedule mode">
            <button type="button" class="${schedule.mode === 'weekly' ? 'is-active' : ''}" data-sched-mode="weekly">By weekday</button>
            <button type="button" class="${schedule.mode === 'rotation' ? 'is-active' : ''}" data-sched-mode="rotation">Auto rotation</button>
          </div>
        </div>

        ${schedule.mode === 'weekly' ? `
          <div class="schedule-grid">
            ${U.WEEKDAY_KEYS.map(dk => {
              const assigned = (schedule.days && schedule.days[dk]) || 'rest';
              const isToday = dk === todayDow;
              return `
                <div class="schedule-day ${isToday ? 'is-today' : ''}">
                  <label class="schedule-day-label" for="sched-${dk}">
                    <span>${U.WEEKDAY_SHORT[dk]}</span>
                    ${isToday ? '<span style="font-size:0.58rem;letter-spacing:0.03em;">•</span>' : ''}
                  </label>
                  <select id="sched-${dk}" class="schedule-select is-${assigned}" data-sched-day="${dk}" aria-label="${U.WEEKDAY_LONG[dk]} workout">
                    <option value="push" ${assigned === 'push' ? 'selected' : ''}>Push</option>
                    <option value="pull" ${assigned === 'pull' ? 'selected' : ''}>Pull</option>
                    <option value="legs" ${assigned === 'legs' ? 'selected' : ''}>Legs</option>
                    <option value="core" ${assigned === 'core' ? 'selected' : ''}>Core / Cardio</option>
                    <option value="rest" ${assigned === 'rest' ? 'selected' : ''}>Rest</option>
                  </select>
                </div>
              `;
            }).join('')}
          </div>
        ` : `
          <div style="font-size:var(--text-xs);color:var(--ink-secondary);padding:6px 2px;">
            Next scheduled in rotation: <strong>${U.escapeHtml(U.SPLIT_META[U.getNextSplit(state.workouts)].name)} Day</strong> — start it from <a href="#/today" style="color:var(--accent);font-weight:600;text-decoration:underline;text-underline-offset:3px;">Today</a>.
          </div>
        `}
      </section>
    `;

    routinesSlot.innerHTML = `
      <div class="stack-md">
        <!-- Exact Same Ordered 4-Day Split Cards: 1. Push → 2. Pull → 3. Legs → 4. Core / Cardio -->
        ${renderSplitCardsHtml(templateSplit, state, { showUpNext: false, dataAttr: 'data-tsplit' })}

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Day ${dayNum} · ${U.escapeHtml(meta.name)} routine</h2>
              <div id="routine-meta-count" style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:3px;" class="tabular">
                ${list.length} ${list.length === 1 ? 'exercise' : 'exercises'} · ${totalSets} target ${totalSets === 1 ? 'set' : 'sets'} · Hold &amp; drag any exercise to reorder.
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" id="btn-add-tpl-ex">${Icons.plus} Add exercise</button>
            </div>
          </div>

          ${list.length === 0 ? `
            <div class="empty-state" style="padding:34px 16px;">
              <div class="empty-state-icon">${Icons.dumbbell}</div>
              <div style="font-weight:600;color:var(--ink-primary);">No exercises in your ${U.escapeHtml(meta.name)} routine</div>
              <div style="font-size:var(--text-xs);">Click Add exercise above to build out Day ${dayNum}.</div>
            </div>
          ` : `
            <div class="stack-xs" id="routine-exercise-list" data-drag-nested>
              ${list.map((ex, i) => {
                const t = ex.type || 'strength';
                return `
                  <div class="routine-row" data-tpl-row="${i}">
                    <div class="routine-row-lead">
                      <span class="drag-grip" data-drag-handle title="Hold &amp; drag to reorder" aria-hidden="true">${Icons.grip}</span>
                      <div class="routine-row-info">
                        <div style="font-weight:650;font-size:var(--text-sm);color:var(--ink-primary);">${U.escapeHtml(ex.name)}</div>
                        <div style="font-size:0.72rem;color:var(--ink-muted);margin-top:2px;">
                          ${U.escapeHtml(ex.muscle || meta.name)} · ${t === 'cardio' ? 'Cardio' : t === 'timed' ? 'Timed hold' : 'Weight & reps'}
                          ${Array.isArray(ex.defaultSetList) && ex.defaultSetList.length > 1 ? ' · <span style="color:var(--accent);">Custom per-set</span>' : ''}
                        </div>
                      </div>
                    </div>

                    <div class="routine-row-fields">
                      ${t === 'cardio' ? `
                        <label class="routine-mini-field">
                          <span>Minutes</span>
                          <input type="number" min="0" max="300" class="input tabular" data-tpl-field="defaultMin" data-tpl-idx="${i}" value="${ex.defaultMin !== '' && ex.defaultMin !== undefined && Number(ex.defaultMin) > 0 ? ex.defaultMin : ''}" placeholder="—" />
                        </label>
                        <label class="routine-mini-field">
                          <span>Dist (${U.escapeHtml(dUnit)})</span>
                          <input type="number" step="0.1" min="0" class="input tabular" data-tpl-field="defaultDist" data-tpl-idx="${i}" value="${ex.defaultDist !== '' && ex.defaultDist !== undefined && Number(ex.defaultDist) > 0 ? U.round1(Number(ex.defaultDist)) : ''}" placeholder="—" />
                        </label>
                        <label class="routine-mini-field">
                          <span>Pace / Incline</span>
                          <input type="text" maxlength="50" class="input is-wide" data-tpl-field="defaultNote" data-tpl-idx="${i}" value="${U.escapeHtml(ex.defaultNote || '')}" placeholder="e.g. 2.8 mph" />
                        </label>
                      ` : t === 'timed' ? `
                        <label class="routine-mini-field">
                          <span>Sets</span>
                          <input type="number" min="1" max="12" class="input is-narrow tabular" data-tpl-field="defaultSets" data-tpl-idx="${i}" value="${ex.defaultSets ?? 3}" />
                        </label>
                        <label class="routine-mini-field">
                          <span>Seconds</span>
                          <input type="number" step="5" min="5" max="600" class="input tabular" data-tpl-field="defaultSec" data-tpl-idx="${i}" value="${ex.defaultSec ?? 60}" />
                        </label>
                      ` : `
                        <label class="routine-mini-field">
                          <span>Sets</span>
                          <input type="number" min="1" max="12" class="input is-narrow tabular" data-tpl-field="defaultSets" data-tpl-idx="${i}" value="${ex.defaultSets ?? 3}" />
                        </label>
                        <label class="routine-mini-field">
                          <span>Weight (${U.escapeHtml(unit)})</span>
                          <input type="number" step="0.5" min="0" class="input tabular" data-tpl-field="defaultWeight" data-tpl-idx="${i}" value="${ex.defaultWeight !== '' && ex.defaultWeight !== undefined ? U.fmtLift(ex.defaultWeight) : 0}" placeholder="0" />
                        </label>
                        <label class="routine-mini-field">
                          <span>Reps</span>
                          <input type="number" min="1" max="100" class="input is-narrow tabular" data-tpl-field="defaultReps" data-tpl-idx="${i}" value="${ex.defaultReps ?? 10}" />
                        </label>
                      `}
                    </div>

                    <div class="exercise-card-actions routine-row-actions">
                      <button type="button" class="btn-icon" data-tpl-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move up" title="Move up">↑</button>
                      <button type="button" class="btn-icon" data-tpl-down="${i}" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Move down" title="Move down">↓</button>
                      <button type="button" class="btn-icon" data-tpl-edit="${i}" aria-label="Edit ${U.escapeHtml(ex.name)}" title="Rename or change type">${Icons.edit}</button>
                      <button type="button" class="btn-icon is-danger" data-tpl-del="${i}" aria-label="Delete ${U.escapeHtml(ex.name)}" title="Delete exercise">${Icons.trash}</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}

          <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border-hairline);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <span style="font-size:0.72rem;color:var(--ink-muted);">Enter <strong>0</strong> weight for bodyweight movements (e.g. Pull-Ups, Hanging Knee Raises).</span>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-reset-tpls">${Icons.refresh} Restore all defaults</button>
          </div>
        </section>
      </div>
    `;

    // Weekly schedule controls
    scheduleSlot.querySelectorAll('[data-sched-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-sched-mode');
        Store.updateSchedule({ mode });
        UI.toast(mode === 'weekly' ? 'Switched to weekday schedule' : 'Switched to auto 4-day rotation');
      });
    });

    scheduleSlot.querySelectorAll('[data-sched-day]').forEach(sel => {
      sel.addEventListener('change', () => {
        const dk = sel.getAttribute('data-sched-day');
        const val = sel.value;
        Store.updateSchedule({ days: { [dk]: val } });
        UI.toast(`${U.WEEKDAY_LONG[dk]} set to ${val === 'rest' ? 'Rest' : U.SPLIT_META[val].name}`);
      });
    });

    const container = routinesSlot;

    // Hold-to-drag reorder exercises inside the routine
    if (cleanRoutineDrag) { cleanRoutineDrag(); cleanRoutineDrag = null; }
    const routineListEl = container.querySelector('#routine-exercise-list');
    if (routineListEl && list.length >= 2) {
      cleanRoutineDrag = UI.enableHoldReorder(routineListEl, {
        itemSelector: '.routine-row',
        onReorder(fromIdx, toIdx) {
          const cur = [...(Store.getState().templates[templateSplit] || [])];
          if (fromIdx < 0 || toIdx < 0 || fromIdx >= cur.length || toIdx >= cur.length) return;
          const [moved] = cur.splice(fromIdx, 1);
          cur.splice(toIdx, 0, moved);
          Store.updateTemplate(templateSplit, cur);
          refreshDraftIfUnstartedFor(templateSplit);
          UI.toast(`Moved ${moved.name}`);
        }
      });
    }

    // Switch split card (Push / Pull / Legs / Core / Cardio)
    container.querySelectorAll('[data-tsplit]').forEach(btn => {
      btn.addEventListener('click', () => {
        templateSplit = btn.getAttribute('data-tsplit');
        renderRoutinesTab(mount, Store.getState(), app);
      });
    });

    // Silent inline editing for Sets, Weight, Reps, Seconds, Minutes, Distance, Note (no focus loss!)
    container.querySelectorAll('[data-tpl-field]').forEach(inp => {
      inp.addEventListener('input', () => {
        const idx = Number(inp.getAttribute('data-tpl-idx'));
        const field = inp.getAttribute('data-tpl-field');
        const cur = Store.getState().templates[templateSplit] || [];
        if (!cur[idx]) return;
        let val;
        if (field === 'defaultNote') {
          val = inp.value;
        } else if (field === 'defaultDist' || field === 'defaultMin') {
          const parsed = inp.value === '' ? '' : Math.max(0, Number(inp.value) || 0);
          val = parsed !== '' && parsed > 0 ? parsed : '';
        } else if (field === 'defaultSets') {
          val = Math.max(1, Math.min(12, Number(inp.value) || 1));
        } else {
          val = inp.value === '' ? 0 : Math.max(0, Number(inp.value) || 0);
        }
        const updatedItem = { ...cur[idx], [field]: val, updatedAt: Date.now() };
        delete updatedItem.defaultSetList; // uniform inline override replaces custom pyramid list
        const next = cur.map((x, i) => i === idx ? updatedItem : x);
        Store.updateTemplate(templateSplit, next, { silent: true });
        refreshDraftIfUnstartedFor(templateSplit);
        const metaEl = container.querySelector('#routine-meta-count');
        if (metaEl) {
          const sumSets = next.reduce((s, ex) => s + (Number(ex.defaultSets) || (ex.type === 'cardio' ? 1 : 3)), 0);
          metaEl.textContent = `${next.length} ${next.length === 1 ? 'exercise' : 'exercises'} · ${sumSets} target ${sumSets === 1 ? 'set' : 'sets'} · Changes save automatically for your next session.`;
        }
      });
    });

    // Reorder
    container.querySelectorAll('[data-tpl-up]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-tpl-up'));
        const cur = [...(Store.getState().templates[templateSplit] || [])];
        if (i <= 0) return;
        [cur[i - 1], cur[i]] = [cur[i], cur[i - 1]];
        Store.updateTemplate(templateSplit, cur);
        refreshDraftIfUnstartedFor(templateSplit);
      });
    });

    container.querySelectorAll('[data-tpl-down]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-tpl-down'));
        const cur = [...(Store.getState().templates[templateSplit] || [])];
        if (i >= cur.length - 1) return;
        [cur[i], cur[i + 1]] = [cur[i + 1], cur[i]];
        Store.updateTemplate(templateSplit, cur);
        refreshDraftIfUnstartedFor(templateSplit);
      });
    });

    // Rename / change muscle / change type
    container.querySelectorAll('[data-tpl-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-tpl-edit'));
        const cur = [...(Store.getState().templates[templateSplit] || [])];
        const ex = cur[i];
        if (!ex) return;
        openEditExerciseModal(ex, {
          split: templateSplit,
          showTemplateSync: false,
          onSave({ name, muscle, category, type }) {
            const prevType = ex.type || 'strength';
            const typeChanged = type !== prevType;
            const updated = {
              ...ex,
              name,
              muscle,
              category,
              type,
              defaultSets: type === 'cardio' ? 1 : (ex.defaultSets || 3),
              defaultWeight: ex.defaultWeight ?? 0,
              defaultReps: ex.defaultReps ?? 10,
              defaultSec: ex.defaultSec ?? 60,
              defaultMin: type === 'cardio'
                ? (!typeChanged && ex.defaultMin !== undefined && ex.defaultMin !== null && ex.defaultMin !== '' && Number(ex.defaultMin) > 0 ? Number(ex.defaultMin) : '')
                : '',
              defaultDist: type === 'cardio'
                ? (!typeChanged && ex.defaultDist !== undefined && ex.defaultDist !== null && ex.defaultDist !== '' && Number(ex.defaultDist) > 0 ? Number(ex.defaultDist) : '')
                : '',
              defaultNote: typeChanged ? '' : (ex.defaultNote || ''),
              updatedAt: Date.now()
            };
            if (typeChanged) delete updated.defaultSetList;
            cur[i] = updated;
            Store.updateTemplate(templateSplit, cur);
            refreshDraftIfUnstartedFor(templateSplit);
            UI.toast(`Updated ${name}`);
          }
        });
      });
    });

    // Delete from routine
    container.querySelectorAll('[data-tpl-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-tpl-del'));
        const cur = Store.getState().templates[templateSplit] || [];
        const removed = cur[i];
        const next = cur.filter((_, idx) => idx !== i);
        Store.updateTemplate(templateSplit, next);
        refreshDraftIfUnstartedFor(templateSplit);
        if (removed) UI.toast(`Deleted ${removed.name} from ${meta.name}`, 'trash');
      });
    });

    // Add exercise to routine
    container.querySelector('#btn-add-tpl-ex').addEventListener('click', () => {
      openAddExerciseModal(templateSplit, {
        allowSaveToTemplate: false,
        onAdd(chosen) {
          const cur = Store.getState().templates[templateSplit] || [];
          const newItem = {
            name: chosen.name,
            muscle: chosen.muscle,
            category: chosen.category || templateSplit,
            type: chosen.type,
            defaultSets: chosen.defaultSets,
            defaultWeight: chosen.defaultWeight,
            defaultReps: chosen.defaultReps,
            defaultSec: chosen.defaultSec,
            defaultMin: chosen.type === 'cardio' ? (chosen.defaultMin ?? '') : '',
            defaultDist: chosen.type === 'cardio' ? (chosen.defaultDist ?? '') : '',
            defaultNote: chosen.type === 'cardio' ? (chosen.defaultNote || '') : '',
            updatedAt: Date.now()
          };
          const next = chosen.addAtTop ? [newItem, ...cur] : [...cur, newItem];
          Store.updateTemplate(templateSplit, next);
          refreshDraftIfUnstartedFor(templateSplit);
          UI.toast(`Added ${chosen.name} to ${chosen.addAtTop ? 'start of ' : ''}${meta.name} routine`);
        }
      });
    });

    // Restore defaults
    container.querySelector('#btn-reset-tpls').addEventListener('click', () => {
      UI.confirmDialog({
        title: 'Restore default routines?',
        message: 'Resets Push, Pull, Legs, and Core / Cardio routines back to the built-in exercises. Your logged workout history will not be affected.',
        confirmLabel: 'Restore defaults',
        onConfirm() {
          app.stopTimer();
          Store.saveDraft(null);
          draft = null;
          app.syncSessionTimerUI();
          Store.resetTemplates();
          UI.toast('Default routines restored');
        }
      });
    });
  }

  /* ---- Tab 3: History (with Edit session, Repeat session & Delete) ---- */
  function renderHistoryTab(mount, state, app) {
    const unit = state.settings.unit;
    const dUnit = U.distUnit(unit);
    const list = state.workouts
      .filter(w => historyFilter === 'all' || w.split === historyFilter)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

    const container = mount.querySelector('#workouts-tab-body') || mount;
    container.innerHTML = `
      <div class="stack-md">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div class="segmented" role="group" aria-label="Filter by split">
            <button type="button" class="${historyFilter === 'all' ? 'is-active' : ''}" data-hfilter="all">All (${state.workouts.length})</button>
            ${U.SPLIT_ORDER.map(sp => {
              const cnt = state.workouts.filter(w => w.split === sp).length;
              return `<button type="button" class="${historyFilter === sp ? 'is-active' : ''}" data-hfilter="${sp}">${U.escapeHtml(sp === 'core' ? 'Core' : U.SPLIT_META[sp].name)} (${cnt})</button>`;
            }).join('')}
          </div>
        </div>

        ${list.length === 0 ? `
          <div class="card empty-state">
            <div class="empty-state-icon">${Icons.dumbbell}</div>
            <div style="font-weight:600;color:var(--ink-primary);">No sessions logged yet</div>
            <div style="font-size:var(--text-sm);">Start today's scheduled workout from <a href="#/today" style="color:var(--accent);font-weight:600;text-decoration:underline;text-underline-offset:3px;">Today</a> to record your first session.</div>
          </div>
        ` : `
          <div class="stack-sm">
            ${list.map(wk => {
              const st = U.summarizeWorkout(wk);
              const open = expandedSessionIds.has(wk.id);
              const setLabel = st.skippedSets > 0
                ? `${st.totalSets}/${st.plannedSets} sets done`
                : `${st.totalSets} sets`;
              const exLabel = st.skippedSets > 0
                ? `${st.doneExercises}/${st.totalExercises} exercises finished`
                : `${wk.exercises.length} exercises`;
              const bits = [exLabel, setLabel];
              if (st.totalVolume > 0) bits.push(`${U.fmtNumber(st.totalVolume)} ${unit}`);
              if (st.totalCardioMin > 0) bits.push(`${st.totalCardioMin} min cardio`);
              if (wk.durationMin) bits.push(`${wk.durationMin}m`);
              const compBadge = st.isFull
                ? `<span class="badge badge-olive tabular" style="font-size:0.64rem;padding:2px 7px;">Full · 100%</span>`
                : (st.isMissed
                    ? `<span class="badge badge-fig tabular" style="font-size:0.64rem;padding:2px 7px;">0% · Missed</span>`
                    : `<span class="badge badge-honey tabular" style="font-size:0.64rem;padding:2px 7px;">${st.completionPct}% · ${st.skippedSets} skipped</span>`);
              const barColor = st.isFull ? 'var(--olive)' : (st.isMissed ? 'var(--fig)' : 'var(--honey)');
              return `
                <article class="history-card">
                  <button type="button" class="history-head" data-toggle-hist="${wk.id}" aria-expanded="${open}">
                    <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;min-width:0;flex:1;">
                      ${UI.splitBadgeHtml(wk.split)}
                      <div style="min-width:0;flex:1;">
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:650;font-size:var(--text-sm);color:var(--ink-primary);">
                          <span>${U.escapeHtml(U.formatDateMedium(wk.date))}</span>
                          ${compBadge}
                        </div>
                        <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;" class="tabular">
                          ${U.escapeHtml(bits.join(' · '))}
                        </div>
                        ${!st.isFull ? `
                          <div class="history-comp-track" aria-hidden="true">
                            <div class="history-comp-fill" style="width:${st.completionPct}%;background:${barColor};"></div>
                          </div>
                        ` : ''}
                      </div>
                    </div>
                    <span style="width:18px;height:18px;color:var(--ink-muted);transition:transform 180ms;transform:rotate(${open ? 180 : 0}deg);">${Icons.chevronDown}</span>
                  </button>

                  ${open ? `
                    <div class="history-body">
                      ${wk.note ? `<p style="font-size:var(--text-xs);color:var(--ink-secondary);font-style:italic;padding:12px 0 4px;">“${U.escapeHtml(wk.note)}”</p>` : ''}
                      <div>
                        ${wk.exercises.map(ex => {
                          const exSets = ex.sets || [];
                          const exDone = exSets.filter(s => s.done !== false).length;
                          const allSkipped = exSets.length > 0 && exDone === 0;
                          const partSkipped = exDone > 0 && exDone < exSets.length;
                          const chipsHtml = exSets.map(s => {
                            const isSkipped = s.done === false;
                            let txt = '';
                            if (ex.type === 'cardio') {
                              txt = [
                                s.durationMin ? `${s.durationMin} min` : '',
                                s.distance ? `${U.round1(Number(s.distance))} ${dUnit}` : '',
                                s.note || ''
                              ].filter(Boolean).join(' · ') || 'Cardio';
                            } else if (ex.type === 'timed') {
                              txt = `${s.durationSec || 0}s${s.note ? ` (${s.note})` : ''}`;
                            } else {
                              txt = `${Number(s.weight) > 0 ? `${U.fmtLift(s.weight)} ${unit}` : 'BW'} × ${s.reps || 0}${Number(s.setSec) > 0 ? ` (${U.formatSetTime(s.setSec)})` : ''}`;
                            }
                            return `<span class="${isSkipped ? 'set-chip-skipped' : 'set-chip-done'}" title="${isSkipped ? 'Skipped' : 'Completed'}">${U.escapeHtml(txt)}</span>`;
                          }).join('<span style="color:var(--border-strong);">·</span>');
                          return `
                            <div class="history-ex-item">
                              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                                <strong style="color:${allSkipped ? 'var(--ink-muted)' : 'var(--ink-primary)'};${allSkipped ? 'text-decoration:line-through;' : ''}">${U.escapeHtml(ex.name)}</strong>
                                ${ex.muscle ? `<span style="font-size:0.72rem;color:var(--ink-muted);">${U.escapeHtml(ex.muscle)}</span>` : ''}
                                ${allSkipped
                                  ? `<span class="badge badge-neutral" style="font-size:0.6rem;padding:1px 6px;">Skipped</span>`
                                  : (partSkipped ? `<span class="badge badge-honey tabular" style="font-size:0.6rem;padding:1px 6px;">${exDone}/${exSets.length}</span>` : '')}
                              </div>
                              <div class="set-chip-list tabular" style="font-size:var(--text-xs);">${chipsHtml}</div>
                            </div>
                          `;
                        }).join('')}
                      </div>
                      <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px;">
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-wk="${wk.id}">${Icons.edit} Edit session</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-repeat-wk="${wk.id}">${Icons.refresh} Repeat session</button>
                        <button type="button" class="btn btn-danger-soft btn-sm" data-del-wk="${wk.id}">${Icons.trash} Delete</button>
                      </div>
                    </div>
                  ` : ''}
                </article>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;

    container.querySelectorAll('[data-hfilter]').forEach(btn => {
      btn.addEventListener('click', () => {
        historyFilter = btn.getAttribute('data-hfilter');
        renderHistoryTab(mount, state, app);
      });
    });

    container.querySelectorAll('[data-toggle-hist]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-toggle-hist');
        if (expandedSessionIds.has(id)) expandedSessionIds.delete(id);
        else expandedSessionIds.add(id);
        renderHistoryTab(mount, state, app);
      });
    });

    container.querySelectorAll('[data-edit-wk]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-edit-wk');
        const wk = state.workouts.find(w => w.id === id);
        if (!wk) return;
        const loadForEdit = () => {
          app.stopTimer();
          draft = {
            editingId: wk.id,
            editingCreatedAt: wk.createdAt || Date.now(),
            split: wk.split,
            date: wk.date,
            timerElapsedSec: Math.max(0, Number(wk.durationMin) || 0) * 60,
            timerStartedAt: null,
            activeSetTimer: null,
            note: wk.note || '',
            exercises: wk.exercises.map(ex => ({
              ...ex,
              sets: ex.sets.map(s => ({ ...s, done: s.done !== false }))
            }))
          };
          Store.saveDraft(draft);
          app.syncSessionTimerUI();
          window.location.hash = '#/today?workout=1';
        };
        if (hasDraftWork()) {
          UI.confirmDialog({
            title: 'Replace active workout?',
            message: 'You have an unsaved workout in progress on Today. Editing this saved session will discard that in-progress draft.',
            confirmLabel: 'Edit saved session',
            danger: true,
            onConfirm: loadForEdit
          });
        } else {
          loadForEdit();
        }
      });
    });

    container.querySelectorAll('[data-repeat-wk]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-repeat-wk');
        const wk = state.workouts.find(w => w.id === id);
        if (!wk) return;
        const loadRepeat = () => {
          app.stopTimer();
          draft = {
            editingId: null,
            editingCreatedAt: null,
            split: wk.split,
            date: U.todayKey(),
            timerElapsedSec: 0,
            timerStartedAt: Date.now(),
            activeSetTimer: null,
            note: '',
            exercises: wk.exercises.map(ex => ({
              ...ex,
              sets: ex.sets.map(s => {
                const copy = { ...s, done: false };
                delete copy.setSec;
                return copy;
              })
            }))
          };
          Store.saveDraft(draft);
          app.syncSessionTimerUI();
          window.location.hash = '#/today?workout=1';
          UI.toast(`Started ${U.SPLIT_META[wk.split].name} from previous log`);
        };
        if (hasDraftWork()) {
          UI.confirmDialog({
            title: 'Replace active workout?',
            message: 'You have an unsaved workout in progress on Today. Repeating this past session will replace that draft.',
            confirmLabel: 'Start repeat',
            danger: true,
            onConfirm: loadRepeat
          });
        } else {
          loadRepeat();
        }
      });
    });

    container.querySelectorAll('[data-del-wk]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-del-wk');
        const wk = state.workouts.find(w => w.id === id);
        if (!wk) return;
        UI.confirmDialog({
          title: 'Delete workout?',
          message: `Remove your ${U.SPLIT_META[wk.split].name} session from ${U.formatDateMedium(wk.date)}?`,
          confirmLabel: 'Delete',
          danger: true,
          onConfirm() {
            Store.deleteWorkout(id);
            UI.toast('Workout deleted', 'trash');
          }
        });
      });
    });
  }

  /* ---- Quick Log / Edit Walk or Run Modal (reused on Today & Workouts) ---- */
  function openQuickActivityModal(existing = null, defaultDate = null) {
    const unit = Store.getState().settings.unit;
    const dUnit = U.distUnit(unit);
    let mType = existing ? (existing.type === 'run' ? 'run' : 'walk') : 'walk';
    const defDate = existing ? existing.date : (defaultDate || U.todayKey());
    const defMin = existing && Number(existing.durationMin) > 0 ? existing.durationMin : '';
    const defDist = existing && existing.distance !== '' && existing.distance !== undefined && Number(existing.distance) > 0
      ? U.round1(Number(existing.distance))
      : '';
    const defNote = existing ? (existing.note || '') : '';
    const presets = [10, 15, 20, 30, 45, 60];

    UI.openModal({
      title: existing ? `Edit ${mType}` : 'Log a walk or run',
      maxWidth: 450,
      bodyHtml: `
        <form id="modal-act-form" class="stack-sm">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div class="segmented" role="radiogroup" aria-label="Activity type">
              <button type="button" class="${mType === 'walk' ? 'is-active' : ''}" data-mact-type="walk">Walk</button>
              <button type="button" class="${mType === 'run' ? 'is-active' : ''}" data-mact-type="run">Run</button>
            </div>
            <input type="date" id="ma-date" class="input" style="width:auto;padding:6px 10px;font-size:var(--text-xs);" value="${U.escapeHtml(defDate)}" />
          </div>

          <div class="field">
            <span class="field-label">Quick duration (optional)</span>
            <div class="preset-chips" role="group" aria-label="Duration presets">
              ${presets.map(m => `
                <button type="button" class="preset-chip tabular ${defMin !== '' && Number(defMin) === m ? 'is-active' : ''}" data-mact-preset="${m}">${m}m</button>
              `).join('')}
            </div>
          </div>

          <div class="grid-2">
            <div class="field">
              <label class="field-label" for="ma-min">Minutes (optional)</label>
              <div class="input-with-unit">
                <input type="number" id="ma-min" min="0" max="600" step="1" class="input tabular" value="${defMin}" placeholder="—" />
                <span class="input-unit-tag">min</span>
              </div>
            </div>
            <div class="field">
              <label class="field-label" for="ma-dist">Distance (optional)</label>
              <div class="input-with-unit">
                <input type="number" id="ma-dist" min="0" max="200" step="0.1" class="input tabular" value="${defDist}" placeholder="—" />
                <span class="input-unit-tag">${U.escapeHtml(dUnit)}</span>
              </div>
            </div>
          </div>

          <div class="field">
            <label class="field-label" for="ma-note">Pace / note (optional)</label>
            <input type="text" id="ma-note" class="input" maxlength="80" value="${U.escapeHtml(defNote)}" placeholder="e.g. 2.8 mph, pre-workout, post-workout..." />
          </div>
          <p class="field-hint">All fields are optional — enter just distance, pace, time, or none. Grouped neatly by day.</p>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
        <button type="submit" form="modal-act-form" class="btn btn-primary" id="ma-submit-btn">${existing ? 'Save changes' : (mType === 'run' ? 'Log run' : 'Log walk')}</button>
      `,
      onMount(card, close) {
        const minInp = card.querySelector('#ma-min');
        const distInp = card.querySelector('#ma-dist');
        const noteInp = card.querySelector('#ma-note');
        const dateInp = card.querySelector('#ma-date');
        const subBtn = card.querySelector('#ma-submit-btn');

        const syncChips = () => {
          const cur = Number(minInp.value);
          card.querySelectorAll('[data-mact-preset]').forEach(b => {
            b.classList.toggle('is-active', Number(b.getAttribute('data-mact-preset')) === cur);
          });
        };

        card.querySelectorAll('[data-mact-type]').forEach(btn => {
          btn.addEventListener('click', () => {
            mType = btn.getAttribute('data-mact-type');
            card.querySelectorAll('[data-mact-type]').forEach(b => b.classList.toggle('is-active', b === btn));
            if (!existing) subBtn.textContent = mType === 'run' ? 'Log run' : 'Log walk';
          });
        });

        card.querySelectorAll('[data-mact-preset]').forEach(btn => {
          btn.addEventListener('click', () => {
            const val = btn.getAttribute('data-mact-preset');
            minInp.value = minInp.value === val ? '' : val;
            syncChips();
          });
        });

        minInp.addEventListener('input', syncChips);

        card.querySelector('#modal-act-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const rawMin = minInp.value.trim();
          const mins = rawMin === '' ? '' : Math.max(0, Math.round(Number(rawMin) || 0));
          const cleanMin = mins !== '' && mins > 0 ? mins : '';
          const savedDate = dateInp.value || U.todayKey();
          const rawDist = distInp.value.trim();
          const distVal = rawDist === '' ? '' : Math.max(0, Number(rawDist) || 0);
          const cleanDist = distVal !== '' && distVal > 0 ? distVal : '';
          const noteVal = noteInp.value.trim();
          expandedWalkDates.add(savedDate);
          close();
          Store.upsertActivity({
            id: existing ? existing.id : null,
            date: savedDate,
            type: mType,
            durationMin: cleanMin,
            distance: cleanDist,
            note: noteVal
          });
          const detailBits = [];
          if (cleanMin) detailBits.push(`${cleanMin} min`);
          if (cleanDist) detailBits.push(`${U.round1(cleanDist)} ${dUnit}`);
          if (!detailBits.length && noteVal) detailBits.push(noteVal);
          UI.toast(existing
            ? `Updated ${mType}`
            : `Logged ${mType}${detailBits.length ? ` (${detailBits.join(' · ')})` : ''}`);
        });
      }
    });
  }

  /* ---- Tab: Daily Walks & Runs (Lightweight, Grouped by Day) ---- */
  function renderWalksTab(mount, state, app) {
    const unit = state.settings.unit;
    const dUnit = U.distUnit(unit);
    const today = U.todayKey();
    const weekDates = new Set(U.getWeekDates(today));
    const allActivities = state.activities || [];

    const todaySum = U.summarizeActivities(allActivities.filter(a => a.date === today));
    const weekSum = U.summarizeActivities(allActivities.filter(a => weekDates.has(a.date)));
    const filtered = allActivities.filter(a => walksFilter === 'all' || a.type === walksFilter);
    const dayGroups = U.groupActivitiesByDate(filtered);
    const presets = [10, 15, 20, 30, 45, 60];

    const walkCountTotal = allActivities.filter(a => a.type !== 'run').length;
    const runCountTotal = allActivities.filter(a => a.type === 'run').length;

    const container = mount.querySelector('#workouts-tab-body') || mount;
    container.innerHTML = `
      <div class="stack-md">
        <!-- Calm Summary Row -->
        <section class="grid-3" aria-label="Walks and runs summary">
          <div class="stat-card">
            <div class="stat-label">Today</div>
            <div class="stat-value tabular">
              ${todaySum.totalMin > 0
                ? `${todaySum.totalMin}<span class="unit">min</span>`
                : (todaySum.totalDist > 0
                    ? `${todaySum.totalDist}<span class="unit">${U.escapeHtml(dUnit)}</span>`
                    : (todaySum.count > 0 ? `${todaySum.count}<span class="unit">${todaySum.count === 1 ? 'log' : 'logs'}</span>` : `0<span class="unit">min</span>`))}
            </div>
            <div class="stat-meta tabular">
              ${todaySum.count > 0
                ? `${U.escapeHtml(U.formatActivityCounts(todaySum.walks, todaySum.runs))}${todaySum.totalMin > 0 && todaySum.totalDist > 0 ? ` · ${todaySum.totalDist} ${U.escapeHtml(dUnit)}` : ''}`
                : 'None logged yet today'}
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-label">This week</div>
            <div class="stat-value tabular">
              ${weekSum.totalMin > 0
                ? `${weekSum.totalMin}<span class="unit">min</span>`
                : (weekSum.totalDist > 0
                    ? `${weekSum.totalDist}<span class="unit">${U.escapeHtml(dUnit)}</span>`
                    : (weekSum.count > 0 ? `${weekSum.count}<span class="unit">${weekSum.count === 1 ? 'log' : 'logs'}</span>` : `0<span class="unit">min</span>`))}
            </div>
            <div class="stat-meta tabular">
              ${weekSum.count > 0
                ? `${U.escapeHtml(U.formatActivityCounts(weekSum.walks, weekSum.runs))}${weekSum.totalMin > 0 && weekSum.totalDist > 0 ? ` · ${weekSum.totalDist} ${U.escapeHtml(dUnit)}` : ''}`
                : 'Mon–Sun total'}
            </div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Active days this week</div>
            <div class="stat-value tabular">${weekSum.activeDays}<span class="unit">/ 7</span></div>
            <div class="stat-meta">Separate from your 4-day split</div>
          </div>
        </section>

        <!-- Fast Inline Quick-Log Card -->
        <section class="card card-compact" aria-label="Quick log walk or run">
          <form id="inline-walk-form" class="stack-sm">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span class="card-kicker">Quick log</span>
                <div class="segmented" role="radiogroup" aria-label="Walk or run">
                  <button type="button" class="${quickActType === 'walk' ? 'is-active' : ''}" data-qact-type="walk">Walk</button>
                  <button type="button" class="${quickActType === 'run' ? 'is-active' : ''}" data-qact-type="run">Run</button>
                </div>
              </div>
              <label style="display:inline-flex;align-items:center;gap:7px;font-size:var(--text-xs);font-weight:600;color:var(--ink-secondary);">
                Date
                <input type="date" id="qa-date" class="input" style="width:auto;padding:6px 10px;font-size:var(--text-xs);" value="${U.escapeHtml(today)}" required />
              </label>
            </div>

            <div class="preset-chips" role="group" aria-label="Quick duration presets">
              ${presets.map(m => `
                <button type="button" class="preset-chip tabular ${quickActMin !== '' && Number(quickActMin) === m ? 'is-active' : ''}" data-qact-preset="${m}">${m}m</button>
              `).join('')}
            </div>

            <div class="activity-inline-grid">
              <div class="field">
                <label class="field-label" for="qa-min">Min (opt.)</label>
                <div class="input-with-unit">
                  <input type="number" id="qa-min" min="0" max="600" step="1" class="input tabular" value="${quickActMin}" placeholder="—" />
                  <span class="input-unit-tag">min</span>
                </div>
              </div>
              <div class="field">
                <label class="field-label" for="qa-dist">Dist (opt.)</label>
                <div class="input-with-unit">
                  <input type="number" id="qa-dist" min="0" max="200" step="0.1" class="input tabular" placeholder="—" />
                  <span class="input-unit-tag">${U.escapeHtml(dUnit)}</span>
                </div>
              </div>
              <div class="field act-note-field">
                <label class="field-label" for="qa-note">Pace / note (optional)</label>
                <input type="text" id="qa-note" maxlength="80" class="input" placeholder="e.g. 2.8 mph, pre-workout, post-workout..." />
              </div>
              <div class="act-submit-wrap">
                <button type="submit" class="btn btn-primary" id="qa-submit-btn" style="width:100%;">
                  ${Icons.plus} Log ${quickActType === 'run' ? 'run' : 'walk'}
                </button>
              </div>
            </div>
          </form>
        </section>

        <!-- Daily-Grouped Collapsible Log -->
        <div class="stack-sm">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <div>
              <span class="card-kicker">Grouped by day</span>
              <span style="font-size:var(--text-xs);color:var(--ink-muted);margin-left:8px;">Multiple walks on one day roll up automatically — click any day to expand.</span>
            </div>
            <div class="segmented" role="group" aria-label="Filter walks or runs">
              <button type="button" class="${walksFilter === 'all' ? 'is-active' : ''}" data-wfilter="all">All (${allActivities.length})</button>
              <button type="button" class="${walksFilter === 'walk' ? 'is-active' : ''}" data-wfilter="walk">Walks (${walkCountTotal})</button>
              <button type="button" class="${walksFilter === 'run' ? 'is-active' : ''}" data-wfilter="run">Runs (${runCountTotal})</button>
            </div>
          </div>

          ${dayGroups.length === 0 ? `
            <div class="card empty-state">
              <div class="empty-state-icon">${Icons.walk}</div>
              <div style="font-weight:600;color:var(--ink-primary);">${allActivities.length ? 'No matching entries' : 'No walks or runs logged yet'}</div>
              <div style="font-size:var(--text-sm);max-width:360px;">Tap a duration above to log a walk or run in seconds — they stay neatly rolled up by day and won't clutter your lifting history.</div>
            </div>
          ` : dayGroups.map(grp => {
            const open = expandedWalkDates.has(grp.date);
            const rel = U.formatRelativeDay(grp.date);
            const med = U.formatDateMedium(grp.date);
            const titleText = (rel === 'Today' || rel === 'Yesterday') ? `${rel} · ${med}` : med;
            const totalsBits = [];
            if (grp.summary.totalMin > 0) totalsBits.push(`${grp.summary.totalMin} min`);
            if (grp.summary.totalDist > 0) totalsBits.push(`${grp.summary.totalDist} ${dUnit}`);
            const totalsText = totalsBits.length ? totalsBits.join(' · ') : 'Logged';
            return `
              <article class="history-card" data-act-day="${grp.date}">
                <button type="button" class="history-head" data-toggle-wday="${grp.date}" aria-expanded="${open}">
                  <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                    <div style="font-weight:650;font-size:var(--text-sm);color:var(--ink-primary);min-width:142px;">
                      ${U.escapeHtml(titleText)}
                    </div>
                    <div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      ${grp.summary.walks > 0 ? `<span class="badge badge-walk tabular">${grp.summary.walks} ${grp.summary.walks === 1 ? 'walk' : 'walks'}</span>` : ''}
                      ${grp.summary.runs > 0 ? `<span class="badge badge-run tabular">${grp.summary.runs} ${grp.summary.runs === 1 ? 'run' : 'runs'}</span>` : ''}
                    </div>
                  </div>
                  <div style="display:inline-flex;align-items:center;gap:14px;flex-shrink:0;">
                    <span class="tabular" style="font-size:var(--text-sm);font-weight:600;color:var(--ink-primary);">
                      ${U.escapeHtml(totalsText)}
                    </span>
                    <span style="width:16px;height:16px;color:var(--ink-muted);transition:transform 180ms;transform:rotate(${open ? 180 : 0}deg);">${Icons.chevronDown}</span>
                  </div>
                </button>

                ${open ? `
                  <div class="history-body">
                    <div>
                      ${grp.items.map(item => {
                        const rowBits = [];
                        if (Number(item.durationMin) > 0) rowBits.push(`${item.durationMin} min`);
                        if (Number(item.distance) > 0) rowBits.push(`${U.round1(Number(item.distance))} ${dUnit}`);
                        return `
                        <div class="activity-sub-row">
                          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-width:0;flex:1;">
                            <span class="badge ${item.type === 'run' ? 'badge-run' : 'badge-walk'}" style="font-size:0.68rem;">
                              ${item.type === 'run' ? 'Run' : 'Walk'}
                            </span>
                            ${rowBits.length ? `<span class="tabular" style="font-weight:600;font-size:var(--text-sm);color:var(--ink-primary);">${U.escapeHtml(rowBits.join(' · '))}</span>` : ''}
                            ${item.note ? `<span style="font-size:var(--text-xs);color:var(--ink-secondary);">${U.escapeHtml(item.note)}</span>` : (!rowBits.length ? `<span style="font-size:var(--text-xs);color:var(--ink-muted);">Logged</span>` : '')}
                          </div>
                          <div style="display:inline-flex;align-items:center;gap:2px;flex-shrink:0;">
                            <button type="button" class="btn-icon" style="width:30px;height:30px;" data-edit-act="${item.id}" aria-label="Edit entry">${Icons.edit}</button>
                            <button type="button" class="btn-icon is-danger" style="width:30px;height:30px;" data-del-act="${item.id}" aria-label="Delete entry">${Icons.trash}</button>
                          </div>
                        </div>
                      `;
                      }).join('')}
                    </div>
                    <div style="display:flex;justify-content:flex-end;margin-top:8px;">
                      <button type="button" class="btn btn-ghost btn-sm" data-add-for-day="${grp.date}">${Icons.plus} Add another for ${U.escapeHtml(rel === 'Today' || rel === 'Yesterday' ? rel.toLowerCase() : U.formatDateShort(grp.date))}</button>
                    </div>
                  </div>
                ` : ''}
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    const minInp = container.querySelector('#qa-min');
    const distInp = container.querySelector('#qa-dist');
    const noteInp = container.querySelector('#qa-note');
    const dateInp = container.querySelector('#qa-date');
    const submitBtn = container.querySelector('#qa-submit-btn');

    container.querySelectorAll('[data-qact-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        quickActType = btn.getAttribute('data-qact-type');
        container.querySelectorAll('[data-qact-type]').forEach(b => b.classList.toggle('is-active', b === btn));
        submitBtn.innerHTML = `${Icons.plus} Log ${quickActType === 'run' ? 'run' : 'walk'}`;
      });
    });

    const syncPresetChips = () => {
      const cur = Number(minInp.value);
      container.querySelectorAll('[data-qact-preset]').forEach(b => {
        b.classList.toggle('is-active', Number(b.getAttribute('data-qact-preset')) === cur);
      });
    };

    container.querySelectorAll('[data-qact-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = Number(btn.getAttribute('data-qact-preset'));
        quickActMin = quickActMin === val ? '' : val;
        minInp.value = quickActMin;
        syncPresetChips();
      });
    });

    minInp.addEventListener('input', () => {
      const raw = minInp.value.trim();
      const v = Number(raw);
      quickActMin = raw === '' || !Number.isFinite(v) || v <= 0 ? '' : v;
      syncPresetChips();
    });

    container.querySelector('#inline-walk-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const rawMin = minInp.value.trim();
      const parsedMin = rawMin === '' ? '' : Math.max(0, Math.round(Number(rawMin) || 0));
      const cleanMin = parsedMin !== '' && parsedMin > 0 ? parsedMin : '';
      const d = dateInp.value || today;
      const rawDist = distInp.value.trim();
      const parsedDist = rawDist === '' ? '' : Math.max(0, Number(rawDist) || 0);
      const cleanDist = parsedDist !== '' && parsedDist > 0 ? parsedDist : '';
      const noteVal = noteInp.value.trim();
      expandedWalkDates.add(d);
      Store.upsertActivity({
        date: d,
        type: quickActType,
        durationMin: cleanMin,
        distance: cleanDist,
        note: noteVal
      });
      const detailBits = [];
      if (cleanMin) detailBits.push(`${cleanMin} min`);
      if (cleanDist) detailBits.push(`${U.round1(cleanDist)} ${dUnit}`);
      if (!detailBits.length && noteVal) detailBits.push(noteVal);
      UI.toast(`Logged ${quickActType}${detailBits.length ? ` (${detailBits.join(' · ')})` : ''}`);
    });

    container.querySelectorAll('[data-wfilter]').forEach(btn => {
      btn.addEventListener('click', () => {
        walksFilter = btn.getAttribute('data-wfilter');
        renderWalksTab(mount, Store.getState(), app);
      });
    });

    container.querySelectorAll('[data-toggle-wday]').forEach(btn => {
      btn.addEventListener('click', () => {
        const dk = btn.getAttribute('data-toggle-wday');
        if (expandedWalkDates.has(dk)) expandedWalkDates.delete(dk);
        else expandedWalkDates.add(dk);
        renderWalksTab(mount, Store.getState(), app);
      });
    });

    container.querySelectorAll('[data-add-for-day]').forEach(btn => {
      btn.addEventListener('click', () => {
        openQuickActivityModal(null, btn.getAttribute('data-add-for-day'));
      });
    });

    container.querySelectorAll('[data-edit-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-edit-act');
        const found = (Store.getState().activities || []).find(a => a.id === id);
        if (found) openQuickActivityModal(found);
      });
    });

    container.querySelectorAll('[data-del-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-del-act');
        const found = (Store.getState().activities || []).find(a => a.id === id);
        if (!found) return;
        Store.deleteActivity(id);
        const delBits = [];
        if (Number(found.durationMin) > 0) delBits.push(`${found.durationMin} min`);
        else if (Number(found.distance) > 0) delBits.push(`${U.round1(Number(found.distance))} ${dUnit}`);
        UI.toast(`Removed ${delBits.length ? `${delBits.join(' ')} ` : ''}${found.type}`, 'trash');
      });
    });
  }

  /* ---- Daily Total Steps Card & Past Steps Modal (Workouts page) ---- */
  function openPastStepsModal() {
    const renderList = (card) => {
      const entries = [...(Store.getState().steps || [])].sort((a, b) => b.date.localeCompare(a.date));
      const body = card.querySelector('#past-steps-list');
      if (!body) return;
      if (!entries.length) {
        body.innerHTML = `<div style="font-size:var(--text-sm);color:var(--ink-muted);padding:16px 0;text-align:center;">No daily step entries logged yet.</div>`;
        return;
      }
      body.innerHTML = `
        <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th class="th-right">Steps</th>
                <th>Note</th>
                <th class="th-right"></th>
              </tr>
            </thead>
            <tbody>
              ${entries.map(e => `
                <tr>
                  <td style="white-space:nowrap;font-weight:600;">${U.escapeHtml(U.formatDateMedium(e.date))}</td>
                  <td class="td-right tabular" style="font-weight:650;">${U.fmtNumber(e.steps)}</td>
                  <td style="font-size:var(--text-xs);color:var(--ink-secondary);max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${U.escapeHtml(e.note || '—')}</td>
                  <td class="td-right" style="white-space:nowrap;">
                    <button type="button" class="btn-icon" data-del-step="${e.id}" aria-label="Delete step entry" title="Delete">${Icons.trash}</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
      body.querySelectorAll('[data-del-step]').forEach(btn => {
        btn.addEventListener('click', () => {
          Store.deleteSteps(btn.getAttribute('data-del-step'));
          UI.toast('Step entry removed', 'trash');
          renderList(card);
        });
      });
    };

    UI.openModal({
      title: 'Past daily steps',
      maxWidth: 520,
      bodyHtml: `<div id="past-steps-list"></div>`,
      footerHtml: `<button type="button" class="btn btn-secondary" data-modal-close>Done</button>`,
      onMount(card) {
        renderList(card);
      }
    });
  }

  function renderDailyStepsCard(mount, state) {
    const slot = mount.querySelector('#workouts-steps-slot');
    if (!slot) return;

    const today = U.todayKey();
    const stepsList = state.steps || [];
    const series = U.computeStepsTrendSeries(stepsList);
    const todayEntry = stepsList.find(s => s.date === today) || null;
    const latestEntry = series.length ? series[series.length - 1] : null;
    const last7Cutoff = U.addDays(today, -6);
    const last7 = series.filter(e => e.date >= last7Cutoff);
    const avg7 = last7.length ? Math.round(last7.reduce((s, e) => s + e.steps, 0) / last7.length) : null;
    const bestEntry = series.length ? series.reduce((a, b) => (b.steps > a.steps ? b : a)) : null;

    const badgeHtml = todayEntry
      ? `<span class="badge badge-olive tabular">${Icons.check} ${U.fmtNumber(todayEntry.steps)} steps today</span>`
      : (latestEntry
          ? `<span class="badge badge-neutral tabular">Last: ${U.escapeHtml(U.formatRelativeDay(latestEntry.date))} · ${U.fmtNumber(latestEntry.steps)}</span>`
          : `<span class="badge badge-neutral">Not logged today</span>`);

    slot.innerHTML = `
      <section class="card card-compact" id="workouts-steps-section" aria-label="Log daily total steps">
        <div class="card-header" style="margin-bottom:14px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <h2 class="card-title" style="font-size:1.15rem;">Daily steps</h2>
              ${badgeHtml}
            </div>
            <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">
              Log your total step count for the day — updates your trend chart on Exercises automatically.
            </div>
          </div>
          <div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${stepsList.length ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-past-steps">Past entries (${stepsList.length})</button>` : ''}
            <a href="#/exercises?section=steps" class="card-link" style="font-size:var(--text-xs);">Steps chart ${Icons.arrowRight}</a>
          </div>
        </div>

        <form id="wk-steps-form" class="steps-inline-form">
          <div class="field">
            <label class="field-label" for="wk-steps-val">Total steps</label>
            <div class="input-with-unit">
              <input
                type="number"
                id="wk-steps-val"
                class="input tabular"
                min="0"
                max="200000"
                step="1"
                placeholder="e.g. 8500"
                value="${todayEntry ? todayEntry.steps : ''}"
                required
              />
              <span class="input-unit-tag">steps</span>
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="wk-steps-date">Date</label>
            <input type="date" id="wk-steps-date" class="input" value="${today}" required />
          </div>
          <div class="field">
            <label class="field-label" for="wk-steps-note">Note (optional)</label>
            <input
              type="text"
              id="wk-steps-note"
              class="input"
              maxlength="120"
              placeholder="e.g. 2 mi walk + errands"
              value="${U.escapeHtml(todayEntry ? todayEntry.note : '')}"
            />
          </div>
          <div class="steps-inline-submit">
            <button type="submit" class="btn btn-primary" id="wk-steps-submit">
              ${Icons.check} ${todayEntry ? 'Update steps' : 'Save steps'}
            </button>
          </div>
        </form>

        ${series.length ? `
          <div class="steps-meta-strip tabular">
            ${avg7 !== null ? `<span>7-day avg: <strong>${U.fmtNumber(avg7)}</strong> steps/day</span>` : ''}
            ${bestEntry ? `<span>Best day: <strong>${U.fmtNumber(bestEntry.steps)}</strong> (${U.escapeHtml(U.formatDateShort(bestEntry.date))})</span>` : ''}
            <span>Total days logged: <strong>${series.length}</strong></span>
          </div>
        ` : ''}
      </section>
    `;

    const valInp = slot.querySelector('#wk-steps-val');
    const dateInp = slot.querySelector('#wk-steps-date');
    const noteInp = slot.querySelector('#wk-steps-note');
    const submitBtn = slot.querySelector('#wk-steps-submit');

    dateInp.addEventListener('change', () => {
      const picked = dateInp.value || today;
      const existing = (Store.getState().steps || []).find(s => s.date === picked);
      valInp.value = existing ? existing.steps : '';
      noteInp.value = existing ? (existing.note || '') : '';
      submitBtn.innerHTML = `${Icons.check} ${existing ? 'Update steps' : 'Save steps'}`;
    });

    slot.querySelector('#wk-steps-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = valInp.value.trim();
      const num = Math.round(Number(raw));
      if (raw === '' || !Number.isFinite(num) || num < 0) {
        UI.toast('Enter a valid step count', 'x');
        return;
      }
      const dateVal = dateInp.value || today;
      const noteVal = noteInp.value.trim();
      const rec = Store.upsertSteps({ date: dateVal, steps: num, note: noteVal });
      if (rec) {
        UI.toast(`Saved ${U.fmtNumber(rec.steps)} steps for ${U.formatRelativeDay(rec.date)}`);
      }
    });

    const pastBtn = slot.querySelector('#btn-past-steps');
    if (pastBtn) {
      pastBtn.addEventListener('click', openPastStepsModal);
    }
  }

  /* ---- Workouts Page (#/workouts) — Pure Weekly Schedule & Routine Setup ---- */
  function render(mount, app, params = {}) {
    if (params.split && U.SPLIT_ORDER.includes(params.split)) {
      templateSplit = params.split;
      history.replaceState(null, '', '#/workouts');
    }

    const state = Store.getState();

    mount.innerHTML = `
      <div class="page-view stack-md">
        <header class="page-header">
          <div>
            <div class="page-eyebrow">Routine setup · Push → Pull → Legs → Core / Cardio</div>
            <h1 class="page-title">Workouts</h1>
            <p class="page-subtitle">Set your weekly schedule and customize the exercises in each routine. Start and track workouts on <a href="#/today?workout=1" style="color:var(--accent);font-weight:600;text-decoration:underline;text-underline-offset:3px;">Today</a>.</p>
          </div>
        </header>

        <div class="stack-md" id="workouts-widgets-stack">
          <div data-widget-id="steps" id="workouts-steps-slot"></div>
          <div data-widget-id="schedule" id="workouts-schedule-slot"></div>
          <div data-widget-id="routines" id="workouts-routines-slot"></div>
        </div>
      </div>
    `;

    const widgetsStack = mount.querySelector('#workouts-widgets-stack');
    UI.applyWidgetOrder(widgetsStack, 'workouts', ['steps', 'schedule', 'routines']);

    renderDailyStepsCard(mount, state);
    renderRoutinesTab(mount, state, app);

    if (cleanWorkoutsWidgetsDrag) { cleanWorkoutsWidgetsDrag(); cleanWorkoutsWidgetsDrag = null; }
    cleanWorkoutsWidgetsDrag = UI.enableHoldReorder(widgetsStack, {
      itemSelector: '[data-widget-id]',
      onReorder(_from, _to, orderedIds) {
        UI.saveWidgetOrder('workouts', orderedIds);
        UI.toast('Saved widget layout');
      }
    });

    if (params && params.section === 'steps') {
      history.replaceState(null, '', '#/workouts');
      const sec = mount.querySelector('#workouts-steps-section');
      if (sec) {
        requestAnimationFrame(() => {
          sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const inp = sec.querySelector('#wk-steps-val');
          if (inp) inp.focus();
        });
      }
    }
  }

  /* ---- Inline Active Workout Session Helpers (embedded in Today's card) ---- */
  function prepareSession(split, { startTimer = false, fresh = false } = {}) {
    const state = Store.getState();
    const target = split && U.SPLIT_ORDER.includes(split) ? split : U.getNextSplit(state.workouts);
    if (!draft) {
      const saved = Store.getDraft();
      if (saved && saved.split && Array.isArray(saved.exercises)) draft = saved;
    }
    if (fresh || !draft || draft.editingId || (draft.split !== target && !hasDraftWork(draft))) {
      draft = buildDraftFromSplit(target);
    }
    if (startTimer && !draft.timerStartedAt) {
      draft.timerStartedAt = Date.now();
    }
    Store.saveDraft(draft);
    return draft;
  }

  function switchInlineSplit(targetSplit, app, onSwitched) {
    if (!U.SPLIT_ORDER.includes(targetSplit)) return;
    if (!draft) {
      const saved = Store.getDraft();
      if (saved && saved.split && Array.isArray(saved.exercises)) draft = saved;
    }
    if (!draft) {
      draft = buildDraftFromSplit(targetSplit);
      Store.saveDraft(draft);
      if (onSwitched) onSwitched(draft);
      return;
    }
    if (draft.split === targetSplit) return;
    if (draft.editingId) {
      draft.split = targetSplit;
      Store.saveDraft(draft);
      if (onSwitched) onSwitched(draft);
      return;
    }
    const hasLogged = hasCheckedOrTimedSets(draft);
    const apply = () => {
      const carryElapsed = hasLogged ? 0 : (draft.timerElapsedSec || 0);
      const carryStarted = hasLogged ? null : (draft.timerStartedAt || null);
      if (hasLogged) app.stopTimer();
      draft = buildDraftFromSplit(targetSplit);
      draft.timerElapsedSec = carryElapsed;
      draft.timerStartedAt = carryStarted;
      Store.saveDraft(draft);
      app.syncSessionTimerUI();
      if (onSwitched) onSwitched(draft);
    };
    if (hasLogged) {
      const curName = U.SPLIT_META[draft.split] ? U.SPLIT_META[draft.split].name : 'current';
      UI.confirmDialog({
        title: `Switch to ${U.SPLIT_META[targetSplit].name}?`,
        message: `You have checked or timed sets in your ${curName} workout. Switching will load a fresh ${U.SPLIT_META[targetSplit].name} workout instead.`,
        confirmLabel: `Switch to ${U.SPLIT_META[targetSplit].name}`,
        danger: true,
        onConfirm: apply
      });
    } else {
      apply();
    }
  }

  function discardDraft(app) {
    app.stopTimer();
    draft = null;
    Store.saveDraft(null);
    app.syncSessionTimerUI();
  }

  function renderInlineLogger(container, app, opts = {}) {
    const state = Store.getState();
    const sched = U.getScheduledSplitForDate(state.schedule, state.workouts, U.todayKey());
    const fallbackSplit = sched.isRest ? U.getNextSplit(state.workouts) : sched.split;
    logOpts = {
      inline: true,
      onDraftChange: opts.onDraftChange || null,
      onSaved: opts.onSaved || null,
      onDiscarded: opts.onDiscarded || null
    };
    ensureDraft(opts.split || fallbackSplit);
    renderLogTab(container, state, app);
  }

  function renderHistoryInto(container, state, app) {
    renderHistoryTab(container, state, app);
  }

  function renderWalksInto(container, state, app) {
    renderWalksTab(container, state, app);
  }

  function syncDraftAfterUnitChange() {
    draft = Store.getDraft();
  }

  function updateTimerDisplay(remainingSec, running) {
    const el = document.getElementById('wk-timer-display');
    if (el) {
      el.textContent = U.formatDuration(remainingSec);
      el.classList.toggle('is-running', running);
    }
  }

  function updateSessionTimerDisplay(elapsedSec, running) {
    const el = document.getElementById('wk-session-timer-display');
    if (el) {
      el.textContent = U.formatElapsed(elapsedSec);
      el.classList.toggle('is-session-running', running);
    }
    const collapsedEl = document.getElementById('today-collapsed-elapsed');
    if (collapsedEl) {
      collapsedEl.textContent = elapsedSec > 0 || running ? ` · ${U.formatElapsed(elapsedSec)}` : '';
    }
    const sumDur = document.getElementById('wk-summary-dur');
    if (sumDur) {
      const m = elapsedSec > 0 ? Math.max(1, Math.round(elapsedSec / 60)) : 0;
      sumDur.innerHTML = m > 0 ? ` · <strong>${m}m</strong>` : '';
    }
  }

  function updateActiveSetTimerDisplay(activeSet) {
    if (!activeSet || !activeSet.startedAt) return;
    const btn = document.querySelector(`[data-set-timer="${activeSet.exIdx}:${activeSet.sIdx}"]`);
    if (!btn) return;
    const valEl = btn.querySelector('[data-st-val]');
    if (valEl) {
      const sec = Math.max(0, Math.floor((Date.now() - Number(activeSet.startedAt)) / 1000));
      valEl.textContent = U.formatDuration(sec);
    }
  }

  return {
    render,
    renderInlineLogger,
    renderHistoryInto,
    renderWalksInto,
    prepareSession,
    switchInlineSplit,
    discardDraft,
    hasDraftWork,
    syncDraftAfterUnitChange,
    updateTimerDisplay,
    updateSessionTimerDisplay,
    updateActiveSetTimerDisplay,
    openQuickActivityModal
  };
})();
