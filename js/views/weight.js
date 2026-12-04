/* ==========================================================================
   Cadence — View: Weight (Dedicated Body Weight Analytics & Journal)
   ========================================================================== */

window.Cadence = window.Cadence || {};
window.Cadence.Views = window.Cadence.Views || {};

window.Cadence.Views.Weight = (function () {
  const U = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;
  const Store = window.Cadence.Store;
  const Charts = window.Cadence.Charts;
  const UI = window.Cadence.UI;

  let rangeDays = 30;
  let showTrend = true;
  let showPace = true;
  let showRaw = true;
  let searchQuery = '';

  function openWeighInModal(existingEntry = null) {
    const state = Store.getState();
    const unit = state.settings.unit;
    const latest = state.weights.length ? state.weights[state.weights.length - 1] : null;
    const defWeight = existingEntry ? existingEntry.weight : (latest ? latest.weight : state.goal.startWeight);
    const defDate = existingEntry ? existingEntry.date : U.todayKey();
    const defTime = existingEntry ? (existingEntry.timeOfDay || 'morning') : 'morning';
    const defNote = existingEntry ? (existingEntry.note || '') : '';

    UI.openModal({
      title: existingEntry ? 'Edit weigh-in' : 'Add weigh-in',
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
          if (!date || !Number.isFinite(weight) || weight < 20) return;
          Store.upsertWeight({
            id: existingEntry ? existingEntry.id : null,
            date,
            weight,
            timeOfDay,
            note
          });
          close();
          UI.toast(existingEntry ? 'Weigh-in updated' : `Logged ${U.fmtWeight(weight)} ${unit}`);
        });
      }
    });
  }

  function paceBadgeForRow(entry, goal, unit) {
    const target = U.round1(U.getTargetWeightForDate(goal, entry.date));
    const diff = U.round1(entry.weight - target);
    const tol = unit === 'kg' ? 0.2 : 0.4;

    if (goal.mode === 'maintain') {
      const band = unit === 'kg' ? 0.7 : 1.5;
      if (Math.abs(diff) <= band) {
        return `<span class="badge badge-olive tabular">${U.fmtSigned(diff)}</span>`;
      }
      return `<span class="badge badge-honey tabular">${U.fmtSigned(diff)}</span>`;
    }

    const ahead = goal.mode === 'lose' ? -diff : diff;
    if (ahead >= -tol) {
      return `<span class="badge badge-olive tabular">${ahead > tol ? 'Ahead · ' : 'On pace · '}${U.fmtSigned(diff)}</span>`;
    }
    if (ahead >= -(tol * 3)) {
      return `<span class="badge badge-honey tabular">${U.fmtSigned(diff)}</span>`;
    }
    return `<span class="badge badge-fig tabular">${U.fmtSigned(diff)}</span>`;
  }

  function render(mount) {
    const state = Store.getState();
    const { goal, settings, weights } = state;
    const unit = settings.unit;
    const today = U.todayKey();
    const summary = U.computeGoalSummary(weights, goal, unit);

    // Filter series for range summary (low/high)
    const rangeSeries = rangeDays === 'all'
      ? summary.series
      : summary.series.filter(e => e.date >= U.addDays(today, -(rangeDays - 1)));
    const pool = rangeSeries.length ? rangeSeries : summary.series;
    const lowEntry = pool.length ? pool.reduce((a, b) => (b.weight < a.weight ? b : a)) : null;
    const highEntry = pool.length ? pool.reduce((a, b) => (b.weight > a.weight ? b : a)) : null;

    const bmi = settings.showBmi && settings.height && summary.hasData
      ? U.computeBMI(summary.currentWeight, Number(settings.height), unit)
      : null;

    const filteredRows = [...summary.series].reverse().filter(e => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return e.date.includes(q)
        || U.formatDateMedium(e.date).toLowerCase().includes(q)
        || (e.note || '').toLowerCase().includes(q);
    });

    mount.innerHTML = `
      <div class="page-view stack-md">
        <header class="page-header">
          <div>
            <div class="page-eyebrow">Body weight analytics</div>
            <h1 class="page-title">Weight &amp; <em>pace</em></h1>
            <p class="page-subtitle">Focus on the 7-day trend — daily water shifts are normal.</p>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-export-csv">${Icons.download} Export CSV</button>
            <button type="button" class="btn btn-primary" id="btn-add-weight">${Icons.plus} Log weigh-in</button>
          </div>
        </header>

        <!-- Secondary Body Weight Stats -->
        <section class="grid-4" aria-label="Weight statistics">
          <div class="stat-card">
            <div class="stat-label">7-day average</div>
            <div class="stat-value tabular">
              ${summary.avg7 !== null ? `${U.fmtWeight(summary.avg7)}<span class="unit">${U.escapeHtml(unit)}</span>` : '—'}
            </div>
            <div class="stat-meta tabular">
              ${summary.avg7Delta !== null ? `${U.fmtSigned(summary.avg7Delta, unit)} vs prior 7 days` : 'Need 2 weeks to compare'}
            </div>
          </div>

          <div class="stat-card">
            <div class="stat-label">Actual weekly rate</div>
            <div class="stat-value tabular">
              ${summary.actualWeeklyRate !== null ? `${U.fmtSigned(summary.actualWeeklyRate)}<span class="unit">${U.escapeHtml(unit)}/wk</span>` : '—'}
            </div>
            <div class="stat-meta tabular">
              ${goal.mode === 'maintain'
                ? 'Target: hold steady'
                : `Goal pace: ${U.fmtSigned(summary.requiredWeekly, `${unit}/wk`)}`}
            </div>
          </div>

          <div class="stat-card">
            <div class="stat-label">Total change</div>
            <div class="stat-value tabular">
              ${summary.hasData ? `${U.fmtSigned(summary.achievedChange)}<span class="unit">${U.escapeHtml(unit)}</span>` : '—'}
            </div>
            <div class="stat-meta tabular">
              ${goal.mode === 'maintain'
                ? `Start: ${U.fmtWeight(goal.startWeight)} ${U.escapeHtml(unit)}`
                : `${summary.progressPct}% of ${U.fmtSigned(summary.totalGoalChange, unit)} goal`}
            </div>
          </div>

          <div class="stat-card">
            <div class="stat-label">Weigh-in streak</div>
            <div class="stat-value tabular">
              ${summary.streak}<span class="unit">${summary.streak === 1 ? 'day' : 'days'}</span>
            </div>
            <div class="stat-meta tabular">
              ${summary.last30Count} of last 30 days logged
            </div>
          </div>
        </section>

        <!-- Full Interactive Weight Chart -->
        <section class="card" aria-label="Interactive weight chart">
          <div class="card-header">
            <div class="chart-legend" role="group" aria-label="Toggle chart layers">
              <button type="button" class="legend-toggle ${showTrend ? '' : 'is-off'}" data-layer="trend">
                <span class="legend-line" style="background:var(--accent);"></span>7-day trend
              </button>
              <button type="button" class="legend-toggle ${showPace ? '' : 'is-off'}" data-layer="pace">
                <span class="legend-line is-dashed"></span>Goal pace
              </button>
              <button type="button" class="legend-toggle ${showRaw ? '' : 'is-off'}" data-layer="raw">
                <span class="legend-dot" style="border:2px solid var(--accent);background:var(--bg-surface);"></span>Daily scale
              </button>
            </div>
            <div class="segmented" role="group" aria-label="Chart date range">
              ${[
                { k: 14, lbl: '14D' },
                { k: 30, lbl: '30D' },
                { k: 90, lbl: '90D' },
                { k: 'all', lbl: 'All' }
              ].map(opt => `
                <button type="button" class="${rangeDays === opt.k ? 'is-active' : ''}" data-range="${opt.k}">${opt.lbl}</button>
              `).join('')}
            </div>
          </div>

          <div id="weight-full-chart"></div>

          ${pool.length ? `
            <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-hairline);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;font-size:var(--text-xs);color:var(--ink-secondary);">
              <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;" class="tabular">
                <span>Range low: <strong style="color:var(--ink-primary);">${U.fmtWeight(lowEntry.weight)} ${U.escapeHtml(unit)}</strong> (${U.escapeHtml(U.formatDateShort(lowEntry.date))})</span>
                <span>Range high: <strong style="color:var(--ink-primary);">${U.fmtWeight(highEntry.weight)} ${U.escapeHtml(unit)}</strong> (${U.escapeHtml(U.formatDateShort(highEntry.date))})</span>
                ${bmi !== null ? `<span>Estimated BMI: <strong style="color:var(--ink-primary);">${bmi.toFixed(1)}</strong></span>` : ''}
              </div>
              <span style="color:var(--ink-muted);">Hover or tap chart to inspect any day</span>
            </div>
          ` : ''}
        </section>

        <!-- Daily History Table -->
        <section class="card" aria-label="Daily weight log history">
          <div class="card-header">
            <div>
              <h2 class="card-title">Daily journal</h2>
              <div style="font-size:var(--text-xs);color:var(--ink-muted);margin-top:2px;">${summary.series.length} ${summary.series.length === 1 ? 'entry' : 'entries'} total</div>
            </div>
            ${summary.series.length > 5 ? `
              <input
                type="search"
                id="weight-search"
                class="input"
                style="max-width:240px;padding:7px 12px;"
                placeholder="Search date or note..."
                value="${U.escapeHtml(searchQuery)}"
              />
            ` : ''}
          </div>

          ${filteredRows.length === 0 ? `
            <div class="empty-state">
              <div class="empty-state-icon">${Icons.scale}</div>
              <div style="font-weight:600;color:var(--ink-primary);">${summary.series.length ? 'No matching entries' : 'No weigh-ins logged yet'}</div>
              <div style="font-size:var(--text-sm);max-width:340px;">${summary.series.length ? 'Try clearing your search filter.' : 'Record your morning weight regularly to unlock your smoothed 7-day trend and projected finish date.'}</div>
              ${!summary.series.length ? `<button type="button" class="btn btn-primary btn-sm" id="btn-empty-add" style="margin-top:6px;">${Icons.plus} Log first weigh-in</button>` : ''}
            </div>
          ` : `
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th class="th-right">Scale</th>
                    <th class="th-right">7-day trend</th>
                    <th class="th-right">Day Δ</th>
                    <th>vs Target</th>
                    <th>Note</th>
                    <th class="th-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredRows.map(e => `
                    <tr>
                      <td>
                        <div style="font-weight:600;">${U.escapeHtml(U.formatDateMedium(e.date))}</div>
                        ${e.timeOfDay ? `<div style="font-size:0.7rem;color:var(--ink-muted);text-transform:capitalize;">${U.escapeHtml(e.timeOfDay)}</div>` : ''}
                      </td>
                      <td class="td-right tabular" style="font-weight:650;">${U.fmtWeight(e.weight)} <span style="font-size:0.74rem;color:var(--ink-muted);font-weight:400;">${U.escapeHtml(unit)}</span></td>
                      <td class="td-right tabular" style="color:var(--ink-secondary);">${U.fmtWeight(e.trend)}</td>
                      <td class="td-right tabular" style="color:var(--ink-secondary);font-size:var(--text-xs);">${e.dayDelta !== null ? U.fmtSigned(e.dayDelta) : '—'}</td>
                      <td>${paceBadgeForRow(e, goal, unit)}</td>
                      <td style="color:var(--ink-secondary);font-size:var(--text-xs);max-width:210px;">${e.note ? U.escapeHtml(e.note) : '<span style="color:var(--ink-faint);">—</span>'}</td>
                      <td class="td-right" style="white-space:nowrap;">
                        <button type="button" class="btn-icon" data-edit-w="${e.id}" aria-label="Edit entry">${Icons.edit}</button>
                        <button type="button" class="btn-icon is-danger" data-del-w="${e.id}" aria-label="Delete entry">${Icons.trash}</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </section>
      </div>
    `;

    Charts.renderWeightChart(mount.querySelector('#weight-full-chart'), {
      series: summary.series,
      goal,
      unit,
      rangeDays,
      compact: false,
      showTrend,
      showPace,
      showRaw
    });

    mount.querySelector('#btn-add-weight').addEventListener('click', () => openWeighInModal(null));
    const emptyAdd = mount.querySelector('#btn-empty-add');
    if (emptyAdd) emptyAdd.addEventListener('click', () => openWeighInModal(null));

    mount.querySelector('#btn-export-csv').addEventListener('click', () => {
      UI.triggerDownload(`cadence-weights-${today}.csv`, Store.exportWeightsCsv(), 'text/csv;charset=utf-8;');
      UI.toast('Exported weight log CSV', 'download');
    });

    mount.querySelectorAll('[data-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-range');
        rangeDays = val === 'all' ? 'all' : Number(val);
        render(mount);
      });
    });

    mount.querySelectorAll('[data-layer]').forEach(btn => {
      btn.addEventListener('click', () => {
        const layer = btn.getAttribute('data-layer');
        if (layer === 'trend') showTrend = !showTrend;
        if (layer === 'pace') showPace = !showPace;
        if (layer === 'raw') showRaw = !showRaw;
        if (!showTrend && !showRaw) showRaw = true;
        render(mount);
      });
    });

    const searchEl = mount.querySelector('#weight-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        const pos = searchEl.selectionStart;
        searchQuery = searchEl.value;
        render(mount);
        const next = mount.querySelector('#weight-search');
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }

    mount.querySelectorAll('[data-edit-w]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-edit-w');
        const entry = state.weights.find(w => w.id === id);
        if (entry) openWeighInModal(entry);
      });
    });

    mount.querySelectorAll('[data-del-w]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-del-w');
        const entry = state.weights.find(w => w.id === id);
        if (!entry) return;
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

  return { render };
})();
