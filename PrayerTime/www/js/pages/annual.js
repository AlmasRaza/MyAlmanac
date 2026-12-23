/**
 * js/pages/annual.js
 * صفحہ: سالانہ نیا چاند، پورا چاند و حضیض/اوج (#page-annual)
 * - ٹائٹل بار (#fixedCardHeader) کے بائیں جانب "حساب لگائیں" بٹن
 * - درمیان میں سال کی فیلڈ (AlmanacParsers کے ساتھ منسلک) اور دائیں بائیں SVG اگلا/پچھلا بٹن
 * - نیا و پورا چاند (#annualPhases) اور حضیض و اوجِ قمر (#annualResults) مع مرکزی copyValue
 * - index.html (OutForm)، js/core/fields.js اور js/core/parsers.js کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const PAGE_KEY = 'annual';
  const PAGE_ID = 'page-annual';
  const STYLE_ID = 'almanac-annual-style';
  const HDR_BTN_ID = 'anHeaderCalcBtn';

  const SCHEMA_THEME = (window.ALMANAC_SCHEMA && window.ALMANAC_SCHEMA[PAGE_KEY] && window.ALMANAC_SCHEMA[PAGE_KEY].theme) || {};
  const THEME = {
    accent: SCHEMA_THEME.color || '#0d9488',
    accentDark: '#5eead4',
    tint: SCHEMA_THEME.tint || 'rgba(13, 148, 136, 0.1)',
    border: SCHEMA_THEME.border || 'rgba(13, 148, 136, 0.36)'
  };

  const COPY_ICON_SVG = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
    </svg>`;

  const CALC_ICON_SVG = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="4" y="2" width="16" height="20" rx="2.5"></rect>
      <line x1="8" y1="6.5" x2="16" y2="6.5"></line>
      <line x1="8" y1="11.5" x2="8.01" y2="11.5"></line>
      <line x1="12" y1="11.5" x2="12.01" y2="11.5"></line>
      <line x1="16" y1="11.5" x2="16.01" y2="11.5"></line>
      <line x1="8" y1="16" x2="16" y2="16"></line>
    </svg>`;

  function notify(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  function copyAnnualTable(el) {
    const text = el ? el.value.trim() : '';
    if (!text) {
      notify('کاپی کرنے کے لیے کوئی جدول موجود نہیں');
      return;
    }
    if (typeof window.copyValue === 'function') {
      window.copyValue(text, el);
    }
    if (el) {
      el.classList.remove('an-copied');
      void el.offsetWidth;
      el.classList.add('an-copied');
    }
  }

  function readYearValue(rejectOnInvalid = false) {
    const yearEl = document.getElementById('year41');
    const fallback = new Date().getFullYear();
    if (!yearEl) return fallback;

    if (window.AlmanacParsers && typeof window.AlmanacParsers.readFieldDecimal === 'function') {
      const val = window.AlmanacParsers.readFieldDecimal(yearEl, fallback, {
        label: 'سال',
        rejectOnInvalid
      });
      return Number.isFinite(val) ? Math.trunc(val) : NaN;
    }
    const parsed = parseInt(yearEl.value, 10);
    return Number.isFinite(parsed) ? parsed : (rejectOnInvalid ? NaN : fallback);
  }

  function triggerCalculate() {
    const yr = readYearValue(true);
    if (!Number.isFinite(yr)) return;

    const yearEl = document.getElementById('year41');
    if (yearEl) {
      yearEl.value = String(yr);
      yearEl.dataset.lastValidDisplay = yearEl.value;
    }

    if (typeof window.gen === 'function') {
      window.gen();
    } else if (typeof window.dispatchAppEvent === 'function') {
      window.dispatchAppEvent('almanac:annual', { year: yr });
    } else {
      window.dispatchEvent(new CustomEvent('almanac:annual', { detail: { year: yr } }));
    }
  }

  function stepYear(delta) {
    const yearEl = document.getElementById('year41');
    if (!yearEl) return;
    const curr = readYearValue(false);
    const next = (Number.isFinite(curr) ? curr : new Date().getFullYear()) + delta;
    yearEl.value = String(next);
    yearEl.dataset.lastValidDisplay = yearEl.value;
    triggerCalculate();
  }

  function isAnnualPageActive(pageKey) {
    if (pageKey) return pageKey === PAGE_KEY;
    if (window.currentAppPage === PAGE_KEY) return true;
    const page = document.getElementById(PAGE_ID);
    return Boolean(page && page.classList.contains('active'));
  }

  function syncHeaderCalcButton(pageKey) {
    const hdr = document.getElementById('fixedCardHeader');
    if (!hdr) return;

    const existing = document.getElementById(HDR_BTN_ID);
    if (!isAnnualPageActive(pageKey)) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = HDR_BTN_ID;
    btn.className = 'an-hdr-calc-btn';
    btn.title = 'سالانہ جدول کا حساب لگائیں';
    btn.setAttribute('aria-label', 'حساب لگائیں');
    btn.innerHTML = `${CALC_ICON_SVG}<span>حساب لگائیں</span>`;
    btn.addEventListener('click', triggerCalculate);

    const leftSlot = hdr.querySelector('.card-header-left');
    if (leftSlot) leftSlot.appendChild(btn);
    else hdr.appendChild(btn);
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-annual {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .an-hdr-calc-btn {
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
        box-shadow: 0 2px 6px rgba(13, 148, 136, 0.28);
        transition: filter 0.15s ease, transform 0.1s ease;
      }

      .an-hdr-calc-btn:hover { filter: brightness(1.08); }
      .an-hdr-calc-btn:active { transform: scale(0.94); }

      .an-card {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .an-controls-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 8px;
      }

      .an-year-stepper {
        direction: ltr;
        display: inline-flex;
        align-items: stretch;
        gap: 6px;
        flex: 1 1 210px;
        max-width: 270px;
      }

      .an-step-btn {
        flex: 0 0 36px;
        width: 36px;
        height: 36px;
        padding: 0;
        border: 1.3px solid var(--zij-border);
        border-radius: 10px;
        background: var(--bg-surface);
        color: var(--zij-accent);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease, transform 0.1s ease, border-color 0.15s ease;
      }

      [data-theme="dark"] .an-step-btn { color: ${THEME.accentDark}; }

      .an-step-btn:hover {
        background: var(--zij-accent);
        border-color: var(--zij-accent);
        color: #ffffff;
      }

      .an-step-btn:active { transform: scale(0.93); }

      .an-year-pill {
        flex: 1 1 auto;
        min-width: 0;
        height: 36px;
        display: flex;
        align-items: stretch;
        border: 1.3px solid var(--zij-border);
        border-radius: 10px;
        background: var(--bg-surface);
        overflow: hidden;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      .an-year-pill:focus-within {
        border-color: var(--zij-accent);
        box-shadow: 0 0 0 2px var(--zij-tint);
      }

      .an-year-tag {
        flex: 0 0 42%;
        background: var(--zij-accent);
        color: #ffffff;
        font-family: var(--font-urdu);
        font-size: 0.8rem;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        user-select: none;
        padding: 0 6px;
      }

      .an-year-input {
        flex: 1 1 58%;
        width: 100%;
        min-width: 0;
        border: none;
        background: transparent;
        color: var(--text-primary);
        font-family: var(--font-mono);
        font-size: 0.92rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        text-align: center;
        direction: ltr;
        padding: 0 6px;
        outline: none;
      }

      .an-tz-pill {
        display: inline-flex;
        align-items: center;
        padding: 3px 10px;
        border-radius: 999px;
        background: var(--zij-tint);
        border: 1px solid var(--zij-border);
        color: var(--zij-accent);
        font-size: 0.76rem;
        font-weight: 700;
      }

      .an-tz-pill:empty { display: none; }
      [data-theme="dark"] .an-tz-pill { color: ${THEME.accentDark}; }

      .an-toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 5px;
        border-bottom: 1px dashed var(--border-color);
      }

      .an-title-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--text-primary);
      }

      .an-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      .an-copy-btn {
        height: 29px;
        padding: 0 11px;
        border: 1.2px solid var(--zij-border);
        border-radius: 999px;
        background: var(--zij-tint);
        color: var(--zij-accent);
        font-family: var(--font-urdu);
        font-size: 0.78rem;
        font-weight: 700;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
      }

      [data-theme="dark"] .an-copy-btn { color: ${THEME.accentDark}; }

      .an-copy-btn:hover {
        background: var(--zij-accent);
        border-color: var(--zij-accent);
        color: #ffffff;
      }

      .an-copy-btn:active { transform: scale(0.94); }

      textarea.an-log-box {
        width: 100%;
        min-height: 195px;
        padding: 10px 12px;
        border: 1.3px solid var(--zij-border);
        border-radius: 11px;
        background: var(--bg-surface);
        color: var(--text-primary);
        font-family: var(--font-mono);
        font-size: 0.79rem;
        line-height: 1.5;
        white-space: pre;
        overflow: auto;
        direction: ltr;
        text-align: left;
        resize: vertical;
        outline: none;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      textarea.an-log-box:focus {
        border-color: var(--zij-accent);
        box-shadow: 0 0 0 2px var(--zij-tint);
      }

      textarea.an-log-box.an-copied {
        animation: anCopyFlash 0.45s ease;
      }

      @keyframes anCopyFlash {
        0%   { box-shadow: 0 0 0 0 rgba(13, 148, 136, 0.45); }
        50%  { box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.25); }
        100% { box-shadow: none; }
      }
    `;
    document.head.appendChild(style);
  }

  function render() {
    const container = document.getElementById(PAGE_ID);
    if (!container) return;

    injectStyles();
    const defaultYear = new Date().getFullYear();

    container.innerHTML = `
      <div class="an-card">
        <div class="an-controls-row">
          <div class="an-year-stepper" role="group" aria-label="سال منتخب کریں">
            <button type="button" class="an-step-btn" id="anPrevYearBtn" title="پچھلا سال" aria-label="پچھلا سال">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
            </button>

            <div class="an-year-pill">
              <label for="year41" class="an-year-tag">سال</label>
              <input type="text" id="year41" name="year41" form="OutForm" value="${defaultYear}" data-default-value="${defaultYear}" data-last-valid-display="${defaultYear}" class="an-year-input" inputmode="text" aria-label="سال">
            </div>

            <button type="button" class="an-step-btn" id="anNextYearBtn" title="اگلا سال" aria-label="اگلا سال">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </button>
          </div>

          <span id="annualTzNote" class="an-tz-pill"></span>
        </div>
      </div>

      <div class="an-card">
        <div class="an-toolbar">
          <span class="an-title-wrap">
            <span class="an-dot" aria-hidden="true"></span>
            <span>نیا اور پورا چاند (New &amp; Full Moons)</span>
          </span>
          <button type="button" class="an-copy-btn" id="anCopyPhasesBtn" aria-label="نیا اور پورا چاند کاپی کریں">
            ${COPY_ICON_SVG}
            <span>کاپی</span>
          </button>
        </div>
        <textarea id="annualPhases" name="phases" form="OutForm" class="an-log-box app-log-box" readonly placeholder="نئے اور پورے چاند کا سالانہ جدول یہاں ظاہر ہوگا..."></textarea>
      </div>

      <div class="an-card">
        <div class="an-toolbar">
          <span class="an-title-wrap">
            <span class="an-dot" aria-hidden="true"></span>
            <span>حضیض و اوجِ قمر (Perigees &amp; Apogees)</span>
          </span>
          <button type="button" class="an-copy-btn" id="anCopyResultsBtn" aria-label="حضیض و اوجِ قمر کاپی کریں">
            ${COPY_ICON_SVG}
            <span>کاپی</span>
          </button>
        </div>
        <textarea id="annualResults" name="results" form="OutForm" class="an-log-box app-log-box" style="min-height:205px;" readonly placeholder="حضیض و اوجِ قمر کا سالانہ جدول یہاں ظاہر ہوگا..."></textarea>
      </div>
    `;

    const yearEl = document.getElementById('year41');
    if (yearEl) {
      yearEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          triggerCalculate();
        }
      });
    }

    document.getElementById('anPrevYearBtn').addEventListener('click', () => stepYear(-1));
    document.getElementById('anNextYearBtn').addEventListener('click', () => stepYear(1));

    const phasesEl = document.getElementById('annualPhases');
    const resultsEl = document.getElementById('annualResults');
    document.getElementById('anCopyPhasesBtn').addEventListener('click', () => copyAnnualTable(phasesEl));
    document.getElementById('anCopyResultsBtn').addEventListener('click', () => copyAnnualTable(resultsEl));

    syncHeaderCalcButton();
  }

  function clear() {
    const container = document.getElementById(PAGE_ID);
    if (container && typeof window.clearContainerInputs === 'function') {
      window.clearContainerInputs(container);
    }
    const tzEl = document.getElementById('annualTzNote');
    if (tzEl) tzEl.textContent = '';
  }

  function update(data) {
    if (!data || typeof data !== 'object') return;
    if (data.year !== undefined) {
      const yearEl = document.getElementById('year41');
      if (yearEl) {
        yearEl.value = String(data.year);
        yearEl.dataset.lastValidDisplay = yearEl.value;
      }
    }
    if (data.tzNote !== undefined) {
      const tzEl = document.getElementById('annualTzNote');
      if (tzEl) tzEl.textContent = data.tzNote == null ? '' : String(data.tzNote);
    }
    if (data.phases !== undefined) {
      const phasesEl = document.getElementById('annualPhases');
      if (phasesEl) phasesEl.value = data.phases == null ? '' : String(data.phases);
    }
    if (data.results !== undefined) {
      const resultsEl = document.getElementById('annualResults');
      if (resultsEl) resultsEl.value = data.results == null ? '' : String(data.results);
    }
  }

  function bindEvents() {
    window.addEventListener('almanac:pagechange', (e) => {
      syncHeaderCalcButton(e.detail && e.detail.page);
    });
    window.addEventListener('almanac:clearpage', (e) => {
      if (e.detail && e.detail.page === PAGE_KEY) {
        const tzEl = document.getElementById('annualTzNote');
        if (tzEl) tzEl.textContent = '';
      }
    });
    window.addEventListener('almanac:clearall', () => {
      const tzEl = document.getElementById('annualTzNote');
      if (tzEl) tzEl.textContent = '';
    });
  }

  function init() {
    render();
    bindEvents();
  }

  if (typeof window.stepYear !== 'function') {
    window.stepYear = stepYear;
  }

  window.AlmanacPages = window.AlmanacPages || {};
  window.AlmanacPages.annual = {
    key: PAGE_KEY,
    fieldNames: ['year41', 'phases', 'results'],
    render,
    clear,
    update,
    stepYear,
    calculate: triggerCalculate,
    syncHeader: syncHeaderCalcButton
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
