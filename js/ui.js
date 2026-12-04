/* ==========================================================================
   Cadence — Shared UI Helpers (Toasts, Modals, Downloads)
   ========================================================================== */

window.Cadence = window.Cadence || {};

window.Cadence.UI = (function () {
  const { escapeHtml } = window.Cadence.Utils;
  const Icons = window.Cadence.Icons;

  function toast(message, icon = 'check') {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.innerHTML = `
      <span style="width:16px;height:16px;color:#e89b6e;display:grid;place-items:center;">${Icons[icon] || Icons.check}</span>
      <span>${escapeHtml(message)}</span>
    `;
    region.appendChild(el);
    setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 220);
    }, 2700);
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
    document.body.style.overflow = '';
  }

  function openModal({ title, bodyHtml, footerHtml = '', onMount = null, maxWidth = 480 }) {
    const root = document.getElementById('modal-root');
    if (!root) return;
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
    document.body.style.overflow = 'hidden';

    const backdrop = root.querySelector('[data-modal-backdrop]');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-modal-close]')) {
        closeModal();
      }
    });

    const onKey = (e) => {
      if (e.key === 'Escape') {
        closeModal();
        window.removeEventListener('keydown', onKey);
      }
    };
    window.addEventListener('keydown', onKey);

    if (onMount) onMount(root.querySelector('.modal-card'), closeModal);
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
