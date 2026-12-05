/* ==========================================================================
   Cadence — App Router, Shell Navigation & Global Rest Timer
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.App = (function () {
  const U = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;
  const Store = window.Cadence.Store;
  const Cloud = window.Cadence.Cloud;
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

  const THEME_KEY = 'cadence_theme_v1';

  function getTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(nextTheme, persist = true) {
    const isDark = nextTheme === 'dark';
    if (isDark) {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#181310' : '#fbf8f3');
    if (persist) {
      try { window.localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light'); } catch (_) {}
    }
    const btn = document.getElementById('topbar-theme-btn');
    if (btn) {
      const iconEl = btn.querySelector('[data-theme-icon]');
      if (iconEl) iconEl.innerHTML = isDark ? Icons.sun : Icons.moon;
      const lbl = isDark ? 'Switch to light mode' : 'Switch to dark mode';
      btn.setAttribute('aria-label', lbl);
      btn.setAttribute('title', lbl);
      btn.setAttribute('aria-pressed', String(isDark));
    }
  }

  function formatSyncClock(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    const diffSec = Math.floor((Date.now() - ms) / 1000);
    if (diffSec < 45) return 'Just now';
    const sameDay = U.toDateKey(d) === U.todayKey();
    const timeStr = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return sameDay ? `Today, ${timeStr}` : `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${timeStr}`;
  }

  function renderAvatarHtml(user, size = 20) {
    if (!user) return Icons.cloud;
    const initial = U.escapeHtml(((user.displayName || user.email || 'C').trim()[0] || 'C').toUpperCase());
    if (user.photoURL) {
      return `<img src="${U.escapeHtml(user.photoURL)}" alt="" referrerpolicy="no-referrer" width="${size}" height="${size}" class="cloud-avatar-img" onerror="this.remove()" /><span class="cloud-avatar-fallback">${initial}</span>`;
    }
    return `<span class="cloud-avatar-fallback">${initial}</span>`;
  }

  function renderCloudShell(cloudState) {
    const cs = cloudState || (Cloud ? Cloud.getStatus() : null);
    if (!cs) return;

    const btn = document.getElementById('topbar-account-btn');
    const footerEl = document.getElementById('footer-sync-status');

    if (btn) {
      const avatarEl = btn.querySelector('[data-account-avatar]');
      const labelEl = btn.querySelector('[data-account-label]');
      const dotEl = btn.querySelector('[data-sync-dot]');

      btn.classList.toggle('is-signed-in', Boolean(cs.user));

      if (cs.user) {
        const firstName = (cs.user.displayName || cs.user.email || 'Account').split(/[\s@]/)[0];
        if (avatarEl) avatarEl.innerHTML = renderAvatarHtml(cs.user, 22);
        if (labelEl) labelEl.textContent = firstName;
        if (dotEl) {
          dotEl.hidden = false;
          dotEl.className = 'topbar-sync-dot';
          if (cs.syncState === 'synced') dotEl.classList.add('is-synced');
          else if (cs.syncState === 'syncing') dotEl.classList.add('is-syncing');
          else if (cs.syncState === 'offline') dotEl.classList.add('is-offline');
          else if (cs.syncState === 'error') dotEl.classList.add('is-error');
        }
        const statusWord = cs.syncState === 'syncing'
          ? 'Syncing…'
          : cs.syncState === 'offline'
            ? 'Offline (saved locally)'
            : cs.syncState === 'error'
              ? 'Sync issue'
              : 'Synced to cloud';
        btn.title = `${cs.user.email || firstName} · ${statusWord}`;
      } else {
        if (avatarEl) avatarEl.innerHTML = cs.syncState === 'offline' ? Icons.cloudOff : Icons.cloud;
        if (labelEl) labelEl.textContent = cs.syncState === 'initializing' ? 'Cloud…' : 'Sign in';
        if (dotEl) dotEl.hidden = true;
        btn.title = cs.supported
          ? 'Sign in with Google to sync across devices'
          : 'Stored locally in this browser';
      }
    }

    if (footerEl) {
      if (cs.user) {
        const who = cs.user.email || cs.user.displayName || 'Google';
        if (cs.syncState === 'offline') {
          footerEl.textContent = `Offline · Saved locally (${who})`;
        } else if (cs.syncState === 'syncing') {
          footerEl.textContent = `Syncing to cloud · ${who}`;
        } else if (cs.syncState === 'error') {
          footerEl.textContent = `Cloud sync paused · Saved locally`;
        } else {
          footerEl.textContent = `Synced to cloud · ${who}`;
        }
      } else {
        footerEl.textContent = 'Stored locally';
      }
    }
  }

  function openAccountModal() {
    if (!Cloud) return;
    let modalUnsub = null;

    const buildBody = (cs) => {
      if (!cs.supported) {
        return `
          <div class="stack-sm">
            <p style="font-size:var(--text-sm);color:var(--ink-secondary);line-height:1.6;">
              You opened Cadence directly from a local file (<code>file://</code>). Google Sign-In and cloud sync require running over <code>http://</code> or <code>https://</code>.
            </p>
            <div class="cloud-note-box">
              Open Cadence from your hosted Vercel URL or double-click <code>start-server.bat</code> to sign in with Google and sync across your phone and PC. Your data here stays safely stored in this browser.
            </div>
          </div>
        `;
      }

      if (!cs.user) {
        return `
          <div class="stack-md">
            <p style="font-size:var(--text-sm);color:var(--ink-secondary);line-height:1.6;">
              Sign in with Google to automatically sync your weigh-ins, workouts, custom routines, walks, and goal between your phone and computer.
            </p>
            <button type="button" class="btn-google" id="modal-google-signin" ${cs.syncState === 'initializing' ? 'disabled' : ''}>
              ${Icons.google}
              <span>${cs.syncState === 'initializing' ? 'Connecting to Firebase…' : 'Continue with Google'}</span>
            </button>
            ${cs.error ? `<div class="cloud-error-box">${U.escapeHtml(cs.error)}</div>` : ''}
            <div class="cloud-note-box">
              <strong>Already logged data in this browser?</strong> It will upload automatically to your account on your first sign-in, and your device keeps a local offline copy as fallback.
            </div>
          </div>
        `;
      }

      const statusBadge = cs.syncState === 'syncing'
        ? `<span class="badge badge-honey">Syncing…</span>`
        : cs.syncState === 'offline'
          ? `<span class="badge badge-neutral">Offline · Saved locally</span>`
          : cs.syncState === 'error'
            ? `<span class="badge badge-fig">Sync issue</span>`
            : `<span class="badge badge-olive">${Icons.check} Synced</span>`;

      const syncedTime = cs.lastSyncedAt ? `Last synced ${formatSyncClock(cs.lastSyncedAt)}` : 'Connected to Cloud Firestore';

      return `
        <div class="stack-md">
          <div class="cloud-account-row">
            <div class="cloud-account-avatar-lg">${renderAvatarHtml(cs.user, 42)}</div>
            <div style="min-width:0;flex:1;">
              <div style="font-weight:650;font-size:var(--text-sm);color:var(--ink-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${U.escapeHtml(cs.user.displayName || 'Google Account')}
              </div>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${U.escapeHtml(cs.user.email || '')}
              </div>
            </div>
            ${statusBadge}
          </div>

          <div class="cloud-note-box">
            <div style="font-weight:600;color:var(--ink-primary);margin-bottom:2px;">${U.escapeHtml(syncedTime)}</div>
            <div>Changes save locally first and sync automatically in the background across every device signed into this Google account.</div>
          </div>

          ${cs.error ? `<div class="cloud-error-box">${U.escapeHtml(cs.error)}</div>` : ''}

          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="modal-sync-now" ${cs.syncState === 'syncing' ? 'disabled' : ''}>
              ${Icons.refresh} Sync now
            </button>
            <button type="button" class="btn btn-ghost btn-sm" id="modal-sign-out">
              ${Icons.logout} Sign out
            </button>
          </div>
        </div>
      `;
    };

    const bindModalActions = (card, close) => {
      const signInBtn = card.querySelector('#modal-google-signin');
      if (signInBtn) {
        signInBtn.addEventListener('click', async () => {
          signInBtn.disabled = true;
          const ok = await Cloud.signInWithGoogle();
          if (ok) close();
          else if (card.isConnected) signInBtn.disabled = false;
        });
      }
      const syncBtn = card.querySelector('#modal-sync-now');
      if (syncBtn) {
        syncBtn.addEventListener('click', () => Cloud.syncNow());
      }
      const outBtn = card.querySelector('#modal-sign-out');
      if (outBtn) {
        outBtn.addEventListener('click', async () => {
          await Cloud.signOut();
          close();
        });
      }
    };

    const cs0 = Cloud.getStatus();
    UI.openModal({
      title: cs0.user ? 'Cloud sync & account' : 'Sync with Google',
      maxWidth: 430,
      bodyHtml: `<div id="cloud-modal-live">${buildBody(cs0)}</div>`,
      onMount(card, close) {
        bindModalActions(card, close);
        modalUnsub = Cloud.subscribe((nextCs) => {
          const live = card.querySelector('#cloud-modal-live');
          if (!live || !card.isConnected) {
            if (modalUnsub) { modalUnsub(); modalUnsub = null; }
            return;
          }
          const titleEl = card.querySelector('#modal-title-el');
          if (titleEl) titleEl.textContent = nextCs.user ? 'Cloud sync & account' : 'Sync with Google';
          live.innerHTML = buildBody(nextCs);
          bindModalActions(card, close);
        });
      }
    });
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

    const topAccountBtn = document.getElementById('topbar-account-btn');
    if (topAccountBtn) {
      topAccountBtn.addEventListener('click', openAccountModal);
    }

    const topThemeBtn = document.getElementById('topbar-theme-btn');
    applyTheme(getTheme(), false);
    if (topThemeBtn) {
      topThemeBtn.addEventListener('click', () => {
        const next = getTheme() === 'dark' ? 'light' : 'dark';
        applyTheme(next, true);
      });
    }

    if (Cloud) {
      Cloud.subscribe((cs) => {
        renderCloudShell(cs);
        if (currentRouteId === 'goals') {
          renderRoute(false);
        }
      });
      renderCloudShell(Cloud.getStatus());
      Cloud.init();
    }

    Store.subscribe((_state, meta) => {
      if (meta && meta.silent) return;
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
