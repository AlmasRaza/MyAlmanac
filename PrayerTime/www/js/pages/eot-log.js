/**
 * js/pages/eot-log.js
 * صفحہ: تفصیلی تعدیلِ ایام (EOT) (#page-eot)
 * - فیلڈ اور ٹیکسٹ ایریا کا مرکزی نقشہ js/core/fields-schema.js (ALMANAC_SCHEMA.eot) سے حاصل کرتا ہے
 * - ٹائٹل بار (#fixedCardHeader) کے بائیں جانب "مکمل کاپی کریں" بٹن
 * - js/core/fields.js (makeStrip / copyValue) کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const PAGE_KEY = 'eot';
  const PAGE_ID = 'page-eot';
  const FIELD_ID = 'eotd';
  const STYLE_ID = 'almanac-eot-style';
  const HDR_BTN_ID = 'eotHeaderCopyBtn';

  const THEME = {
    accent: '#c2410c',
    accentDark: '#fdba74',
    tint: 'rgba(194, 65, 12, 0.08)',
    border: 'rgba(194, 65, 12, 0.34)'
  };

  const COPY_ICON_SVG = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
    </svg>`;

  function notify(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  function getTextarea() {
    return document.getElementById(FIELD_ID);
  }

  function copyLog() {
    const area = getTextarea();
    const text = area ? area.value.trim() : '';
    if (!text) {
      notify('کاپی کرنے کے لیے کوئی ڈیٹا موجود نہیں');
      return;
    }
    if (typeof window.copyValue === 'function') {
      window.copyValue(text, area);
    }
    if (area) {
      area.classList.remove('eot-copied');
      void area.offsetWidth;
      area.classList.add('eot-copied');
    }
  }

  function isEotPageActive(pageKey) {
    if (pageKey) return pageKey === PAGE_KEY;
    if (window.currentAppPage === PAGE_KEY) return true;
    const page = document.getElementById(PAGE_ID);
    return Boolean(page && page.classList.contains('active'));
  }

  function syncHeaderCopyButton(pageKey) {
    const hdr = document.getElementById('fixedCardHeader');
    if (!hdr) return;

    const existing = document.getElementById(HDR_BTN_ID);
    if (!isEotPageActive(pageKey)) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = HDR_BTN_ID;
    btn.className = 'eot-hdr-copy-btn';
    btn.title = 'مکمل تعدیلِ ایام لاگ کاپی کریں';
    btn.setAttribute('aria-label', 'مکمل کاپی کریں');
    btn.innerHTML = `${COPY_ICON_SVG}<span>مکمل کاپی کریں</span>`;
    btn.addEventListener('click', copyLog);

    const leftSlot = hdr.querySelector('.card-header-left');
    if (leftSlot) leftSlot.appendChild(btn);
    else hdr.appendChild(btn);
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-eot {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .eot-hdr-copy-btn {
        flex-shrink: 0;
        height: 28px;
        padding: 0 10px;
        border: 1px solid ${THEME.accent};
        border-radius: 8px;
        background: ${THEME.accent};
        color: #ffffff;
        font-family: var(--font-urdu);
        font-size: 0.76rem;
        font-weight: 700;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        cursor: pointer;
        white-space: nowrap;
        box-shadow: 0 2px 6px rgba(194, 65, 12, 0.28);
        transition: filter 0.15s ease, transform 0.1s ease;
      }

      .eot-hdr-copy-btn:hover { filter: brightness(1.08); }
      .eot-hdr-copy-btn:active { transform: scale(0.94); }

      .eot-card {
        flex: 1 1 auto;
        min-height: 0;
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .eot-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 5px;
        border-bottom: 1px dashed var(--border-color);
      }

      .eot-title-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--text-primary);
      }

      .eot-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      #page-eot .zij-textarea-wrap {
        display: flex;
        flex: 1 1 auto;
        min-height: 0;
      }

      textarea.eot-log-box {
        width: 100%;
        flex: 1 1 auto;
        min-height: 295px;
        padding: 10px 12px;
        border: 1.3px solid var(--zij-border);
        border-radius: 11px;
        background: var(--bg-surface);
        color: var(--text-primary);
        font-family: var(--font-mono);
        font-size: 0.8rem;
        line-height: 1.55;
        white-space: pre;
        overflow: auto;
        direction: ltr;
        text-align: left;
        resize: vertical;
        outline: none;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      textarea.eot-log-box:focus {
        border-color: var(--zij-accent);
        box-shadow: 0 0 0 2px var(--zij-tint);
      }

      textarea.eot-log-box.eot-copied {
        animation: eotCopyFlash 0.45s ease;
      }

      @keyframes eotCopyFlash {
        0%   { box-shadow: 0 0 0 0 rgba(194, 65, 12, 0.45); }
        50%  { box-shadow: 0 0 0 3px rgba(194, 65, 12, 0.25); }
        100% { box-shadow: none; }
      }
    `;
    document.head.appendChild(style);
  }

  function getSchemaSections() {
    const def = window.ALMANAC_SCHEMA && window.ALMANAC_SCHEMA[PAGE_KEY];
    return (def && Array.isArray(def.sections)) ? def.sections : [];
  }

  function render() {
    const container = document.getElementById(PAGE_ID);
    const F = window.AlmanacFields;
    if (!container || !F || typeof F.makeStrip !== 'function') return;

    const sections = getSchemaSections();
    if (!sections.length) return;

    injectStyles();
    container.innerHTML = '';

    sections.forEach((sec) => {
      const card = document.createElement('div');
      card.className = 'eot-card';

      const toolbar = document.createElement('div');
      toolbar.className = 'eot-toolbar';
      toolbar.innerHTML = `
        <span class="eot-title-wrap">
          <span class="eot-dot" aria-hidden="true"></span>
          <span>${sec.title || 'تفصیلی تعدیلِ ایام (EOT لاگ)'}</span>
        </span>
      `;
      card.appendChild(toolbar);

      (sec.fields || []).forEach((f) => {
        const block = F.makeStrip(f);
        const ta = block.querySelector('textarea');
        if (ta) ta.classList.add('eot-log-box', 'app-log-box');
        card.appendChild(block);
      });

      container.appendChild(card);
    });

    syncHeaderCopyButton();
  }

  function clear() {
    const container = document.getElementById(PAGE_ID);
    if (container && typeof window.clearContainerInputs === 'function') {
      window.clearContainerInputs(container);
    }
  }

  function update(data) {
    const area = getTextarea();
    if (!area) return;
    if (typeof data === 'string') {
      area.value = data;
    } else if (data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, FIELD_ID)) {
      area.value = data[FIELD_ID] == null ? '' : String(data[FIELD_ID]);
    }
  }

  function bindEvents() {
    window.addEventListener('almanac:pagechange', (e) => {
      syncHeaderCopyButton(e.detail && e.detail.page);
    });
  }

  function init() {
    render();
    bindEvents();
  }

  window.AlmanacPages = window.AlmanacPages || {};
  window.AlmanacPages.eot = {
    key: PAGE_KEY,
    get fieldNames() { return getSchemaSections().flatMap((s) => (s.fields || []).map((f) => f.name)); },
    render,
    clear,
    update,
    syncHeader: syncHeaderCopyButton
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
