/**
 * js/core/alert-card.js
 * یونیورسل اور خود مختار الرٹ کارڈ (error | warning | success | info)
 * - تمام صورتیں: سادہ اطلاع، قبول و رد (Confirm/Cancel)، روکنے والا (Blocking) الرٹ
 * - بائیں جانب SVG کلوز بٹن، Capture Phase میں Esc، اور فوکس کی بحالی
 * - فلوٹنگ ٹوسٹ (بیک اپ کے طور پر) اور ان پٹ شیک (shakeAndFocus)
 */
(function () {
  'use strict';

  const STYLE_ID = 'zij-alert-card-style';
  const MODAL_ID = 'zijAlertModal';
  const TOAST_ID = 'almanacToastHost';

  let activeCallbacks = { onConfirm: null, onCancel: null, onClose: null };
  let activeResolver = null;
  let lastFocusedEl = null;
  let toastTimer = null;

  const ALERT_TYPES = {
    error: {
      defaultTitle: 'خطا',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`
    },
    warning: {
      defaultTitle: 'تنبیہ',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`
    },
    success: {
      defaultTitle: 'کامیابی',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`
    },
    info: {
      defaultTitle: 'اطلاع',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`
    }
  };

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      /* ===== الرٹ کارڈ بیک ڈراپ ===== */
      .zij-alert-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.58);
        backdrop-filter: blur(3px);
        -webkit-backdrop-filter: blur(3px);
        z-index: 310;
        display: grid;
        place-items: center;
        padding: 16px;
        opacity: 0;
        visibility: hidden;
        transition: opacity 0.18s ease, visibility 0.18s ease;
      }

      .zij-alert-backdrop.open {
        opacity: 1;
        visibility: visible;
      }

      .zij-alert-card {
        --ac-surface: var(--bg-surface, #ffffff);
        --ac-item-bg: var(--bg-input, #f8fafc);
        --ac-text: var(--text-primary, #0f172a);
        --ac-item-border: var(--border-color, #dbe3ee);
        --ac-shadow: var(--shadow-modal, 0 16px 36px rgba(15, 23, 42, 0.28));

        --ac-accent: #2563eb;
        --ac-title: #1d4ed8;
        --ac-soft: rgba(37, 99, 235, 0.11);
        --ac-border: rgba(37, 99, 235, 0.34);

        width: 100%;
        max-width: 360px;
        background: var(--ac-surface);
        color: var(--ac-text);
        font-family: var(--font-urdu, system-ui, -apple-system, sans-serif);
        border: 1.5px solid var(--ac-border);
        border-radius: 18px;
        box-shadow: var(--ac-shadow);
        overflow: hidden;
        transform: scale(0.94) translateY(10px);
        transition: transform 0.2s cubic-bezier(0.2, 0, 0, 1);
      }

      .zij-alert-card[data-alert-type="error"] {
        --ac-accent: #dc2626;
        --ac-title: #b91c1c;
        --ac-soft: rgba(220, 38, 38, 0.11);
        --ac-border: rgba(220, 38, 38, 0.34);
      }

      .zij-alert-card[data-alert-type="warning"] {
        --ac-accent: #d97706;
        --ac-title: #b45309;
        --ac-soft: rgba(217, 119, 6, 0.12);
        --ac-border: rgba(217, 119, 6, 0.36);
      }

      .zij-alert-card[data-alert-type="success"] {
        --ac-accent: #059669;
        --ac-title: #047857;
        --ac-soft: rgba(5, 150, 105, 0.11);
        --ac-border: rgba(5, 150, 105, 0.34);
      }

      .zij-alert-card[data-alert-type="info"] {
        --ac-accent: #2563eb;
        --ac-title: #1d4ed8;
        --ac-soft: rgba(37, 99, 235, 0.11);
        --ac-border: rgba(37, 99, 235, 0.34);
      }

      [data-theme="dark"] .zij-alert-card {
        --ac-surface: var(--bg-surface, #131c2e);
        --ac-item-bg: var(--bg-input, #0b1120);
        --ac-text: var(--text-primary, #f8fafc);
        --ac-item-border: var(--border-color, #243044);
        --ac-shadow: var(--shadow-modal, 0 18px 40px rgba(0, 0, 0, 0.6));
      }

      [data-theme="dark"] .zij-alert-card[data-alert-type="error"] {
        --ac-accent: #dc2626;
        --ac-title: #f87171;
        --ac-soft: rgba(248, 113, 113, 0.16);
        --ac-border: rgba(248, 113, 113, 0.42);
      }

      [data-theme="dark"] .zij-alert-card[data-alert-type="warning"] {
        --ac-accent: #d97706;
        --ac-title: #fbbf24;
        --ac-soft: rgba(251, 191, 36, 0.16);
        --ac-border: rgba(251, 191, 36, 0.42);
      }

      [data-theme="dark"] .zij-alert-card[data-alert-type="success"] {
        --ac-accent: #059669;
        --ac-title: #34d399;
        --ac-soft: rgba(52, 211, 153, 0.16);
        --ac-border: rgba(52, 211, 153, 0.42);
      }

      [data-theme="dark"] .zij-alert-card[data-alert-type="info"] {
        --ac-accent: #2563eb;
        --ac-title: #60a5fa;
        --ac-soft: rgba(96, 165, 250, 0.18);
        --ac-border: rgba(96, 165, 250, 0.44);
      }

      .zij-alert-backdrop.open .zij-alert-card {
        transform: scale(1) translateY(0);
      }

      .zij-alert-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 11px 14px;
        background: var(--ac-soft);
        border-bottom: 1px solid var(--ac-border);
      }

      .zij-alert-title-wrap {
        display: flex;
        align-items: center;
        gap: 8px;
        color: var(--ac-title);
        font-size: 0.96rem;
        font-weight: 700;
        min-width: 0;
      }

      .zij-alert-icon {
        width: 28px;
        height: 28px;
        border-radius: 9px;
        background: var(--ac-accent);
        color: #ffffff;
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .zij-alert-close {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--ac-title);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
      }

      .zij-alert-close:hover {
        background: var(--ac-soft);
        border-color: var(--ac-border);
      }

      .zij-alert-close:active {
        transform: scale(0.92);
      }

      .zij-alert-body {
        padding: 14px;
        max-height: 55dvh;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .zij-alert-list {
        margin: 0;
        padding: 0;
        list-style: none;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .zij-alert-list li {
        padding: 8px 12px;
        border-radius: 10px;
        background: var(--ac-item-bg);
        border: 1px solid var(--ac-item-border);
        border-inline-start: 3px solid var(--ac-title);
        font-size: 0.87rem;
        font-weight: 600;
        color: var(--ac-text);
        line-height: 1.58;
        white-space: pre-line;
      }

      .zij-alert-footer {
        padding: 0 14px 14px;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .zij-alert-btn {
        flex: 1 1 0;
        height: 40px;
        border-radius: 11px;
        font-family: var(--font-urdu, system-ui, -apple-system, sans-serif);
        font-size: 0.9rem;
        font-weight: 700;
        cursor: pointer;
        transition: filter 0.15s ease, background-color 0.15s ease, transform 0.1s ease;
      }

      .zij-alert-btn:active {
        transform: scale(0.98);
      }

      .zij-alert-ok-btn {
        border: none;
        background: var(--ac-accent);
        color: #ffffff;
      }

      .zij-alert-ok-btn:hover {
        filter: brightness(1.08);
      }

      .zij-alert-cancel-btn {
        border: 1.3px solid var(--ac-item-border);
        background: var(--ac-item-bg);
        color: var(--ac-text);
      }

      .zij-alert-cancel-btn:hover {
        border-color: var(--ac-border);
        background: var(--ac-soft);
      }

      /* ===== فلوٹنگ ٹوسٹ پٹی ===== */
      .alm-toast {
        position: fixed;
        left: 50%;
        bottom: 18px;
        transform: translateX(-50%) translateY(16px);
        max-width: min(92vw, 420px);
        padding: 8px 14px;
        border-radius: 12px;
        border: 1.4px solid rgba(217, 119, 6, 0.52);
        background: #fef3c7;
        color: #78350f;
        font-family: var(--font-urdu, system-ui, sans-serif);
        font-size: 0.82rem;
        font-weight: 700;
        line-height: 1.5;
        text-align: center;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.22);
        z-index: 330;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.18s ease, transform 0.18s ease;
      }

      .alm-toast.show {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }

      .alm-toast.type-success {
        background: #d1fae5;
        border-color: rgba(5, 150, 105, 0.5);
        color: #065f46;
      }

      .alm-toast.type-error {
        background: #fee2e2;
        border-color: rgba(220, 38, 38, 0.5);
        color: #991b1b;
      }

      .alm-toast.type-info {
        background: #dbeafe;
        border-color: rgba(37, 99, 235, 0.5);
        color: #1e3a8a;
      }

      [data-theme="dark"] .alm-toast {
        background: #422006;
        border-color: rgba(250, 204, 21, 0.55);
        color: #fef08a;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
      }

      [data-theme="dark"] .alm-toast.type-success {
        background: #064e3b;
        border-color: rgba(52, 211, 153, 0.55);
        color: #a7f3d0;
      }

      [data-theme="dark"] .alm-toast.type-error {
        background: #450a0a;
        border-color: rgba(248, 113, 113, 0.55);
        color: #fecaca;
      }

      [data-theme="dark"] .alm-toast.type-info {
        background: #172554;
        border-color: rgba(96, 165, 250, 0.55);
        color: #bfdbfe;
      }

      /* ===== غلط ان پٹ پر پیلی/سرخ بارڈر شیک ===== */
      .alm-input-shake {
        animation: almBorderShake 0.45s ease;
        border-color: #dc2626 !important;
        box-shadow: 0 0 0 2.5px rgba(234, 179, 8, 0.45) !important;
      }

      @keyframes almBorderShake {
        0%, 100% { transform: translateX(0); }
        20% { transform: translateX(-5px); border-color: #eab308; }
        40% { transform: translateX(5px); border-color: #dc2626; }
        60% { transform: translateX(-4px); border-color: #eab308; }
        80% { transform: translateX(4px); border-color: #dc2626; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureModal() {
    let backdrop = document.getElementById(MODAL_ID);
    if (backdrop) return backdrop;

    injectStyles();

    backdrop = document.createElement('div');
    backdrop.id = MODAL_ID;
    backdrop.className = 'zij-alert-backdrop';
    backdrop.setAttribute('role', 'alertdialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'zijAlertTitleText');

    backdrop.innerHTML = `
      <div class="zij-alert-card" id="zijAlertCard" data-alert-type="info">
        <div class="zij-alert-header">
          <div class="zij-alert-title-wrap">
            <span class="zij-alert-icon" id="zijAlertIcon" aria-hidden="true"></span>
            <span id="zijAlertTitleText"></span>
          </div>
          <button type="button" class="zij-alert-close" id="zijAlertCloseBtn" aria-label="بند کریں">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div class="zij-alert-body">
          <ul class="zij-alert-list" id="zijAlertList"></ul>
        </div>
        <div class="zij-alert-footer" id="zijAlertFooter">
          <button type="button" class="zij-alert-btn zij-alert-ok-btn" id="zijAlertOkBtn">ٹھیک ہے</button>
          <button type="button" class="zij-alert-btn zij-alert-cancel-btn" id="zijAlertCancelBtn" style="display:none;">رد کریں</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && backdrop.dataset.closeOnBackdrop !== 'false') {
        closeAlertCard('cancel');
      }
    });

    backdrop.querySelector('#zijAlertCloseBtn').addEventListener('click', () => closeAlertCard('cancel'));
    backdrop.querySelector('#zijAlertCancelBtn').addEventListener('click', () => closeAlertCard('cancel'));
    backdrop.querySelector('#zijAlertOkBtn').addEventListener('click', () => closeAlertCard('confirm'));

    // Capture Phase میں Esc پکڑنا تاکہ نیچے موجود پاپ اپ یا ڈراور بند نہ ہوں
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !backdrop.classList.contains('open')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (backdrop.dataset.closeOnEsc !== 'false') {
        closeAlertCard('cancel');
      }
    }, true);

    document.body.appendChild(backdrop);
    return backdrop;
  }

  function closeAlertCard(action = 'cancel') {
    const backdrop = document.getElementById(MODAL_ID);
    if (!backdrop || !backdrop.classList.contains('open')) return;
    backdrop.classList.remove('open');

    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      try {
        lastFocusedEl.focus({ preventScroll: true });
      } catch (e) {}
    }
    lastFocusedEl = null;

    const cbs = activeCallbacks;
    const resolve = activeResolver;
    activeCallbacks = { onConfirm: null, onCancel: null, onClose: null };
    activeResolver = null;

    const isConfirmed = action === 'confirm';
    if (isConfirmed && typeof cbs.onConfirm === 'function') cbs.onConfirm();
    if (!isConfirmed && typeof cbs.onCancel === 'function') cbs.onCancel();
    if (typeof cbs.onClose === 'function') cbs.onClose(action);
    if (typeof resolve === 'function') resolve(isConfirmed);
  }

  function showAlertCard(config) {
    const opts = (typeof config === 'string' || Array.isArray(config))
      ? { message: config }
      : (config || {});

    const typeKey = Object.prototype.hasOwnProperty.call(ALERT_TYPES, opts.type) ? opts.type : 'info';
    const preset = ALERT_TYPES[typeKey];
    const rawMsg = opts.message !== undefined ? opts.message : opts.messages;
    const items = (Array.isArray(rawMsg) ? rawMsg : [rawMsg])
      .map((m) => (m === null || m === undefined ? '' : String(m).trim()))
      .filter(Boolean);

    if (items.length === 0) return Promise.resolve(false);

    const backdrop = ensureModal();
    const card = backdrop.querySelector('#zijAlertCard');
    const iconEl = backdrop.querySelector('#zijAlertIcon');
    const titleEl = backdrop.querySelector('#zijAlertTitleText');
    const closeBtn = backdrop.querySelector('#zijAlertCloseBtn');
    const listEl = backdrop.querySelector('#zijAlertList');
    const footerEl = backdrop.querySelector('#zijAlertFooter');
    const okBtn = backdrop.querySelector('#zijAlertOkBtn');
    const cancelBtn = backdrop.querySelector('#zijAlertCancelBtn');

    if (!backdrop.classList.contains('open')) {
      lastFocusedEl = document.activeElement;
    }

    const isBlocking = opts.blocking === true;
    const showClose = opts.showClose !== undefined ? opts.showClose : !isBlocking;
    const closeOnBackdrop = opts.closeOnBackdrop !== undefined ? opts.closeOnBackdrop : !isBlocking;
    const closeOnEsc = opts.closeOnEsc !== undefined ? opts.closeOnEsc : !isBlocking;

    card.dataset.alertType = typeKey;
    iconEl.innerHTML = preset.icon;
    titleEl.textContent = opts.title || preset.defaultTitle;
    closeBtn.style.display = showClose ? 'grid' : 'none';
    backdrop.dataset.closeOnBackdrop = closeOnBackdrop ? 'true' : 'false';
    backdrop.dataset.closeOnEsc = closeOnEsc ? 'true' : 'false';

    listEl.innerHTML = '';
    items.forEach((msg) => {
      const li = document.createElement('li');
      li.textContent = msg;
      listEl.appendChild(li);
    });

    const okLabel = opts.confirmText !== undefined ? opts.confirmText : opts.okText;
    const hasCancel = Boolean(opts.cancelText);

    if (okLabel === null && !hasCancel) {
      footerEl.style.display = 'none';
    } else {
      footerEl.style.display = 'flex';
      if (okLabel === null) {
        okBtn.style.display = 'none';
      } else {
        okBtn.style.display = 'inline-block';
        okBtn.textContent = okLabel || (hasCancel ? 'قبول کریں' : 'ٹھیک ہے');
      }

      if (hasCancel) {
        cancelBtn.style.display = 'inline-block';
        cancelBtn.textContent = opts.cancelText;
      } else {
        cancelBtn.style.display = 'none';
      }
    }

    activeCallbacks = {
      onConfirm: typeof opts.onConfirm === 'function' ? opts.onConfirm : null,
      onCancel: typeof opts.onCancel === 'function' ? opts.onCancel : null,
      onClose: typeof opts.onClose === 'function' ? opts.onClose : null
    };

    backdrop.classList.add('open');
    if (navigator.vibrate) navigator.vibrate(25);
    if (okLabel !== null) {
      setTimeout(() => okBtn.focus(), 50);
    }

    return new Promise((resolve) => {
      activeResolver = resolve;
    });
  }

  function showConfirmCard(config) {
    const opts = typeof config === 'string' ? { message: config } : (config || {});
    return showAlertCard({
      type: opts.type || 'warning',
      title: opts.title || 'تصدیق',
      confirmText: opts.confirmText || opts.okText || 'قبول کریں',
      cancelText: opts.cancelText || 'رد کریں',
      blocking: opts.blocking !== undefined ? opts.blocking : false,
      ...opts
    });
  }

  // ================= ٹوسٹ اور شیک ویلیڈیشن =================
  function ensureToastEl() {
    injectStyles();
    let el = document.getElementById(TOAST_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = TOAST_ID;
      el.className = 'alm-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    return el;
  }

  function showToast(message, type = 'warning', duration = 2200) {
    if (!message) return;
    const el = ensureToastEl();
    el.textContent = String(message);
    el.className = `alm-toast type-${type}`;
    void el.offsetWidth;
    el.classList.add('show');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, Math.max(900, Number(duration) || 2200));
  }

  function fallbackYellowToast(message, duration = 2200) {
    showToast(message, 'warning', duration);
  }

  function fallbackCardToast(message, type = 'warning', duration = 2200) {
    showToast(message, type, duration);
  }

  function shakeAndFocus(el, message) {
    injectStyles();
    if (el) {
      const target = el.closest('.zij-field-strip') || el;
      target.classList.remove('alm-input-shake');
      void target.offsetWidth;
      target.classList.add('alm-input-shake');
      setTimeout(() => target.classList.remove('alm-input-shake'), 650);
      if (typeof el.focus === 'function') {
        el.focus();
        if (typeof el.select === 'function') el.select();
      }
    }
    if (message) showToast(message, 'error', 2600);
  }

  window.showAlertCard = showAlertCard;
  window.showConfirmCard = showConfirmCard;
  window.closeAlertCard = closeAlertCard;
  window.shakeAndFocus = shakeAndFocus;

  // index.html کے اپنے ٹوسٹ فنکشنز کو اوور رائٹ نہ کریں؛ صرف نہ ہونے کی صورت میں بیک اپ دیں
  if (typeof window.showYellowToast !== 'function') {
    window.showYellowToast = fallbackYellowToast;
  }
  if (typeof window.showCardToast !== 'function') {
    window.showCardToast = fallbackCardToast;
  }

  window.AlmanacAlert = {
    showCard: showAlertCard,
    confirm: showConfirmCard,
    closeCard: closeAlertCard,
    toast: showToast,
    yellowToast: window.showYellowToast,
    shakeAndFocus
  };
})();
