/* ==========================================================================
   Cadence — App Router, Shell Navigation & Global Rest Timer
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.App = (function () {
  const U = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;
  const Store = window.Cadence.Store;
  const UI = window.Cadence.UI;
  const Views = window.Cadence.Views;

  const ROUTES = [
    { id: 'today', label: 'Today', icon: 'sun', narrow: true, title: 'Today — Cadence' },
    { id: 'exercises', label: 'Exercises', icon: 'barChart', narrow: false, title: 'Exercises — Cadence' },
    { id: 'workouts', label: 'Workouts', icon: 'dumbbell', narrow: false, title: 'Workouts — Cadence' },
    { id: 'progress', label: 'Progress', icon: 'trend', narrow: false, title: 'Progress — Cadence' },
    { id: 'goals', label: 'Goals', icon: 'target', narrow: true, title: 'Goals — Cadence' }
  ];

  let timerEndAt = 0;
  let timerInterval = null;
  let sessionTickInterval = null;
  let currentRouteId = '';

  function parseHash() {
    const raw = (window.location.hash || '#/today').replace(/^#\/?/, '');
    const [pathPart, queryPart] = raw.split('?');
    const params = {};
    if (queryPart) {
      const sp = new URLSearchParams(queryPart);
      for (const [k, v] of sp.entries()) params[k] = v;
    }
    // Redirect legacy routes cleanly so bookmarks never break
    if (pathPart === 'weight') {
      history.replaceState(null, '', '#/today');
      return { id: 'today', params: {} };
    }
    if (pathPart === 'session') {
      return { id: 'today', params: { ...params, workout: '1' } };
    }
    if (pathPart === 'workouts' && params.tab === 'log') {
      return { id: 'today', params: { ...params, workout: '1' } };
    }
    if (pathPart === 'workouts' && params.tab === 'history') {
      history.replaceState(null, '', '#/progress?tab=history');
      return { id: 'progress', params: { tab: 'history' } };
    }
    if (pathPart === 'workouts' && (params.tab === 'walks' || params.tab === 'movement')) {
      history.replaceState(null, '', '#/progress?tab=walks');
      return { id: 'progress', params: { tab: 'walks' } };
    }
    const id = ROUTES.some(r => r.id === pathPart) ? pathPart : 'today';
    return { id, params };
  }

  function getTimerState() {
    if (!timerEndAt) return { remainingSec: 0, running: false };
    const rem = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
    return { remainingSec: rem, running: rem > 0 };
  }

  function playGentleChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      [523.25, 659.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.14 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.38);
      });
    } catch (_) {}
  }

  function syncTimerUI() {
    const { remainingSec, running } = getTimerState();
    const topBtn = document.getElementById('topbar-timer-btn');
    if (topBtn) {
      if (running) {
        topBtn.hidden = false;
        topBtn.querySelector('[data-timer-text]').textContent = U.formatDuration(remainingSec);
      } else {
        topBtn.hidden = true;
        topBtn.querySelector('[data-timer-text]').textContent = '0:00';
      }
    }
    if (Views.Workouts && Views.Workouts.updateTimerDisplay) {
      Views.Workouts.updateTimerDisplay(remainingSec, running);
    }
  }

  function startTimer(seconds) {
    if (timerInterval) clearInterval(timerInterval);
    timerEndAt = Date.now() + seconds * 1000;
    syncTimerUI();
    timerInterval = setInterval(() => {
      const { remainingSec } = getTimerState();
      if (remainingSec <= 0) {
        stopTimer();
        playGentleChime();
        UI.toast('Rest complete — ready for your next set', 'clock');
      } else {
        syncTimerUI();
      }
    }, 300);
  }

  function getSessionTimerState() {
    const saved = Store.getDraft();
    if (!saved) return { elapsedSec: 0, running: false };
    const base = Math.max(0, Number(saved.timerElapsedSec) || 0);
    if (saved.timerStartedAt) {
      const extra = Math.max(0, Math.floor((Date.now() - Number(saved.timerStartedAt)) / 1000));
      return { elapsedSec: base + extra, running: true };
    }
    return { elapsedSec: base, running: false };
  }

  function syncSessionTimerUI() {
    const { elapsedSec, running } = getSessionTimerState();
    const saved = Store.getDraft();
    const activeSet = saved && saved.activeSetTimer && saved.activeSetTimer.startedAt
      ? saved.activeSetTimer
      : null;
    const setRunning = Boolean(activeSet);
    const topBtn = document.getElementById('topbar-session-btn');
    if (topBtn) {
      if (running) {
        topBtn.hidden = false;
        topBtn.querySelector('[data-session-text]').textContent = U.formatElapsed(elapsedSec);
      } else {
        topBtn.hidden = true;
        topBtn.querySelector('[data-session-text]').textContent = '0:00';
      }
    }
    if (Views.Workouts && Views.Workouts.updateSessionTimerDisplay) {
      Views.Workouts.updateSessionTimerDisplay(elapsedSec, running);
    }
    if (Views.Workouts && Views.Workouts.updateActiveSetTimerDisplay) {
      Views.Workouts.updateActiveSetTimerDisplay(activeSet);
    }
    if ((running || setRunning) && !sessionTickInterval) {
      sessionTickInterval = setInterval(syncSessionTimerUI, 300);
    } else if (!running && !setRunning && sessionTickInterval) {
      clearInterval(sessionTickInterval);
      sessionTickInterval = null;
    }
  }

  function stopTimer() {
    timerEndAt = 0;
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    syncTimerUI();
  }

  function renderNav() {
    const brandMark = document.getElementById('brand-mark');
    if (brandMark) brandMark.innerHTML = Icons.brand;

    const desktopNav = document.getElementById('nav-desktop');
    const mobileNav = document.getElementById('nav-mobile');

    const activeNavId = currentRouteId === 'session' ? 'today' : currentRouteId;

    desktopNav.innerHTML = ROUTES.map(r => `
      <a href="#/${r.id}" class="nav-link ${r.id === activeNavId ? 'is-active' : ''}" data-route="${r.id}">
        ${Icons[r.icon]}
        <span>${r.label}</span>
      </a>
    `).join('');

    mobileNav.innerHTML = ROUTES.map(r => `
      <a href="#/${r.id}" class="nav-mobile-link ${r.id === activeNavId ? 'is-active' : ''}" data-route="${r.id}">
        ${Icons[r.icon]}
        <span>${r.label}</span>
      </a>
    `).join('');

    const unit = Store.getState().settings.unit;
    document.querySelectorAll('[data-topbar-unit]').forEach(btn => {
      const isAct = btn.getAttribute('data-topbar-unit') === unit;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-pressed', String(isAct));
    });
  }

  function renderRoute(scrollTop = false) {
    const { id, params } = parseHash();
    const route = ROUTES.find(r => r.id === id) || ROUTES[0];
    const routeChanged = route.id !== currentRouteId;
    currentRouteId = route.id;
    document.title = route.title;

    renderNav();

    const main = document.getElementById('main-content');
    main.classList.toggle('is-narrow', Boolean(route.narrow));

    const api = { getTimerState, startTimer, stopTimer, syncSessionTimerUI };

    if (route.id === 'today') Views.Today.render(main, api, params);
    else if (route.id === 'exercises') Views.Exercises.render(main, api, params);
    else if (route.id === 'workouts') Views.Workouts.render(main, api, params);
    else if (route.id === 'progress') Views.Progress.render(main, api, params);
    else if (route.id === 'goals') Views.Goals.render(main, api, params);

    if (routeChanged) {
      const pv = main.querySelector('.page-view');
      if (pv) pv.classList.add('animate-in');
    }

    syncTimerUI();
    syncSessionTimerUI();
    if (scrollTop && !(route.id === 'today' && params && params.workout === '1')) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  function boot() {
    document.querySelectorAll('[data-topbar-unit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextUnit = btn.getAttribute('data-topbar-unit');
        if (nextUnit !== Store.getState().settings.unit) {
          Store.setUnit(nextUnit);
          UI.toast(`Switched to ${nextUnit}`);
        }
      });
    });

    const jumpToTodayWorkout = () => {
      if (currentRouteId === 'today' && Views.Today && Views.Today.expandAndScroll) {
        const main = document.getElementById('main-content');
        const api = { getTimerState, startTimer, stopTimer, syncSessionTimerUI };
        Views.Today.expandAndScroll(main, api);
      } else {
        window.location.hash = '#/today?workout=1';
      }
    };

    const topTimerBtn = document.getElementById('topbar-timer-btn');
    if (topTimerBtn) {
      topTimerBtn.addEventListener('click', jumpToTodayWorkout);
    }

    const topSessionBtn = document.getElementById('topbar-session-btn');
    if (topSessionBtn) {
      topSessionBtn.addEventListener('click', jumpToTodayWorkout);
    }

    Store.subscribe(() => {
      if (Views.Workouts && Views.Workouts.syncDraftAfterUnitChange) {
        Views.Workouts.syncDraftAfterUnitChange();
      }
      renderRoute(false);
    });

    window.addEventListener('hashchange', () => renderRoute(true));

    if (!window.location.hash) {
      history.replaceState(null, '', '#/today');
    }
    renderRoute(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  return { renderRoute, getTimerState, startTimer, stopTimer };
})();
