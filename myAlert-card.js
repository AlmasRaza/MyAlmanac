/**
 * myAlert-card.js
 * یونیورسل اور خود مختار الرٹ کارڈ (error | warning | success | info)
 * لائٹ / ڈارک موڈ، RTL / LTR اور ذیلی پاپ اپس کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const MODAL_ID = 'zijAlertModal';
  let onCloseCallback = null;
  let lastFocusedEl = null;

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
    if (document.getElementById('zij-alert-card-style')) return;
    const style = document.createElement('style');
    style.id = 'zij-alert-card-style';
    style.textContent = `
      .zij-alert-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.58);
        backdrop-filter: blur(3px);
        -webkit-backdrop-filter: blur(3px);
        z-index: 300;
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
        max-width: 350px;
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
        border: none;
        background: transparent;
        color: var(--ac-title);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 0.15s ease;
      }

      .zij-alert-close:hover {
        background: var(--ac-soft);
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
        font-size: 0.88rem;
        font-weight: 600;
        color: var(--ac-text);
        line-height: 1.5;
        white-space: pre-line;
      }

      .zij-alert-footer {
        padding: 0 14px 14px;
      }

      .zij-alert-ok-btn {
        width: 100%;
        height: 40px;
        border: none;
        border-radius: 11px;
        background: var(--ac-accent);
        color: #ffffff;
        font-family: var(--font-urdu, system-ui, -apple-system, sans-serif);
        font-size: 0.92rem;
        font-weight: 700;
        cursor: pointer;
        transition: filter 0.15s ease, transform 0.1s ease;
      }

      .zij-alert-ok-btn:hover {
        filter: brightness(1.08);
      }

      .zij-alert-ok-btn:active {
        transform: scale(0.98);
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
          <button type="button" class="zij-alert-ok-btn" id="zijAlertOkBtn">ٹھیک ہے</button>
        </div>
      </div>
    `;

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop && backdrop.dataset.closeOnBackdrop !== 'false') {
        closeAlertCard();
      }
    });

    backdrop.querySelector('#zijAlertCloseBtn').addEventListener('click', closeAlertCard);
    backdrop.querySelector('#zijAlertOkBtn').addEventListener('click', closeAlertCard);

    // Capture Phase میں Esc پکڑنا تاکہ نیچے موجود دوسرے پاپ اپ یا مینو بند نہ ہوں
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !backdrop.classList.contains('open')) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (backdrop.dataset.closeOnEsc !== 'false') {
        closeAlertCard();
      }
    }, true);

    document.body.appendChild(backdrop);
    return backdrop;
  }

  function closeAlertCard() {
    const backdrop = document.getElementById(MODAL_ID);
    if (!backdrop || !backdrop.classList.contains('open')) return;
    backdrop.classList.remove('open');

    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      try {
        lastFocusedEl.focus({ preventScroll: true });
      } catch (e) {}
    }
    lastFocusedEl = null;

    if (typeof onCloseCallback === 'function') {
      const cb = onCloseCallback;
      onCloseCallback = null;
      cb();
    }
  }

  /**
   * الرٹ کارڈ ظاہر کرنے کا عمومی فنکشن
   * @param {Object|string|string[]} config
   *   config.type            - 'error' | 'warning' | 'success' | 'info'
   *   config.title           - کارڈ کا عنوان
   *   config.message         - پیغام (اسٹرنگ یا اسٹرنگز کی ایرے)
   *   config.okText          - بٹن کا متن (بائی ڈیفالٹ: 'ٹھیک ہے'، null دینے پر بٹن چھپ جائے گا)
   *   config.showClose       - کلوز (×) بٹن (بائی ڈیفالٹ: true)
   *   config.closeOnBackdrop - باہر کلک کرنے پر بند ہو یا نہیں (بائی ڈیفالٹ: true)
   *   config.closeOnEsc      - Esc دبانے پر بند ہو یا نہیں (بائی ڈیفالٹ: true)
   *   config.onClose         - بند ہونے پر چلنے والا فنکشن
   */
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

    if (items.length === 0) return;

    const backdrop = ensureModal();
    const card = backdrop.querySelector('#zijAlertCard');
    const iconEl = backdrop.querySelector('#zijAlertIcon');
    const titleEl = backdrop.querySelector('#zijAlertTitleText');
    const closeBtn = backdrop.querySelector('#zijAlertCloseBtn');
    const listEl = backdrop.querySelector('#zijAlertList');
    const footerEl = backdrop.querySelector('#zijAlertFooter');
    const okBtn = backdrop.querySelector('#zijAlertOkBtn');

    if (!backdrop.classList.contains('open')) {
      lastFocusedEl = document.activeElement;
    }

    card.dataset.alertType = typeKey;
    iconEl.innerHTML = preset.icon;
    titleEl.textContent = opts.title || preset.defaultTitle;
    closeBtn.style.display = opts.showClose === false ? 'none' : 'grid';
    backdrop.dataset.closeOnBackdrop = opts.closeOnBackdrop === false ? 'false' : 'true';
    backdrop.dataset.closeOnEsc = opts.closeOnEsc === false ? 'false' : 'true';

    listEl.innerHTML = '';
    items.forEach((msg) => {
      const li = document.createElement('li');
      li.textContent = msg;
      listEl.appendChild(li);
    });

    if (opts.okText === null) {
      footerEl.style.display = 'none';
    } else {
      footerEl.style.display = 'block';
      okBtn.textContent = opts.okText || 'ٹھیک ہے';
    }

    onCloseCallback = typeof opts.onClose === 'function' ? opts.onClose : null;

    backdrop.classList.add('open');
    if (navigator.vibrate) navigator.vibrate(25);
    if (opts.okText !== null) {
      setTimeout(() => okBtn.focus(), 50);
    }
  }

  window.showAlertCard = showAlertCard;
  window.closeAlertCard = closeAlertCard;
})();
