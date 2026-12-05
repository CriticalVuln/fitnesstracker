/* ==========================================================================
   Cadence — View: Goals & Settings
   ========================================================================== */

window.Cadence = window.Cadence || {};
window.Cadence.Views = window.Cadence.Views || {};

window.Cadence.Views.Goals = (function () {
  const U = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;
  const Store = window.Cadence.Store;
  const Cloud = window.Cadence.Cloud;
  const UI = window.Cadence.UI;

  function renderPacePreview(container, draft, unit) {
    const startW = Number(draft.startWeight);
    const targetW = Number(draft.targetWeight);
    const days = Math.max(1, U.diffDays(draft.startDate, draft.targetDate));
    const totalDiff = targetW - startW;
    const dailyRate = draft.mode === 'maintain' ? 0 : totalDiff / days;
    const weeklyRate = dailyRate * 7;
    const kcalPerUnit = unit === 'kg' ? 7700 : 3500;
    const dailyKcal = Math.round(dailyRate * kcalPerUnit);

    // Warn gently if direction conflicts with selected mode
    let mismatch = '';
    if (draft.mode === 'lose' && targetW >= startW) {
      mismatch = 'For weight loss, set a target weight lower than your start weight.';
    } else if (draft.mode === 'gain' && targetW <= startW) {
      mismatch = 'For weight gain, set a target weight higher than your start weight.';
    } else if (draft.mode !== 'maintain' && U.diffDays(draft.startDate, draft.targetDate) < 7) {
      mismatch = 'Give your goal at least 7 days for a meaningful daily pace.';
    }

    if (mismatch) {
      container.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;color:var(--fig);font-size:var(--text-sm);font-weight:500;">
          <span class="badge badge-fig">Check values</span>
          <span>${U.escapeHtml(mismatch)}</span>
        </div>
      `;
      return;
    }

    const band = U.evaluatePaceBand(draft.mode, weeklyRate, unit);
    const segColors = ['#8c9c6b', '#637348', '#c88a2e', '#8b4752'];

    container.innerHTML = `
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="card-kicker">Pace preview</span>
            <span class="badge badge-${band.tone}">${U.escapeHtml(band.label)}</span>
          </div>
          <div style="margin-top:6px;font-family:var(--font-display);font-size:1.5rem;color:var(--ink-primary);" class="tabular">
            ${draft.mode === 'maintain'
              ? `Hold ${U.fmtWeight(targetW)} ± ${unit === 'kg' ? '0.7' : '1.5'} ${U.escapeHtml(unit)}`
              : `${U.fmtSigned(weeklyRate, `${unit}/week`)} <span style="font-family:var(--font-sans);font-size:var(--text-xs);color:var(--ink-muted);font-weight:500;">(${U.fmtSigned(dailyRate, '', 2)} ${U.escapeHtml(unit)}/day over ${days} days)</span>`}
          </div>
        </div>
        ${draft.mode !== 'maintain' ? `
          <div style="text-align:right;" class="tabular">
            <div style="font-size:0.7rem;color:var(--ink-muted);">Est. daily energy delta</div>
            <div style="font-size:var(--text-sm);font-weight:650;color:var(--ink-primary);">
              ~${Math.abs(dailyKcal).toLocaleString()} kcal ${dailyKcal < 0 ? 'deficit' : 'surplus'}
            </div>
          </div>
        ` : ''}
      </div>

      ${draft.mode !== 'maintain' ? `
        <div class="pace-meter-bar" aria-hidden="true">
          ${segColors.map((c, i) => `
            <div class="pace-meter-seg ${i <= band.level ? 'is-lit' : ''}" style="background:${c};"></div>
          `).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;font-size:0.66rem;color:var(--ink-muted);margin-bottom:8px;">
          <span>Gentle</span>
          <span>Steady</span>
          <span>Ambitious</span>
          <span>Aggressive</span>
        </div>
      ` : ''}

      <p style="font-size:var(--text-xs);color:var(--ink-secondary);margin-top:6px;">
        ${U.escapeHtml(band.note)}
        ${draft.mode !== 'maintain' ? ' <span style="color:var(--ink-muted);">(Calorie figure is a rough guideline only.)</span>' : ''}
      </p>
    `;
  }

  function formatTimestamp(msOrIso) {
    if (!msOrIso) return '';
    const d = new Date(msOrIso);
    if (Number.isNaN(d.getTime())) return '';
    const sameDay = U.toDateKey(d) === U.todayKey();
    const timeStr = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    if (sameDay) return `Today, ${timeStr}`;
    const dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return `${dateStr}, ${timeStr}`;
  }

  function renderBackupStatusBadge(lastBackupAt) {
    if (!lastBackupAt) {
      return `<span class="badge badge-neutral">No file backup yet</span>`;
    }
    const d = new Date(lastBackupAt);
    if (Number.isNaN(d.getTime())) return '';
    const daysAgo = Math.floor((Date.now() - d.getTime()) / 86400000);
    const label = daysAgo === 0 ? 'Backed up today' : daysAgo === 1 ? 'Backed up yesterday' : `Backed up ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    return `<span class="badge ${daysAgo <= 14 ? 'badge-olive' : 'badge-honey'}">${Icons.check} ${U.escapeHtml(label)}</span>`;
  }

  function openStartFreshModal(unit, today) {
    UI.openModal({
      title: 'Start fresh with your goal',
      bodyHtml: `
        <p style="font-size:var(--text-sm);color:var(--ink-secondary);margin-bottom:14px;line-height:1.55;">
          Clears all sample weigh-ins, workout logs, and milestone checkmarks while keeping your customized 4-day workout routines intact.
        </p>
        <form id="fresh-form" class="stack-sm">
          <div class="field">
            <label class="field-label" for="fr-mode">Goal type</label>
            <select id="fr-mode" class="select">
              <option value="lose">Lose weight</option>
              <option value="gain">Gain weight</option>
              <option value="maintain">Maintain / recomp</option>
            </select>
          </div>
          <div class="grid-2">
            <div class="field">
              <label class="field-label" for="fr-start">Current weight (${U.escapeHtml(unit)})</label>
              <input type="number" step="0.1" min="20" max="999" id="fr-start" class="input tabular" value="${unit === 'kg' ? '80.0' : '180.0'}" required />
            </div>
            <div class="field">
              <label class="field-label" for="fr-target">Target weight (${U.escapeHtml(unit)})</label>
              <input type="number" step="0.1" min="20" max="999" id="fr-target" class="input tabular" value="${unit === 'kg' ? '74.0' : '170.0'}" required />
            </div>
          </div>
          <div class="field">
            <label class="field-label" for="fr-date">Target date</label>
            <input type="date" id="fr-date" class="input" value="${U.addDays(today, 70)}" required />
          </div>
          <label style="display:flex;align-items:center;gap:9px;margin-top:4px;font-size:var(--text-xs);font-weight:500;color:var(--ink-secondary);cursor:pointer;">
            <input type="checkbox" id="fr-log-start" style="accent-color:var(--accent);width:16px;height:16px;" />
            Also log my current weight as today's starting weigh-in
          </label>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
        <button type="submit" form="fresh-form" class="btn btn-primary">Clear &amp; start fresh</button>
      `,
      onMount(card, close) {
        const startInp = card.querySelector('#fr-start');
        startInp.focus();
        startInp.select();
        card.querySelector('#fresh-form').addEventListener('submit', (e) => {
          e.preventDefault();
          const mode = card.querySelector('#fr-mode').value;
          const sw = U.round1(parseFloat(startInp.value));
          const tw = U.round1(parseFloat(card.querySelector('#fr-target').value));
          const td = card.querySelector('#fr-date').value;
          const logStartWeight = Boolean(card.querySelector('#fr-log-start').checked);
          if (!Number.isFinite(sw) || !Number.isFinite(tw)) return;
          if (mode === 'lose' && tw >= sw) {
            UI.toast('Target weight should be below current weight for weight loss.', 'x');
            return;
          }
          if (mode === 'gain' && tw <= sw) {
            UI.toast('Target weight should be above current weight for weight gain.', 'x');
            return;
          }
          close();
          Store.startFresh({
            mode,
            startWeight: sw,
            targetWeight: tw,
            startDate: today,
            targetDate: td || U.addDays(today, 70)
          }, { logStartWeight });
          UI.toast(logStartWeight ? 'Sample data cleared & starting weight logged' : 'Sample data cleared — fresh goal ready!');
        });
      }
    });
  }

  function render(mount, app, params = {}) {
    const state = Store.getState();
    const { goal, settings, weights } = state;
    const unit = settings.unit;
    const today = U.todayKey();

    // Only count weigh-ins on or after the active goal's start date toward milestones
    const goalWeights = U.sortWeightsAsc(weights.filter(w => w.date >= goal.startDate));
    const latestGoalWeight = goalWeights.length ? U.round1(goalWeights[goalWeights.length - 1].weight) : null;

    let draftMode = goal.mode;

    const checkpoints = [25, 50, 75, 100].map(pct => {
      const frac = pct / 100;
      const targetW = U.round1(goal.startWeight + (goal.targetWeight - goal.startWeight) * frac);
      const totalDays = Math.max(1, U.diffDays(goal.startDate, goal.targetDate));
      const targetD = U.addDays(goal.startDate, Math.round(totalDays * frac));
      const reached = latestGoalWeight !== null && (
        goal.mode === 'lose'
          ? (goal.targetWeight < goal.startWeight && latestGoalWeight <= targetW)
          : goal.mode === 'gain'
            ? (goal.targetWeight > goal.startWeight && latestGoalWeight >= targetW)
            : false
      );
      return { pct, targetW, targetD, reached, reward: (goal.milestoneRewards && goal.milestoneRewards[pct]) || '' };
    });

    const snapshots = Store.getSnapshots();
    const cloudStatus = Cloud ? Cloud.getStatus() : { supported: false, user: null, syncState: 'local', lastSyncedAt: null, error: '' };
    const cloudBadgeHtml = !cloudStatus.supported
      ? `<span class="badge badge-neutral">Local file mode</span>`
      : cloudStatus.user
        ? (cloudStatus.syncState === 'syncing'
          ? `<span class="badge badge-honey">Syncing…</span>`
          : cloudStatus.syncState === 'offline'
            ? `<span class="badge badge-neutral">Offline · Saved locally</span>`
            : cloudStatus.syncState === 'error'
              ? `<span class="badge badge-fig">Sync issue</span>`
              : `<span class="badge badge-olive">${Icons.check} Synced to cloud</span>`)
        : `<span class="badge badge-neutral">Not signed in</span>`;

    mount.innerHTML = `
      <div class="page-view stack-md">
        ${state.isDemo ? `
          <div class="demo-strip" style="margin-bottom:0;">
            <div class="demo-strip-left">
              <span class="demo-strip-dot"></span>
              <span>Sample data is still loaded (showing example progress &amp; milestones).</span>
            </div>
            <div class="demo-strip-actions">
              <button type="button" class="demo-strip-link" id="btn-banner-fresh">Clear sample data &amp; start fresh</button>
            </div>
          </div>
        ` : ''}

        <header class="page-header">
          <div>
            <div class="page-eyebrow">Goal studio &amp; preferences</div>
            <h1 class="page-title">Goals &amp; <em>settings</em></h1>
            <p class="page-subtitle">Define your target weight and timeline — Today recalculates your daily mark automatically.</p>
          </div>
        </header>

        <!-- Body Weight Goal Builder -->
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Body weight goal</h2>
            <span class="badge badge-neutral">${unit.toUpperCase()}</span>
          </div>

          <form id="goal-form" class="stack-md">
            <div class="mode-cards" role="radiogroup" aria-label="Goal direction">
              ${[
                { id: 'lose', title: 'Lose weight', desc: 'Steady downward trend toward a leaner target.' },
                { id: 'gain', title: 'Gain weight', desc: 'Gradual surplus to support muscle & strength.' },
                { id: 'maintain', title: 'Maintain / recomp', desc: `Stay within ±${unit === 'kg' ? '0.7 kg' : '1.5 lbs'} while lifting.` }
              ].map(m => `
                <button type="button" class="mode-card ${draftMode === m.id ? 'is-active' : ''}" data-goal-mode="${m.id}">
                  <div class="mode-card-title">${m.title}</div>
                  <div class="mode-card-desc">${m.desc}</div>
                </button>
              `).join('')}
            </div>

            <div class="grid-4">
              <div class="field">
                <label class="field-label" for="g-start-w">Start weight</label>
                <div class="input-with-unit">
                  <input type="number" step="0.1" min="20" max="999" id="g-start-w" class="input tabular" value="${U.fmtWeight(goal.startWeight)}" required />
                  <span class="input-unit-tag">${U.escapeHtml(unit)}</span>
                </div>
              </div>
              <div class="field">
                <label class="field-label" for="g-target-w">Target weight</label>
                <div class="input-with-unit">
                  <input type="number" step="0.1" min="20" max="999" id="g-target-w" class="input tabular" value="${U.fmtWeight(goal.targetWeight)}" required />
                  <span class="input-unit-tag">${U.escapeHtml(unit)}</span>
                </div>
              </div>
              <div class="field">
                <label class="field-label" for="g-start-d">Start date</label>
                <input type="date" id="g-start-d" class="input" value="${U.escapeHtml(goal.startDate)}" required />
              </div>
              <div class="field">
                <label class="field-label" for="g-target-d">Target date</label>
                <input type="date" id="g-target-d" class="input" value="${U.escapeHtml(goal.targetDate)}" required />
              </div>
            </div>

            <div class="pace-preview" id="pace-preview-box"></div>

            <div class="grid-2">
              <div class="field">
                <label class="field-label" for="g-wk-workouts">Weekly workout target</label>
                <select id="g-wk-workouts" class="select">
                  ${[2, 3, 4, 5, 6, 7].map(n => `
                    <option value="${n}" ${Number(settings.weeklyWorkoutGoal) === n ? 'selected' : ''}>${n} sessions / week${n === 4 ? ' (1 full PPL + Core cycle)' : ''}</option>
                  `).join('')}
                </select>
              </div>
              <div class="field">
                <label class="field-label" for="g-wk-weigh">Weekly weigh-in target</label>
                <select id="g-wk-weigh" class="select">
                  ${[3, 4, 5, 6, 7].map(n => `
                    <option value="${n}" ${Number(settings.weeklyWeighGoal) === n ? 'selected' : ''}>${n} days / week${n === 7 ? ' (best for 7-day trend)' : ''}</option>
                  `).join('')}
                </select>
              </div>
            </div>

            <div style="display:flex;align-items:center;justify-content:${state.isDemo ? 'space-between' : 'flex-end'};gap:12px;flex-wrap:wrap;">
              ${state.isDemo ? `
                <label style="display:inline-flex;align-items:center;gap:8px;font-size:var(--text-xs);font-weight:600;color:var(--ink-secondary);cursor:pointer;">
                  <input type="checkbox" id="g-clear-sample" checked style="accent-color:var(--accent);width:16px;height:16px;" />
                  Clear sample weigh-ins &amp; workouts when saving
                </label>
              ` : ''}
              <button type="submit" class="btn btn-primary">${Icons.check} Save goal</button>
            </div>
          </form>
        </section>

        <!-- Quarter Milestones -->
        ${goal.mode !== 'maintain' ? `
          <section class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Milestones</h2>
                <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">Automatic checkpoints along your way from ${U.fmtWeight(goal.startWeight)} to ${U.fmtWeight(goal.targetWeight)} ${U.escapeHtml(unit)}.</div>
              </div>
            </div>
            <div class="stack-xs">
              ${checkpoints.map(cp => `
                <div class="milestone-item ${cp.reached ? 'is-reached' : ''}">
                  <div style="display:flex;align-items:center;gap:12px;min-width:0;flex:1;">
                    <div class="milestone-icon tabular">
                      ${cp.reached ? Icons.check : `${cp.pct}%`}
                    </div>
                    <div style="min-width:0;flex:1;">
                      <div style="font-weight:650;font-size:var(--text-sm);display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 6px;" class="tabular">
                        <span>${U.fmtWeight(cp.targetW)} ${U.escapeHtml(unit)}</span>
                        <span style="font-weight:500;color:var(--ink-muted);font-size:var(--text-xs);">
                          ${cp.reached ? 'Reached' : `Target ${U.escapeHtml(U.formatDateShort(cp.targetD))}`}
                        </span>
                      </div>
                      <input
                        type="text"
                        class="milestone-note-input"
                        data-milestone-pct="${cp.pct}"
                        value="${U.escapeHtml(cp.reward)}"
                        placeholder="Add optional reward or note..."
                        maxlength="60"
                        style="margin-top:3px;border:none;background:transparent;font-size:var(--text-xs);color:var(--ink-secondary);padding:2px 0;width:100%;max-width:100%;"
                      />
                    </div>
                  </div>
                  <span class="badge ${cp.reached ? 'badge-olive' : 'badge-neutral'} tabular" style="flex-shrink:0;">${cp.pct}%</span>
                </div>
              `).join('')}
            </div>
          </section>
        ` : ''}

        <!-- Cloud Sync (Google Sign-In + Firestore) -->
        <section class="card" id="cloud-sync-section">
          <div class="card-header">
            <div>
              <h2 class="card-title">Cloud sync</h2>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">Keep weigh-ins, workouts, and custom routines in sync across your phone and PC.</div>
            </div>
            ${cloudBadgeHtml}
          </div>

          ${!cloudStatus.supported ? `
            <div class="cloud-note-box">
              You opened Cadence directly from a local file (<code>file://</code>). Open it from your hosted URL or <code>start-server.bat</code> to sign in with Google and sync across devices.
            </div>
          ` : cloudStatus.user ? `
            <div class="stack-sm">
              <div class="cloud-account-row">
                <div class="cloud-account-avatar-lg">
                  ${cloudStatus.user.photoURL
                    ? `<img src="${U.escapeHtml(cloudStatus.user.photoURL)}" alt="" referrerpolicy="no-referrer" width="42" height="42" class="cloud-avatar-img" onerror="this.remove()" />`
                    : ''}
                  <span class="cloud-avatar-fallback">${U.escapeHtml(((cloudStatus.user.displayName || cloudStatus.user.email || 'C').trim()[0] || 'C').toUpperCase())}</span>
                </div>
                <div style="min-width:0;flex:1;">
                  <div style="font-weight:650;font-size:var(--text-sm);color:var(--ink-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${U.escapeHtml(cloudStatus.user.displayName || 'Google Account')}
                  </div>
                  <div style="font-size:var(--text-xs);color:var(--ink-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    ${U.escapeHtml(cloudStatus.user.email || '')}${cloudStatus.lastSyncedAt ? ` · Last synced ${U.escapeHtml(formatTimestamp(cloudStatus.lastSyncedAt))}` : ''}
                  </div>
                </div>
                <div style="display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-cloud-sync-now" ${cloudStatus.syncState === 'syncing' ? 'disabled' : ''}>${Icons.refresh} Sync now</button>
                  <button type="button" class="btn btn-ghost btn-sm" id="btn-cloud-sign-out">${Icons.logout} Sign out</button>
                </div>
              </div>
              ${cloudStatus.error ? `<div class="cloud-error-box">${U.escapeHtml(cloudStatus.error)}</div>` : ''}
            </div>
          ` : `
            <div class="stack-sm">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
                <p style="font-size:var(--text-sm);color:var(--ink-secondary);line-height:1.55;max-width:440px;">
                  Sign in once with Google. Any workouts, routines, or weigh-ins already saved in this browser upload automatically, and local storage stays active as an offline fallback.
                </p>
                <button type="button" class="btn-google" id="btn-cloud-google-signin" ${cloudStatus.syncState === 'initializing' ? 'disabled' : ''}>
                  ${Icons.google}
                  <span>${cloudStatus.syncState === 'initializing' ? 'Connecting…' : 'Continue with Google'}</span>
                </button>
              </div>
              ${cloudStatus.error ? `<div class="cloud-error-box">${U.escapeHtml(cloudStatus.error)}</div>` : ''}
            </div>
          `}
        </section>

        <!-- Safety & Backups (Plain-English Save & Revert) -->
        <section class="card" id="backups-section">
          <div class="card-header">
            <div>
              <h2 class="card-title">Safety &amp; backups</h2>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">Save a copy of your data anytime, or undo a change in one click.</div>
            </div>
            ${renderBackupStatusBadge(settings.lastBackupAt)}
          </div>

          <div class="backup-actions-grid">
            <div class="backup-tile">
              <div>
                <div class="backup-tile-title">Download backup file</div>
                <div class="backup-tile-desc">Saves all your weigh-ins, workouts, goal, and custom routines as one file in your Downloads folder.</div>
              </div>
              <button type="button" class="btn btn-primary btn-sm" id="btn-exp-json" style="width:fit-content;">${Icons.download} Save backup file</button>
            </div>

            <div class="backup-tile">
              <div>
                <div class="backup-tile-title">Restore from a file</div>
                <div class="backup-tile-desc">Pick a backup file you saved earlier. You'll see a preview first, and your current data is kept as a safety checkpoint.</div>
              </div>
              <label class="btn btn-secondary btn-sm" style="cursor:pointer;width:fit-content;">
                ${Icons.upload} Choose backup file
                <input type="file" accept="application/json,.json" id="input-imp-json" class="sr-only" />
              </label>
            </div>
          </div>

          <!-- Instant In-App Restore Points -->
          <div style="margin-top:22px;padding-top:18px;border-top:1px solid var(--border-hairline);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
              <div>
                <div style="font-weight:650;font-size:var(--text-sm);color:var(--ink-primary);">Quick restore points</div>
                <div style="font-size:0.74rem;color:var(--ink-muted);margin-top:2px;">
                  Saved automatically before big changes (like Start fresh, restoring a file, or resetting routines).
                </div>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-save-checkpoint">${Icons.plus} Save checkpoint</button>
            </div>

            ${snapshots.length === 0 ? `
              <div class="snapshot-empty">
                No restore points yet — click <strong>Save checkpoint</strong> before trying a change, or one will be created automatically before any reset.
              </div>
            ` : `
              <div class="stack-xs">
                ${snapshots.map(snap => {
                  const wCnt = snap.summary ? snap.summary.weights : 0;
                  const wkCnt = snap.summary ? snap.summary.workouts : 0;
                  const actCnt = snap.summary ? (snap.summary.activities || 0) : 0;
                  const subBits = [
                    formatTimestamp(snap.createdAt),
                    `${wCnt} ${wCnt === 1 ? 'weigh-in' : 'weigh-ins'}`,
                    `${wkCnt} ${wkCnt === 1 ? 'workout' : 'workouts'}`
                  ].filter(Boolean);
                  if (actCnt > 0) subBits.push(`${actCnt} walks/runs`);
                  if (snap.summary && snap.summary.isDemo) subBits.push('sample data');
                  return `
                    <div class="snapshot-row">
                      <div style="min-width:0;flex:1;">
                        <div style="font-weight:600;font-size:var(--text-sm);color:var(--ink-primary);">${U.escapeHtml(snap.reason)}</div>
                        <div style="font-size:0.72rem;color:var(--ink-muted);margin-top:2px;" class="tabular">${U.escapeHtml(subBits.join(' · '))}</div>
                      </div>
                      <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">
                        <button type="button" class="btn btn-secondary btn-sm" data-restore-snap="${snap.id}">${Icons.refresh} Revert</button>
                        <button type="button" class="btn-icon" data-del-snap="${snap.id}" aria-label="Remove checkpoint" title="Remove checkpoint">${Icons.x}</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>

          <!-- Extra File / Spreadsheet / Reset Row -->
          <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border-hairline);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm" id="btn-exp-csv">${Icons.download} Export weights spreadsheet (CSV)</button>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-load-sample">${Icons.refresh} Load sample data</button>
              <button type="button" class="btn btn-danger-soft btn-sm" id="btn-start-fresh">${Icons.trash} Start fresh</button>
            </div>
          </div>

          <div class="folder-tip-note">
            <strong>Backing up the app itself?</strong> Before editing any files in your <code>Fitness tracker</code> folder, double-click <code>backup-app.bat</code> to save a zip snapshot — and double-click <code>restore-app.bat</code> anytime to roll back.
          </div>
        </section>

        <!-- Preferences -->
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Preferences</h2>
          </div>
          <form id="prefs-form" class="stack-sm">
            <div class="grid-2">
              <div class="field">
                <label class="field-label" for="p-name">Your name (optional)</label>
                <input type="text" id="p-name" class="input" maxlength="32" placeholder="Used for your greeting on Today" value="${U.escapeHtml(settings.name || '')}" />
              </div>
              <div class="field">
                <label class="field-label" for="p-height">Height (optional, for BMI)</label>
                <div class="input-with-unit">
                  <input type="number" step="0.5" min="40" max="260" id="p-height" class="input tabular" value="${settings.height ? U.escapeHtml(U.round1(Number(settings.height))) : ''}" placeholder="${unit === 'kg' ? '178' : '70'}" />
                  <span class="input-unit-tag">${unit === 'kg' ? 'cm' : 'in'}</span>
                </div>
              </div>
            </div>
            <div class="field">
              <label class="field-label">Weight &amp; distance units</label>
              <div class="segmented" style="width:fit-content;">
                <button type="button" class="${unit === 'lbs' ? 'is-active' : ''}" data-pref-unit="lbs">Imperial (lbs / mi)</button>
                <button type="button" class="${unit === 'kg' ? 'is-active' : ''}" data-pref-unit="kg">Metric (kg / km)</button>
              </div>
              <span class="field-hint">Switching converts all logged weights, lifts, and routines automatically.</span>
            </div>
            <label style="display:flex;align-items:center;gap:9px;font-size:var(--text-sm);color:var(--ink-secondary);cursor:pointer;margin-top:4px;">
              <input type="checkbox" id="p-bmi" ${settings.showBmi ? 'checked' : ''} style="accent-color:var(--accent);width:16px;height:16px;" />
              Show estimated BMI on Weight page
            </label>
            <div style="margin-top:6px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <button type="submit" class="btn btn-secondary">Save preferences</button>
              ${UI.hasCustomWidgetOrder() ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-reset-widget-order">${Icons.refresh} Reset widget order</button>` : ''}
            </div>
          </form>
        </section>
      </div>
    `;

    const startWEl = mount.querySelector('#g-start-w');
    const targetWEl = mount.querySelector('#g-target-w');
    const startDEl = mount.querySelector('#g-start-d');
    const targetDEl = mount.querySelector('#g-target-d');
    const previewBox = mount.querySelector('#pace-preview-box');

    function syncPreview() {
      renderPacePreview(previewBox, {
        mode: draftMode,
        startWeight: startWEl.value,
        targetWeight: targetWEl.value,
        startDate: startDEl.value,
        targetDate: targetDEl.value
      }, unit);
    }
    syncPreview();

    mount.querySelectorAll('[data-goal-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        draftMode = btn.getAttribute('data-goal-mode');
        mount.querySelectorAll('[data-goal-mode]').forEach(b => b.classList.toggle('is-active', b === btn));
        syncPreview();
      });
    });

    [startWEl, targetWEl, startDEl, targetDEl].forEach(el => {
      el.addEventListener('input', syncPreview);
    });

    mount.querySelector('#goal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const sw = U.round1(parseFloat(startWEl.value));
      const tw = U.round1(parseFloat(targetWEl.value));
      const sd = startDEl.value;
      const td = targetDEl.value;
      if (!Number.isFinite(sw) || !Number.isFinite(tw) || !sd || !td) return;
      if (draftMode === 'lose' && tw >= sw) {
        UI.toast('Target weight should be below start weight for weight loss.', 'x');
        return;
      }
      if (draftMode === 'gain' && tw <= sw) {
        UI.toast('Target weight should be above start weight for weight gain.', 'x');
        return;
      }
      const clearSampleCb = mount.querySelector('#g-clear-sample');
      const weeklyWorkoutGoal = Number(mount.querySelector('#g-wk-workouts').value);
      const weeklyWeighGoal = Number(mount.querySelector('#g-wk-weigh').value);
      if (state.isDemo && clearSampleCb && clearSampleCb.checked) {
        Store.updateSettings({ weeklyWorkoutGoal, weeklyWeighGoal });
        Store.startFresh({ mode: draftMode, startWeight: sw, targetWeight: tw, startDate: sd, targetDate: td });
        UI.toast('Goal saved & sample data cleared');
      } else {
        Store.updateGoal({ mode: draftMode, startWeight: sw, targetWeight: tw, startDate: sd, targetDate: td });
        Store.updateSettings({ weeklyWorkoutGoal, weeklyWeighGoal });
        UI.toast('Goal saved and daily pace updated');
      }
    });

    // Save milestone reward note on blur/enter
    mount.querySelectorAll('[data-milestone-pct]').forEach(inp => {
      const saveNote = () => {
        const pct = inp.getAttribute('data-milestone-pct');
        const nextRewards = { ...(Store.getState().goal.milestoneRewards || {}), [pct]: inp.value.trim() };
        Store.updateGoal({ milestoneRewards: nextRewards });
      };
      inp.addEventListener('change', saveNote);
    });

    // Preferences
    mount.querySelectorAll('[data-pref-unit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextUnit = btn.getAttribute('data-pref-unit');
        if (nextUnit !== Store.getState().settings.unit) {
          Store.setUnit(nextUnit);
          UI.toast(`Converted all data to ${nextUnit}`);
        }
      });
    });

    mount.querySelector('#prefs-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = mount.querySelector('#p-name').value.trim();
      const hRaw = mount.querySelector('#p-height').value;
      const height = hRaw ? Number(hRaw) : '';
      const showBmi = mount.querySelector('#p-bmi').checked;
      Store.updateSettings({ name, height, showBmi });
      UI.toast('Preferences saved');
    });

    const resetLayoutBtn = mount.querySelector('#btn-reset-widget-order');
    if (resetLayoutBtn) {
      resetLayoutBtn.addEventListener('click', () => {
        UI.resetWidgetOrders();
        UI.toast('Widget order restored to defaults');
        render(mount, app);
      });
    }

    // Cloud sync actions
    const googleSignInBtn = mount.querySelector('#btn-cloud-google-signin');
    if (googleSignInBtn && Cloud) {
      googleSignInBtn.addEventListener('click', () => Cloud.signInWithGoogle());
    }
    const cloudSyncNowBtn = mount.querySelector('#btn-cloud-sync-now');
    if (cloudSyncNowBtn && Cloud) {
      cloudSyncNowBtn.addEventListener('click', () => Cloud.syncNow());
    }
    const cloudSignOutBtn = mount.querySelector('#btn-cloud-sign-out');
    if (cloudSignOutBtn && Cloud) {
      cloudSignOutBtn.addEventListener('click', () => Cloud.signOut());
    }

    // Data & backup actions
    mount.querySelector('#btn-exp-json').addEventListener('click', () => {
      const stamp = `${today}`;
      UI.triggerDownload(`cadence-backup-${stamp}.json`, Store.exportJson(), 'application/json');
      UI.toast('Backup file saved to Downloads', 'download');
    });

    mount.querySelector('#btn-exp-csv').addEventListener('click', () => {
      UI.triggerDownload(`cadence-weights-${today}.csv`, Store.exportWeightsCsv(), 'text/csv;charset=utf-8;');
      UI.toast('Weights spreadsheet downloaded', 'download');
    });

    mount.querySelector('#btn-save-checkpoint').addEventListener('click', () => {
      UI.openModal({
        title: 'Save a quick checkpoint',
        maxWidth: 420,
        bodyHtml: `
          <p style="font-size:var(--text-sm);color:var(--ink-secondary);margin-bottom:12px;line-height:1.55;">
            Saves a snapshot of your current weights, workouts, goal, and routines so you can revert right back here in one click.
          </p>
          <form id="snap-form" class="field">
            <label class="field-label" for="snap-label">Label (optional)</label>
            <input type="text" id="snap-label" class="input" maxlength="60" placeholder="e.g. Before changing my Push routine" />
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
          <button type="submit" form="snap-form" class="btn btn-primary">Save checkpoint</button>
        `,
        onMount(card, close) {
          const inp = card.querySelector('#snap-label');
          inp.focus();
          card.querySelector('#snap-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const label = inp.value.trim() || 'Saved checkpoint';
            close();
            Store.createSnapshot(label);
            UI.toast('Checkpoint saved — you can revert anytime');
          });
        }
      });
    });

    mount.querySelectorAll('[data-restore-snap]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-restore-snap');
        const snap = Store.getSnapshots().find(s => s.id === id);
        if (!snap) return;
        const wCnt = snap.summary ? snap.summary.weights : 0;
        const wkCnt = snap.summary ? snap.summary.workouts : 0;
        UI.confirmDialog({
          title: 'Revert to this checkpoint?',
          message: `Restores "${snap.reason}" (${formatTimestamp(snap.createdAt)} · ${wCnt} weigh-ins, ${wkCnt} workouts). Your current data will automatically be saved as its own checkpoint first.`,
          confirmLabel: 'Revert now',
          onConfirm() {
            if (Store.restoreSnapshot(id)) {
              UI.toast('Reverted to earlier checkpoint', 'refresh');
            }
          }
        });
      });
    });

    mount.querySelectorAll('[data-del-snap]').forEach(btn => {
      btn.addEventListener('click', () => {
        Store.deleteSnapshot(btn.getAttribute('data-del-snap'));
        UI.toast('Checkpoint removed');
      });
    });

    mount.querySelector('#input-imp-json').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const raw = String(reader.result);
        try {
          const info = Store.inspectBackupJson(raw);
          const savedText = info.exportedAt ? `Saved ${formatTimestamp(info.exportedAt)}` : 'Backup file looks valid';
          const goalLine = info.startWeight && info.targetWeight
            ? `${U.fmtWeight(info.startWeight)} → ${U.fmtWeight(info.targetWeight)} ${info.unit}`
            : '';
          UI.openModal({
            title: 'Restore from backup file?',
            maxWidth: 440,
            bodyHtml: `
              <div class="stack-sm">
                <p style="font-size:var(--text-sm);color:var(--ink-secondary);line-height:1.55;">
                  Here is what's inside <strong>${U.escapeHtml(file.name)}</strong>:
                </p>
                <div style="padding:14px 16px;border-radius:var(--radius-sm);background:var(--bg-subtle);border:1px solid var(--border-hairline);font-size:var(--text-sm);" class="stack-xs tabular">
                  <div><strong>${info.weightsCount}</strong> ${info.weightsCount === 1 ? 'weigh-in' : 'weigh-ins'} · <strong>${info.workoutsCount}</strong> ${info.workoutsCount === 1 ? 'workout' : 'workouts'}${info.activitiesCount > 0 ? ` · <strong>${info.activitiesCount}</strong> walks/runs` : ''}</div>
                  ${goalLine ? `<div style="font-size:var(--text-xs);color:var(--ink-secondary);">Goal: ${U.escapeHtml(goalLine)}</div>` : ''}
                  <div style="font-size:var(--text-xs);color:var(--ink-muted);">${U.escapeHtml(savedText)}</div>
                </div>
                <p style="font-size:var(--text-xs);color:var(--ink-muted);line-height:1.5;">
                  Your current data will automatically be saved as a quick restore point first, so you can undo this if needed.
                </p>
              </div>
            `,
            footerHtml: `
              <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
              <button type="button" class="btn btn-primary" data-confirm-restore>Restore backup</button>
            `,
            onMount(card, close) {
              card.querySelector('[data-confirm-restore]').addEventListener('click', () => {
                try {
                  close();
                  Store.importJson(raw);
                  UI.toast('Backup restored successfully');
                } catch (err) {
                  UI.toast(err.message || 'Could not restore backup file', 'x');
                }
              });
            }
          });
        } catch (err) {
          UI.toast(err.message || 'Could not read that file — choose a Cadence backup (.json)', 'x');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    mount.querySelector('#btn-load-sample').addEventListener('click', () => {
      UI.confirmDialog({
        title: 'Load sample data?',
        message: 'Replaces your view with 30 days of example weigh-ins and workouts. If you have your own logs, a restore point is saved automatically first.',
        confirmLabel: 'Load sample data',
        onConfirm() {
          Store.loadSampleData();
          UI.toast('Sample data loaded');
        }
      });
    });

    const bannerFreshBtn = mount.querySelector('#btn-banner-fresh');
    if (bannerFreshBtn) {
      bannerFreshBtn.addEventListener('click', () => openStartFreshModal(unit, today));
    }

    mount.querySelector('#btn-start-fresh').addEventListener('click', () => {
      openStartFreshModal(unit, today);
    });

    if (params && params.fresh === '1') {
      history.replaceState(null, '', '#/goals');
      openStartFreshModal(unit, today);
    } else if (params && params.section === 'backups') {
      history.replaceState(null, '', '#/goals');
      const sec = mount.querySelector('#backups-section');
      if (sec) {
        requestAnimationFrame(() => sec.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    }
  }

  return { render };
})();
