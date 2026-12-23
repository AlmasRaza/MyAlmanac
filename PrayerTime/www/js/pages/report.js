/**
 * js/pages/report.js
 * صفحہ: تفصیلی رپورٹ (#page-report)
 * - فیلڈ اور ٹیکسٹ ایریا کا مرکزی نقشہ js/core/fields-schema.js (ALMANAC_SCHEMA.report) سے حاصل کرتا ہے
 * - ٹائٹل بار (#fixedCardHeader) کے بائیں جانب "مکمل کاپی کریں" بٹن
 * - BiDi: اردو دائیں سے بائیں (RTL) اور عددی/ڈگری/انگریزی لاگ سطور بائیں سے دائیں (LRI/PDI + plaintext)
 * - js/core/fields.js (makeStrip / copyValue) کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const PAGE_KEY = 'report';
  const PAGE_ID = 'page-report';
  const FIELD_ID = 'message';
  const STYLE_ID = 'almanac-report-style';
  const HDR_BTN_ID = 'reportHeaderCopyBtn';

  const THEME = {
    accent: '#be123c',
    accentDark: '#fda4af',
    tint: 'rgba(190, 18, 60, 0.08)',
    border: 'rgba(190, 18, 60, 0.34)'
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

  function applyReportDirection(ta) {
    if (!ta) return;
    ta.dir = 'rtl';
    ta.style.direction = 'rtl';
    ta.style.textAlign = 'right';
    ta.style.unicodeBidi = 'plaintext';
  }

  function copyReport() {
    const area = getTextarea();
    const text = area ? area.value.trim() : '';
    if (!text) {
      notify('کاپی کرنے کے لیے کوئی رپورٹ موجود نہیں');
      return;
    }
    if (typeof window.copyValue === 'function') {
      window.copyValue(text, area);
    }
    if (area) {
      area.classList.remove('rep-copied');
      void area.offsetWidth;
      area.classList.add('rep-copied');
    }
  }

  function isReportPageActive(pageKey) {
    if (pageKey) return pageKey === PAGE_KEY;
    if (window.currentAppPage === PAGE_KEY) return true;
    const page = document.getElementById(PAGE_ID);
    return Boolean(page && page.classList.contains('active'));
  }

  function syncHeaderCopyButton(pageKey) {
    const hdr = document.getElementById('fixedCardHeader');
    if (!hdr) return;

    const existing = document.getElementById(HDR_BTN_ID);
    if (!isReportPageActive(pageKey)) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = HDR_BTN_ID;
    btn.className = 'rep-hdr-copy-btn';
    btn.title = 'مکمل رپورٹ کاپی کریں';
    btn.setAttribute('aria-label', 'مکمل کاپی کریں');
    btn.innerHTML = `${COPY_ICON_SVG}<span>مکمل کاپی کریں</span>`;
    btn.addEventListener('click', copyReport);

    const leftSlot = hdr.querySelector('.card-header-left');
    if (leftSlot) leftSlot.appendChild(btn);
    else hdr.appendChild(btn);
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-report {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .rep-hdr-copy-btn {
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
        box-shadow: 0 2px 6px rgba(190, 18, 60, 0.28);
        transition: filter 0.15s ease, transform 0.1s ease;
      }

      .rep-hdr-copy-btn:hover { filter: brightness(1.08); }
      .rep-hdr-copy-btn:active { transform: scale(0.94); }

      .rep-card {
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

      .rep-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 5px;
        border-bottom: 1px dashed var(--border-color);
      }

      .rep-title-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--text-primary);
      }

      .rep-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      #page-report .zij-textarea-wrap {
        display: flex;
        flex: 1 1 auto;
        min-height: 0;
      }

      #page-report textarea.rep-log-box {
        width: 100%;
        flex: 1 1 auto;
        min-height: 295px;
        padding: 10px 12px;
        border: 1.3px solid var(--zij-border);
        border-radius: 11px;
        background: var(--bg-surface);
        color: var(--text-primary);
        font-family: var(--font-mono), var(--font-urdu);
        font-size: 0.8rem;
        line-height: 1.6;
        white-space: pre;
        overflow: auto;
        direction: rtl;
        text-align: right;
        unicode-bidi: plaintext;
        resize: vertical;
        outline: none;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      #page-report textarea.rep-log-box:focus {
        border-color: var(--zij-accent);
        box-shadow: 0 0 0 2px var(--zij-tint);
      }

      #page-report textarea.rep-log-box.rep-copied {
        animation: repCopyFlash 0.45s ease;
      }

      @keyframes repCopyFlash {
        0%   { box-shadow: 0 0 0 0 rgba(190, 18, 60, 0.45); }
        50%  { box-shadow: 0 0 0 3px rgba(190, 18, 60, 0.25); }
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
      card.className = 'rep-card';

      const toolbar = document.createElement('div');
      toolbar.className = 'rep-toolbar';
      toolbar.innerHTML = `
        <span class="rep-title-wrap">
          <span class="rep-dot" aria-hidden="true"></span>
          <span>${sec.title || 'تحویلِ بروج، رویتِ ہلال اور قمر کا تکراری لاگ'}</span>
        </span>
      `;
      card.appendChild(toolbar);

      (sec.fields || []).forEach((f) => {
        const block = F.makeStrip(f);
        const ta = block.querySelector('textarea');
        if (ta) {
          ta.classList.add('rep-log-box', 'app-log-box');
          applyReportDirection(ta);
        }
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
    applyReportDirection(area);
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
  window.AlmanacPages.report = {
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
