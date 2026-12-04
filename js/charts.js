/* ==========================================================================
   Cadence — Bespoke Interactive SVG Charts
   Zero external dependencies, warm editorial aesthetic, responsive viewBox.
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.Charts = (function () {
  const U = window.Cadence.Utils;

  /* Monotone cubic Hermite interpolation -> smooth curve without overshoots */
  function monotonePath(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    if (pts.length === 2) {
      return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
    }
    const n = pts.length;
    const dx = [];
    const dy = [];
    const m = [];
    for (let i = 0; i < n - 1; i++) {
      dx[i] = pts[i + 1].x - pts[i].x || 1;
      dy[i] = pts[i + 1].y - pts[i].y;
      m[i] = dy[i] / dx[i];
    }
    const t = new Array(n);
    t[0] = m[0];
    t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) {
        t[i] = 0;
      } else {
        t[i] = (m[i - 1] + m[i]) / 2;
      }
    }
    for (let i = 0; i < n - 1; i++) {
      if (Math.abs(m[i]) < 1e-6) {
        t[i] = 0;
        t[i + 1] = 0;
      } else {
        const a = t[i] / m[i];
        const b = t[i + 1] / m[i];
        const s = a * a + b * b;
        if (s > 9) {
          const k = 3 / Math.sqrt(s);
          t[i] = k * a * m[i];
          t[i + 1] = k * b * m[i];
        }
      }
    }
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      const c1x = pts[i].x + h;
      const c1y = pts[i].y + h * t[i];
      const c2x = pts[i + 1].x - h;
      const c2y = pts[i + 1].y - h * t[i + 1];
      d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
    }
    return d;
  }

  function niceTicks(minVal, maxVal, count = 4) {
    const span = Math.max(0.5, maxVal - minVal);
    const rawStep = span / count;
    const candidates = [0.2, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000];
    let step = candidates.find(c => c >= rawStep) || Math.ceil(rawStep);
    const lo = Math.floor(minVal / step) * step;
    const hi = Math.ceil(maxVal / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step * 0.01; v += step) {
      ticks.push(Math.round(v * 100) / 100);
    }
    return { lo, hi, ticks, step };
  }

  /* ---- 1. Body Weight Trend & Pace Chart ---- */
  function renderWeightChart(container, {
    series,
    goal,
    unit = 'lbs',
    rangeDays = 30,
    compact = false,
    showTrend = true,
    showPace = true,
    showRaw = true
  }) {
    if (!container) return;
    if (!series || !series.length) {
      container.innerHTML = `
        <div class="empty-state" style="padding:${compact ? '28px 16px' : '52px 24px'};">
          <div style="font-size:var(--text-sm);color:var(--ink-muted);">Log your first weigh-in to see your daily trend and pace line.</div>
        </div>
      `;
      return;
    }

    const today = U.todayKey();
    let visible = series;
    let startKey = series[0].date;
    let endKey = series[series.length - 1].date > today ? series[series.length - 1].date : today;

    if (rangeDays && rangeDays !== 'all') {
      const cutoff = U.addDays(today, -(rangeDays - 1));
      visible = series.filter(e => e.date >= cutoff);
      startKey = cutoff;
      if (!visible.length) {
        visible = series.slice(-Math.min(series.length, 7));
        startKey = visible[0].date;
      }
    } else if (visible.length === 1) {
      startKey = U.addDays(visible[0].date, -6);
      endKey = U.addDays(visible[0].date, 1);
    }

    const spanDays = Math.max(1, U.diffDays(startKey, endKey));
    const W = compact ? 760 : 880;
    const H = compact ? 205 : 310;
    const pad = compact
      ? { top: 18, right: 20, bottom: 30, left: 46 }
      : { top: 22, right: 26, bottom: 36, left: 54 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    // Gather Y domain values
    const yVals = [];
    for (const e of visible) {
      yVals.push(e.weight);
      if (showTrend) yVals.push(e.trend);
    }
    const paceStart = goal ? U.getTargetWeightForDate(goal, startKey) : null;
    const paceEnd = goal ? U.getTargetWeightForDate(goal, endKey) : null;
    if (showPace && paceStart !== null && paceEnd !== null) {
      yVals.push(paceStart, paceEnd);
    }
    const band = unit === 'kg' ? 0.7 : 1.5;
    if (goal && goal.mode === 'maintain') {
      yVals.push(goal.targetWeight - band * 1.4, goal.targetWeight + band * 1.4);
    }

    let rawMin = Math.min(...yVals);
    let rawMax = Math.max(...yVals);
    if (rawMax - rawMin < 2) {
      rawMin -= 1.2;
      rawMax += 1.2;
    } else {
      const margin = (rawMax - rawMin) * 0.14;
      rawMin -= margin;
      rawMax += margin;
    }

    const { lo, hi, ticks } = niceTicks(rawMin, rawMax, compact ? 3 : 4);
    const xOfDate = (dateKey) => pad.left + (U.diffDays(startKey, dateKey) / spanDays) * plotW;
    const yOfVal = (val) => pad.top + ((hi - val) / (hi - lo)) * plotH;

    const gradId = `wgrad_${Math.random().toString(36).slice(2, 7)}`;

    // X axis labels (4-6 clean ticks)
    const xTickCount = compact ? 4 : 6;
    const xTicks = [];
    for (let i = 0; i <= xTickCount; i++) {
      const dOff = Math.round((spanDays * i) / xTickCount);
      const dk = U.addDays(startKey, dOff);
      xTicks.push({ x: xOfDate(dk), label: U.formatDateShort(dk) });
    }

    // Build pace line points (sampled across span in case targetDate sits inside window)
    let pacePath = '';
    if (showPace && goal) {
      const steps = Math.min(spanDays, 24);
      const pPts = [];
      for (let i = 0; i <= steps; i++) {
        const dk = U.addDays(startKey, Math.round((spanDays * i) / steps));
        pPts.push({ x: xOfDate(dk), y: yOfVal(U.getTargetWeightForDate(goal, dk)) });
      }
      pacePath = pPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    }

    const rawPts = visible.map(e => ({ x: xOfDate(e.date), y: yOfVal(e.weight), entry: e }));
    const trendPts = visible.map(e => ({ x: xOfDate(e.date), y: yOfVal(e.trend), entry: e }));

    const primaryPts = showTrend ? trendPts : rawPts;
    const linePath = monotonePath(primaryPts);
    const areaPath = primaryPts.length >= 2
      ? `${linePath} L ${primaryPts[primaryPts.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${primaryPts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';

    const rawLinePath = (!showTrend && showRaw)
      ? linePath
      : (showRaw && rawPts.length >= 2 ? rawPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') : '');

    // Optional horizontal final goal line if inside Y window
    let goalLineSvg = '';
    if (goal && goal.mode !== 'maintain' && goal.targetWeight >= lo && goal.targetWeight <= hi) {
      const gy = yOfVal(goal.targetWeight);
      goalLineSvg = `
        <line x1="${pad.left}" x2="${pad.left + plotW}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}"
          stroke="#637348" stroke-width="1.25" stroke-dasharray="3 4" opacity="0.65" />
        <text x="${pad.left + plotW - 4}" y="${(gy - 5).toFixed(1)}" text-anchor="end"
          fill="#637348" font-size="10.5" font-weight="600">Goal ${U.fmtWeight(goal.targetWeight)} ${U.escapeHtml(unit)}</text>
      `;
    }

    // Optional maintenance shaded band
    let maintainBandSvg = '';
    if (goal && goal.mode === 'maintain') {
      const yTop = Math.max(pad.top, yOfVal(goal.targetWeight + band));
      const yBot = Math.min(pad.top + plotH, yOfVal(goal.targetWeight - band));
      maintainBandSvg = `
        <rect x="${pad.left}" y="${yTop.toFixed(1)}" width="${plotW}" height="${Math.max(2, yBot - yTop).toFixed(1)}"
          fill="#637348" opacity="0.11" rx="2" />
      `;
    }

    const lastPt = primaryPts[primaryPts.length - 1];

    container.innerHTML = `
      <div class="chart-shell">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Body weight trend chart">
          <defs>
            <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#c85a32" stop-opacity="${compact ? '0.16' : '0.18'}" />
              <stop offset="100%" stop-color="#c85a32" stop-opacity="0.0" />
            </linearGradient>
          </defs>

          ${ticks.map(t => {
            const y = yOfVal(t);
            return `
              <line x1="${pad.left}" x2="${pad.left + plotW}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"
                stroke="#ebe1d2" stroke-width="1" />
              <text x="${pad.left - 10}" y="${(y + 3.5).toFixed(1)}" text-anchor="end"
                fill="#8c7b6b" font-size="11" style="font-variant-numeric:tabular-nums;">${Number.isInteger(t) ? t : t.toFixed(1)}</text>
            `;
          }).join('')}

          ${maintainBandSvg}
          ${goalLineSvg}

          ${showPace && pacePath ? `
            <path d="${pacePath}" fill="none" stroke="#8c7b6b" stroke-width="1.6" stroke-dasharray="5 5" opacity="0.72" />
          ` : ''}

          ${areaPath ? `<path d="${areaPath}" fill="url(#${gradId})" />` : ''}

          ${showRaw && showTrend && rawLinePath ? `
            <path d="${rawLinePath}" fill="none" stroke="#d9a17a" stroke-width="1.2" opacity="0.48" />
          ` : ''}

          ${showTrend && linePath ? `
            <path d="${linePath}" fill="none" stroke="#c85a32" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
          ` : (!showTrend && showRaw && linePath ? `
            <path d="${linePath}" fill="none" stroke="#c85a32" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
          ` : '')}

          ${showRaw ? rawPts.map(p => `
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${visible.length > 45 ? 2.8 : 3.8}"
              fill="#fffdf9" stroke="#c85a32" stroke-width="1.9" opacity="${showTrend ? '0.88' : '1'}" />
          `).join('') : ''}

          ${lastPt ? `
            <circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="5.5"
              fill="#c85a32" stroke="#fffdf9" stroke-width="2.2" />
          ` : ''}

          ${xTicks.map((tk, i) => `
            <text x="${tk.x.toFixed(1)}" y="${H - 8}"
              text-anchor="${i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}"
              fill="#8c7b6b" font-size="10.8">${U.escapeHtml(tk.label)}</text>
          `).join('')}

          <!-- Hover indicators -->
          <line class="ch-crosshair" x1="0" x2="0" y1="${pad.top}" y2="${pad.top + plotH}"
            stroke="#c85a32" stroke-width="1.2" stroke-dasharray="3 3" opacity="0" />
          <circle class="ch-hover-dot" cx="0" cy="0" r="6" fill="#c85a32" stroke="#fffdf9" stroke-width="2.5" opacity="0" />

          <!-- Transparent pointer overlay -->
          <rect class="ch-overlay" x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair;" />
        </svg>
        <div class="chart-tooltip" role="tooltip"></div>
      </div>
    `;

    const shell = container.querySelector('.chart-shell');
    const svg = shell.querySelector('svg');
    const overlay = svg.querySelector('.ch-overlay');
    const crosshair = svg.querySelector('.ch-crosshair');
    const hoverDot = svg.querySelector('.ch-hover-dot');
    const tooltip = shell.querySelector('.chart-tooltip');

    const activePts = showRaw ? rawPts : trendPts;

    function handleMove(clientX) {
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      let nearest = activePts[0];
      let minDist = Infinity;
      for (const p of activePts) {
        const d = Math.abs(p.x - svgX);
        if (d < minDist) {
          minDist = d;
          nearest = p;
        }
      }
      if (!nearest) return;
      const e = nearest.entry;
      const dailyTarget = goal ? U.round1(U.getTargetWeightForDate(goal, e.date)) : null;
      const diffTarget = dailyTarget !== null ? U.round1(e.weight - dailyTarget) : null;

      crosshair.setAttribute('x1', nearest.x.toFixed(1));
      crosshair.setAttribute('x2', nearest.x.toFixed(1));
      crosshair.setAttribute('opacity', '0.55');
      hoverDot.setAttribute('cx', nearest.x.toFixed(1));
      hoverDot.setAttribute('cy', nearest.y.toFixed(1));
      hoverDot.setAttribute('opacity', '1');

      tooltip.innerHTML = `
        <div class="chart-tooltip-date">${U.escapeHtml(U.formatDateMedium(e.date))}</div>
        <div class="chart-tooltip-row"><span>Scale</span><strong class="tabular">${U.fmtWeight(e.weight)} ${U.escapeHtml(unit)}</strong></div>
        <div class="chart-tooltip-row"><span>7-day trend</span><span class="tabular">${U.fmtWeight(e.trend)} ${U.escapeHtml(unit)}</span></div>
        ${dailyTarget !== null ? `<div class="chart-tooltip-row"><span>Daily target</span><span class="tabular">${U.fmtWeight(dailyTarget)} (${U.fmtSigned(diffTarget)})</span></div>` : ''}
        ${e.note ? `<div class="chart-tooltip-note">${U.escapeHtml(e.note)}</div>` : ''}
      `;
      tooltip.classList.add('is-visible');

      const pxX = (nearest.x / W) * rect.width;
      const pxY = (nearest.y / H) * rect.height;
      const clampedX = Math.max(92, Math.min(rect.width - 92, pxX));
      tooltip.style.left = `${clampedX}px`;
      tooltip.style.top = `${Math.max(12, pxY - 14)}px`;
      if (pxY < 96) {
        tooltip.style.transform = 'translate(-50%, 16px)';
        tooltip.style.top = `${pxY + 8}px`;
      } else {
        tooltip.style.transform = 'translate(-50%, -100%)';
      }
    }

    function hide() {
      crosshair.setAttribute('opacity', '0');
      hoverDot.setAttribute('opacity', '0');
      tooltip.classList.remove('is-visible');
    }

    overlay.addEventListener('pointermove', (ev) => handleMove(ev.clientX));
    overlay.addEventListener('pointerdown', (ev) => handleMove(ev.clientX));
    overlay.addEventListener('pointerleave', hide);
  }

  /* ---- 2. Exercise Progression Line Chart ---- */
  function renderExerciseChart(container, points, { color = '#c85a32', unitLabel = 'lbs', metricLabel = 'Est. 1RM' }) {
    if (!container) return;
    if (!points || !points.length) {
      container.innerHTML = `<div class="empty-state" style="padding:36px 16px;"><span style="font-size:var(--text-sm);">Log at least one session with this exercise to view its progression.</span></div>`;
      return;
    }

    const W = 720;
    const H = 230;
    const pad = { top: 20, right: 24, bottom: 32, left: 56 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const vals = points.map(p => p.value);
    let minV = Math.min(...vals);
    let maxV = Math.max(...vals);
    if (maxV - minV < 1) {
      minV = Math.max(0, minV - 5);
      maxV += 5;
    } else {
      const m = (maxV - minV) * 0.18;
      minV = Math.max(0, minV - m);
      maxV += m;
    }
    const { lo, hi, ticks } = niceTicks(minV, maxV, 4);
    const gradId = `egrad_${Math.random().toString(36).slice(2, 7)}`;

    const pts = points.map((p, idx) => ({
      x: points.length === 1 ? pad.left + plotW / 2 : pad.left + (idx / (points.length - 1)) * plotW,
      y: pad.top + ((hi - p.value) / (hi - lo)) * plotH,
      data: p
    }));

    const linePath = monotonePath(pts);
    const areaPath = pts.length >= 2
      ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`
      : '';

    const labelStep = Math.max(1, Math.ceil(points.length / 6));

    container.innerHTML = `
      <div class="chart-shell">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Exercise progression chart">
          <defs>
            <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${color}" stop-opacity="0.18" />
              <stop offset="100%" stop-color="${color}" stop-opacity="0" />
            </linearGradient>
          </defs>
          ${ticks.map(t => {
            const y = pad.top + ((hi - t) / (hi - lo)) * plotH;
            const lbl = t >= 1000 ? `${(t / 1000).toFixed(1)}k` : (Number.isInteger(t) ? t : t.toFixed(1));
            return `
              <line x1="${pad.left}" x2="${pad.left + plotW}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#ebe1d2" stroke-width="1" />
              <text x="${pad.left - 10}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#8c7b6b" font-size="10.8" style="font-variant-numeric:tabular-nums;">${lbl}</text>
            `;
          }).join('')}

          ${areaPath ? `<path d="${areaPath}" fill="url(#${gradId})" />` : ''}
          ${pts.length >= 2 ? `<path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" />` : ''}

          ${pts.map(p => `
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#fffdf9" stroke="${color}" stroke-width="2.2" />
          `).join('')}

          ${pts.map((p, i) => {
            if (i !== 0 && i !== pts.length - 1 && i % labelStep !== 0) return '';
            return `<text x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}" fill="#8c7b6b" font-size="10.5">${U.escapeHtml(U.formatDateShort(p.data.date))}</text>`;
          }).join('')}

          <line class="ch-crosshair" x1="0" x2="0" y1="${pad.top}" y2="${pad.top + plotH}" stroke="${color}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0" />
          <circle class="ch-hover-dot" cx="0" cy="0" r="6.2" fill="${color}" stroke="#fffdf9" stroke-width="2.4" opacity="0" />
          <rect class="ch-overlay" x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" style="cursor:crosshair;" />
        </svg>
        <div class="chart-tooltip" role="tooltip"></div>
      </div>
    `;

    const shell = container.querySelector('.chart-shell');
    const svg = shell.querySelector('svg');
    const overlay = svg.querySelector('.ch-overlay');
    const crosshair = svg.querySelector('.ch-crosshair');
    const hoverDot = svg.querySelector('.ch-hover-dot');
    const tooltip = shell.querySelector('.chart-tooltip');

    function onMove(clientX) {
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * W;
      let nearest = pts[0];
      let best = Infinity;
      for (const p of pts) {
        const d = Math.abs(p.x - svgX);
        if (d < best) { best = d; nearest = p; }
      }
      if (!nearest) return;
      crosshair.setAttribute('x1', nearest.x.toFixed(1));
      crosshair.setAttribute('x2', nearest.x.toFixed(1));
      crosshair.setAttribute('opacity', '0.55');
      hoverDot.setAttribute('cx', nearest.x.toFixed(1));
      hoverDot.setAttribute('cy', nearest.y.toFixed(1));
      hoverDot.setAttribute('opacity', '1');

      const valText = Number.isInteger(nearest.data.value) ? nearest.data.value.toLocaleString() : nearest.data.value.toFixed(1);
      tooltip.innerHTML = `
        <div class="chart-tooltip-date">${U.escapeHtml(U.formatDateMedium(nearest.data.date))}</div>
        <div class="chart-tooltip-row"><span>${U.escapeHtml(metricLabel)}</span><strong class="tabular">${valText} ${U.escapeHtml(unitLabel)}</strong></div>
        ${nearest.data.detail ? `<div class="chart-tooltip-note" style="font-style:normal;">${U.escapeHtml(nearest.data.detail)}</div>` : ''}
      `;
      tooltip.classList.add('is-visible');
      const pxX = (nearest.x / W) * rect.width;
      const pxY = (nearest.y / H) * rect.height;
      tooltip.style.left = `${Math.max(90, Math.min(rect.width - 90, pxX))}px`;
      tooltip.style.top = `${Math.max(12, pxY - 12)}px`;
      tooltip.style.transform = pxY < 80 ? 'translate(-50%, 16px)' : 'translate(-50%, -100%)';
    }

    overlay.addEventListener('pointermove', e => onMove(e.clientX));
    overlay.addEventListener('pointerdown', e => onMove(e.clientX));
    overlay.addEventListener('pointerleave', () => {
      crosshair.setAttribute('opacity', '0');
      hoverDot.setAttribute('opacity', '0');
      tooltip.classList.remove('is-visible');
    });
  }

  /* ---- 3. Stacked Weekly Sets Bar Chart (PPL + Core/Cardio) ---- */
  function renderWeeklyBarsChart(container, weeks) {
    if (!container) return;
    const maxTotal = Math.max(12, ...weeks.map(w => w.total));
    const { hi, ticks } = niceTicks(0, maxTotal * 1.1, 3);

    const W = 540;
    const H = 205;
    const pad = { top: 16, right: 12, bottom: 30, left: 38 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const colW = plotW / weeks.length;
    const barW = Math.min(34, colW * 0.56);

    const splits = U.SPLIT_ORDER;

    container.innerHTML = `
      <div class="chart-shell">
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weekly working sets by split">
          ${ticks.map(t => {
            const y = pad.top + ((hi - t) / hi) * plotH;
            return `
              <line x1="${pad.left}" x2="${pad.left + plotW}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#ebe1d2" stroke-width="1" />
              <text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#8c7b6b" font-size="10.2" style="font-variant-numeric:tabular-nums;">${t}</text>
            `;
          }).join('')}

          ${weeks.map((wk, i) => {
            const cx = pad.left + colW * i + colW / 2;
            const bx = cx - barW / 2;
            let currentY = pad.top + plotH;
            const segs = [];
            const nonZeroSplits = splits.filter(sp => (wk.bySplit[sp] || 0) > 0);
            nonZeroSplits.forEach((sp, sIdx) => {
              const val = wk.bySplit[sp];
              const h = (val / hi) * plotH;
              currentY -= h;
              const isTop = sIdx === nonZeroSplits.length - 1;
              segs.push(`
                <rect x="${bx.toFixed(1)}" y="${currentY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, h).toFixed(1)}"
                  fill="${U.SPLIT_META[sp].color}" rx="${isTop ? 4 : 1}" opacity="0.92">
                  <title>${U.escapeHtml(wk.label)} · ${U.SPLIT_META[sp].name}: ${val} sets</title>
                </rect>
              `);
            });
            return `
              <g>
                ${wk.total === 0 ? `<rect x="${bx.toFixed(1)}" y="${(pad.top + plotH - 3).toFixed(1)}" width="${barW.toFixed(1)}" height="3" fill="#e6dccd" rx="1.5" />` : segs.join('')}
                ${wk.total > 0 ? `<text x="${cx.toFixed(1)}" y="${(currentY - 5).toFixed(1)}" text-anchor="middle" fill="#635345" font-size="9.8" font-weight="600">${wk.total}</text>` : ''}
                <text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#8c7b6b" font-size="10">${U.escapeHtml(wk.label)}</text>
              </g>
            `;
          }).join('')}
        </svg>
      </div>
    `;
  }

  /* ---- 4. Split Balance Donut ---- */
  function renderSplitDonut(container, counts) {
    if (!container) return;
    const total = U.SPLIT_ORDER.reduce((s, sp) => s + (counts[sp] || 0), 0);
    const size = 152;
    const r = 56;
    const stroke = 18;
    const circ = 2 * Math.PI * r;

    let offset = 0;
    const arcs = total > 0
      ? U.SPLIT_ORDER.map(sp => {
          const val = counts[sp] || 0;
          if (!val) return '';
          const frac = val / total;
          const dash = Math.max(0, frac * circ - (Object.values(counts).filter(Boolean).length > 1 ? 3 : 0));
          const el = `
            <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none"
              stroke="${U.SPLIT_META[sp].color}" stroke-width="${stroke}"
              stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}"
              stroke-dashoffset="${(-offset).toFixed(2)}"
              stroke-linecap="butt"
              transform="rotate(-90 ${size / 2} ${size / 2})" />
          `;
          offset += frac * circ;
          return el;
        }).join('')
      : `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#ebe1d2" stroke-width="${stroke}" />`;

    container.innerHTML = `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;" role="img" aria-label="Workout split distribution">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#f4ede2" stroke-width="${stroke}" />
        ${arcs}
        <text x="${size / 2}" y="${size / 2 - 2}" text-anchor="middle" fill="#2b2118"
          font-family="var(--font-display)" font-size="30" font-weight="450">${total}</text>
        <text x="${size / 2}" y="${size / 2 + 16}" text-anchor="middle" fill="#8c7b6b"
          font-size="10.5" font-weight="600" letter-spacing="0.06em">${total === 1 ? 'SESSION' : 'SESSIONS'}</text>
      </svg>
    `;
  }

  return {
    renderWeightChart,
    renderExerciseChart,
    renderWeeklyBarsChart,
    renderSplitDonut
  };
})();
