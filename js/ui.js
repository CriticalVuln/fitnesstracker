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

  return {
    toast,
    openModal,
    closeModal,
    confirmDialog,
    triggerDownload,
    splitBadgeHtml
  };
})();
