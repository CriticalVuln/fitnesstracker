/* ==========================================================================
   Cadence — Shared UI Helpers (Toasts, Modals with Mobile Scroll Lock, Downloads)
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.UI = (function () {
  const { escapeHtml } = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;

  let lockedScrollY = 0;
  let isScrollLocked = false;
  let activeKeyHandler = null;
  let activeViewportHandler = null;

  function lockBodyScroll() {
    if (isScrollLocked) return;
    lockedScrollY = window.scrollY || window.pageYOffset || 0;
    document.documentElement.classList.add('is-modal-open');
    document.body.classList.add('is-modal-open');
    document.body.style.top = `-${lockedScrollY}px`;
    isScrollLocked = true;
  }

  function unlockBodyScroll() {
    if (!isScrollLocked) return;
    document.documentElement.classList.remove('is-modal-open');
    document.body.classList.remove('is-modal-open');
    document.body.style.top = '';
    isScrollLocked = false;
    window.scrollTo({ top: lockedScrollY, behavior: 'instant' });
  }

  function toast(message, icon = 'check') {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.innerHTML = `
      <span style="width:16px;height:16px;color:#e89b6e;display:grid;place-items:center;flex-shrink:0;">${Icons[icon] || Icons.check}</span>
      <span>${escapeHtml(message)}</span>
    `;
    region.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 220);
    }, 2700);
  }

  function closeModal() {
    if (activeKeyHandler) {
      window.removeEventListener('keydown', activeKeyHandler);
      activeKeyHandler = null;
    }
    if (activeViewportHandler && window.visualViewport) {
      window.visualViewport.removeEventListener('resize', activeViewportHandler);
      window.visualViewport.removeEventListener('scroll', activeViewportHandler);
      activeViewportHandler = null;
    }
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
    unlockBodyScroll();
  }

  function openModal({ title, bodyHtml, footerHtml = '', onMount = null, maxWidth = 480 }) {
    const root = document.getElementById('modal-root');
    if (!root) return;

    if (activeKeyHandler) {
      window.removeEventListener('keydown', activeKeyHandler);
      activeKeyHandler = null;
    }
    if (activeViewportHandler && window.visualViewport) {
      window.visualViewport.removeEventListener('resize', activeViewportHandler);
      activeViewportHandler = null;
    }

    root.innerHTML = `
      <div class="modal-backdrop" data-modal-backdrop>
        <div class="modal-card" style="max-width:${maxWidth}px" role="dialog" aria-modal="true" aria-labelledby="modal-title-el">
          <div class="modal-head">
            <h3 class="modal-title" id="modal-title-el">${escapeHtml(title)}</h3>
            <button type="button" class="btn-icon" data-modal-close aria-label="Close dialog">${Icons.x}</button>
          </div>
          <div class="modal-body">${bodyHtml}</div>
          ${footerHtml ? `<div class="modal-foot">${footerHtml}</div>` : ''}
        </div>
      </div>
    `;
    lockBodyScroll();

    const backdrop = root.querySelector('[data-modal-backdrop]');
    const card = root.querySelector('.modal-card');

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-modal-close]')) {
        closeModal();
      }
    });

    // Prevent iOS Safari / mobile browsers from scrolling the page behind the backdrop
    backdrop.addEventListener('touchmove', (e) => {
      if (!e.target.closest('.modal-body')) {
        e.preventDefault();
      }
    }, { passive: false });

    // Adapt modal height cleanly when the mobile virtual keyboard appears
    if (window.visualViewport) {
      const syncViewport = () => {
        const vh = window.visualViewport.height;
        const top = window.visualViewport.offsetTop || 0;
        if (vh && card) {
          backdrop.style.top = `${top}px`;
          backdrop.style.bottom = 'auto';
          backdrop.style.height = `${vh}px`;
          card.style.maxHeight = `${Math.max(240, Math.round(vh - 24))}px`;
        }
      };
      syncViewport();
      activeViewportHandler = syncViewport;
      window.visualViewport.addEventListener('resize', syncViewport);
      window.visualViewport.addEventListener('scroll', syncViewport);
    }

    activeKeyHandler = (e) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', activeKeyHandler);

    if (onMount) onMount(card, closeModal);
  }

  function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, onConfirm }) {
    openModal({
      title,
      bodyHtml: `<p style="color:var(--ink-secondary);font-size:var(--text-sm);line-height:1.6;">${escapeHtml(message)}</p>`,
      footerHtml: `
        <button type="button" class="btn btn-secondary" data-modal-close>Cancel</button>
        <button type="button" class="btn ${danger ? 'btn-danger-soft' : 'btn-primary'}" data-modal-confirm>${escapeHtml(confirmLabel)}</button>
      `,
      onMount(card, close) {
        const btn = card.querySelector('[data-modal-confirm]');
        btn.focus();
        btn.addEventListener('click', () => {
          close();
          if (onConfirm) onConfirm();
        });
      }
    });
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function splitBadgeHtml(split, extraClass = '') {
    const meta = window.Cadence.Utils.SPLIT_META[split] || window.Cadence.Utils.SPLIT_META.push;
    return `<span class="badge split-badge-${meta.id} ${extraClass}"><span class="badge-dot"></span>${escapeHtml(meta.name)}</span>`;
  }

  /* ---- Persistent Widget Layout Order ---- */
  const LAYOUT_ORDER_KEY = 'cadence_widget_order_v1';

  function readAllWidgetOrders() {
    try {
      const raw = window.localStorage.getItem(LAYOUT_ORDER_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function getWidgetOrder(pageKey, defaultIds) {
    const all = readAllWidgetOrders();
    const saved = Array.isArray(all[pageKey]) ? all[pageKey] : null;
    if (!saved || !saved.length) return [...defaultIds];
    const validSet = new Set(defaultIds);
    const out = [];
    for (const id of saved) {
      if (validSet.has(id) && !out.includes(id)) out.push(id);
    }
    for (const id of defaultIds) {
      if (!out.includes(id)) out.push(id);
    }
    return out;
  }

  function saveWidgetOrder(pageKey, orderedIds) {
    try {
      const all = readAllWidgetOrders();
      all[pageKey] = orderedIds;
      window.localStorage.setItem(LAYOUT_ORDER_KEY, JSON.stringify(all));
    } catch (_) {}
  }

  function hasCustomWidgetOrder() {
    const all = readAllWidgetOrders();
    return Object.keys(all).length > 0;
  }

  function resetWidgetOrders() {
    try {
      window.localStorage.removeItem(LAYOUT_ORDER_KEY);
    } catch (_) {}
  }

  function applyWidgetOrder(container, pageKey, defaultIds) {
    if (!container) return;
    const order = getWidgetOrder(pageKey, defaultIds);
    const byId = new Map();
    for (const child of Array.from(container.children)) {
      const id = child.getAttribute('data-widget-id');
      if (id) byId.set(id, child);
    }
    for (const id of order) {
      const el = byId.get(id);
      if (el) container.appendChild(el);
    }
  }

  /* ---- Tactile Hold-to-Drag Reorder (Left Mouse & Touch Finger) ---- */
  const INTERACTIVE_SEL = 'input, textarea, select, button, a, label, [contenteditable], .chart-shell, [data-no-drag]';

  function enableHoldReorder(container, {
    itemSelector,
    handleSelector = '[data-drag-handle]',
    holdMs = 260,
    handleHoldMs = 90,
    moveCancelPx = 9,
    onReorder
  }) {
    if (!container || !itemSelector || typeof onReorder !== 'function') return () => {};

    let holdTimer = null;
    let pressTimer = null;
    let dragging = false;
    let activePointerId = null;
    let dragItem = null;
    let placeholder = null;
    let startIndex = -1;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let offsetY = 0;
    let baseLeft = 0;
    let autoScrollRaf = null;

    function getDirectItems() {
      return Array.from(container.children).filter(
        el => el !== placeholder && el.matches && el.matches(itemSelector)
      );
    }

    function cancelPending() {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
      if (dragItem && !dragging) {
        dragItem.classList.remove('is-drag-pressing');
      }
      if (!dragging) {
        activePointerId = null;
        dragItem = null;
      }
    }

    function preventTouchScroll(ev) {
      if (dragging && ev.cancelable) ev.preventDefault();
    }

    function updatePositionAndSwap() {
      if (!dragging || !dragItem || !placeholder) return;
      const top = lastY - offsetY;
      const dx = Math.max(-10, Math.min(10, (lastX - startX) * 0.08));
      dragItem.style.top = `${top}px`;
      dragItem.style.left = `${baseLeft + dx}px`;

      const siblings = Array.from(container.children).filter(
        el => el !== dragItem && el !== placeholder && el.matches && el.matches(itemSelector)
      );
      if (!siblings.length) return;

      let inserted = false;
      for (const sib of siblings) {
        const r = sib.getBoundingClientRect();
        const mid = r.top + r.height / 2;
        if (lastY < mid) {
          if (placeholder.nextElementSibling !== sib) {
            container.insertBefore(placeholder, sib);
          }
          inserted = true;
          break;
        }
      }
      if (!inserted) {
        const lastSib = siblings[siblings.length - 1];
        if (lastSib.nextElementSibling !== placeholder) {
          container.insertBefore(placeholder, lastSib.nextElementSibling);
        }
      }
    }

    function stepAutoScroll() {
      if (!dragging) {
        autoScrollRaf = null;
        return;
      }
      const edge = 76;
      const vh = window.innerHeight || 800;
      let delta = 0;
      if (lastY < edge) {
        delta = -Math.ceil(((edge - lastY) / edge) * 12);
      } else if (lastY > vh - edge) {
        delta = Math.ceil(((lastY - (vh - edge)) / edge) * 12);
      }
      if (delta !== 0) {
        window.scrollBy(0, delta);
        updatePositionAndSwap();
      }
      autoScrollRaf = window.requestAnimationFrame(stepAutoScroll);
    }

    function startDrag() {
      if (!dragItem || dragging) return;
      const items = getDirectItems();
      startIndex = items.indexOf(dragItem);
      if (startIndex < 0 || items.length < 2) {
        cancelPending();
        return;
      }

      dragging = true;
      dragItem.classList.remove('is-drag-pressing');

      if (navigator.vibrate) {
        try { navigator.vibrate(14); } catch (_) {}
      }
      try {
        const sel = window.getSelection();
        if (sel && sel.removeAllRanges) sel.removeAllRanges();
      } catch (_) {}

      const rect = dragItem.getBoundingClientRect();
      const cs = window.getComputedStyle(dragItem);
      baseLeft = rect.left;
      offsetY = lastY - rect.top;

      placeholder = document.createElement('div');
      placeholder.className = 'drag-placeholder';
      placeholder.style.height = `${Math.max(44, Math.round(rect.height))}px`;
      placeholder.style.borderRadius = cs.borderRadius || '16px';
      container.insertBefore(placeholder, dragItem);

      dragItem.style.position = 'fixed';
      dragItem.style.left = `${rect.left}px`;
      dragItem.style.top = `${rect.top}px`;
      dragItem.style.width = `${rect.width}px`;
      dragItem.style.margin = '0';
      dragItem.style.zIndex = '120';
      dragItem.style.pointerEvents = 'none';
      dragItem.classList.add('is-dragging');
      document.body.classList.add('is-reordering-active');

      window.addEventListener('touchmove', preventTouchScroll, { passive: false });
      updatePositionAndSwap();
      autoScrollRaf = window.requestAnimationFrame(stepAutoScroll);
    }

    function finishDrag(cancelled) {
      if (!dragging) {
        cancelPending();
        return;
      }
      if (autoScrollRaf) {
        window.cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
      window.removeEventListener('touchmove', preventTouchScroll);
      document.body.classList.remove('is-reordering-active');

      const orderedSlots = Array.from(container.children).filter(
        el => el === placeholder || (el !== dragItem && el.matches && el.matches(itemSelector))
      );
      const targetIndex = orderedSlots.indexOf(placeholder);
      const movedItem = dragItem;
      const fromIdx = startIndex;

      if (placeholder && placeholder.parentNode === container) {
        container.insertBefore(movedItem, placeholder);
        placeholder.remove();
      }

      movedItem.style.position = '';
      movedItem.style.left = '';
      movedItem.style.top = '';
      movedItem.style.width = '';
      movedItem.style.margin = '';
      movedItem.style.zIndex = '';
      movedItem.style.pointerEvents = '';
      movedItem.classList.remove('is-dragging', 'is-drag-pressing');

      dragging = false;
      activePointerId = null;
      dragItem = null;
      placeholder = null;
      startIndex = -1;

      // Suppress any synthetic trailing click after dropping
      const blockClick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      window.addEventListener('click', blockClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', blockClick, { capture: true }), 260);

      if (!cancelled && targetIndex >= 0 && fromIdx >= 0 && targetIndex !== fromIdx) {
        const orderedIds = getDirectItems()
          .map(el => el.getAttribute('data-widget-id'))
          .filter(Boolean);
        onReorder(fromIdx, targetIndex, orderedIds);
      }
    }

    function onPointerDown(e) {
      if (dragging || activePointerId !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const targetItem = e.target.closest(itemSelector);
      if (!targetItem || targetItem.parentElement !== container) return;

      // Don't steal drag events belonging to a nested reorderable list inside this widget
      const nestedZone = e.target.closest('[data-drag-nested]');
      if (nestedZone && targetItem.contains(nestedZone) && nestedZone !== container) return;

      const onHandle = Boolean(handleSelector && e.target.closest(handleSelector));
      if (!onHandle && e.target.closest(INTERACTIVE_SEL)) return;

      // Require at least 2 items to reorder
      if (getDirectItems().length < 2) return;

      activePointerId = e.pointerId;
      dragItem = targetItem;
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;

      const waitMs = onHandle ? handleHoldMs : holdMs;
      pressTimer = setTimeout(() => {
        if (dragItem && !dragging) dragItem.classList.add('is-drag-pressing');
      }, Math.min(75, Math.floor(waitMs * 0.4)));

      holdTimer = setTimeout(() => {
        holdTimer = null;
        startDrag();
      }, waitMs);
    }

    function cleanup() {
      finishDrag(true);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    }

    function onPointerMove(e) {
      if (!container.isConnected) { cleanup(); return; }
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!dragging) {
        const dist = Math.hypot(lastX - startX, lastY - startY);
        if (dist > moveCancelPx) {
          cancelPending();
        }
        return;
      }
      updatePositionAndSwap();
    }

    function onPointerUp(e) {
      if (!container.isConnected) { cleanup(); return; }
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      finishDrag(false);
    }

    function onPointerCancel(e) {
      if (!container.isConnected) { cleanup(); return; }
      if (activePointerId === null || e.pointerId !== activePointerId) return;
      finishDrag(true);
    }

    function onContextMenu(e) {
      if (dragging || (activePointerId !== null && dragItem && dragItem.classList.contains('is-drag-pressing'))) {
        e.preventDefault();
      }
    }

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);

    return cleanup;
  }

  return {
    toast,
    openModal,
    closeModal,
    confirmDialog,
    triggerDownload,
    splitBadgeHtml,
    getWidgetOrder,
    saveWidgetOrder,
    hasCustomWidgetOrder,
    resetWidgetOrders,
    applyWidgetOrder,
    enableHoldReorder
  };
})();
