/**
 * js/pages/aries.js
 * صفحہ: اولِ حمل و مطلوبہ ستارہ (#page-aries)
 * - فیلڈز کا مرکزی نقشہ js/core/fields-schema.js (ALMANAC_SCHEMA.aries) سے حاصل کرتا ہے
 * - js/core/fields.js (AlmanacFields.makeStrip) کے ذریعے کارڈ انداز میں رینڈرنگ اور parsers.js کا خودکار ربط
 * - مطلوبہ ستارہ (tools) پر "حل" بٹن اور فوری ویلیڈیشن
 */
(function () {
  'use strict';

  const PAGE_KEY = 'aries';
  const PAGE_ID = 'page-aries';
  const STYLE_ID = 'almanac-aries-style';

  const THEME = {
    accent: '#059669',
    accentDark: '#6ee7b7',
    tint: 'rgba(5, 150, 105, 0.08)',
    border: 'rgba(5, 150, 105, 0.34)'
  };

  function notify(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  function triggerStarSolve() {
    if (typeof window.Main === 'function') {
      const res = window.Main({ notifyOnAdjust: true, rejectOnInvalid: true, returnDetail: true });
      if (res && res.ok && !res.wasAdjusted) {
        notify('ستارہ اپڈیٹ ہو گیا');
      }
      return;
    }
    if (typeof window.dispatchAppEvent === 'function') {
      window.dispatchAppEvent('almanac:solve', { page: PAGE_KEY, source: 'star' });
    } else {
      window.dispatchEvent(new CustomEvent('almanac:solve', { detail: { page: PAGE_KEY, source: 'star' } }));
    }
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-aries {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .ar-section-card {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .ar-section-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 4px;
        border-bottom: 1px dashed var(--border-color);
      }

      .ar-section-title {
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--text-primary);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .ar-section-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      .ar-section-badge {
        font-size: 0.7rem;
        font-weight: 700;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--zij-tint);
        border: 1px solid var(--zij-border);
        color: var(--zij-accent);
        flex-shrink: 0;
      }

      [data-theme="dark"] .ar-section-badge {
        color: ${THEME.accentDark};
      }

      #page-aries .zij-out-input {
        cursor: pointer;
      }

      #page-aries .zij-out-input.is-user-input {
        background: var(--bg-input);
        cursor: text;
      }

      #page-aries .zij-inline-action-btn:hover {
        filter: brightness(1.08);
      }

      #page-aries .zij-inline-action-btn:active {
        filter: brightness(0.92);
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

    sections.forEach((sec, idx) => {
      const card = document.createElement('div');
      card.className = 'ar-section-card';
      card.dataset.section = sec.id || ('sec-' + idx);

      const badgeText = sec.badge || (idx === 0 ? 'حمل' : 'ستارہ');
      const hdr = document.createElement('div');
      hdr.className = 'ar-section-hdr';
      hdr.innerHTML = `
        <span class="ar-section-title">
          <span class="ar-section-dot" aria-hidden="true"></span>
          <span>${sec.title || ''}</span>
        </span>
        <span class="ar-section-badge">${badgeText}</span>
      `;
      card.appendChild(hdr);

      const grid = document.createElement('div');
      grid.className = 'zij-fields-list' + (sec.secCol === false ? ' single-col' : '');
      if (sec.secCol === false) grid.style.gridTemplateColumns = '1fr';

      (sec.fields || []).forEach((f) => {
        const cfg = Object.assign({}, f);
        // مطلعِ ستارہ (tools) کے خانے پر خودکار "حل" بٹن منسلک کرنا
        if (cfg.name === 'tools' && !cfg.onAction) {
          cfg.actionText = cfg.actionText || 'حل';
          cfg.onAction = triggerStarSolve;
        }
        grid.appendChild(F.makeStrip(cfg));
      });

      card.appendChild(grid);
      container.appendChild(card);
    });
  }

  function clear() {
    const container = document.getElementById(PAGE_ID);
    if (container && typeof window.clearContainerInputs === 'function') {
      window.clearContainerInputs(container);
    }
  }

  function update(data) {
    if (!data || typeof data !== 'object') return;
    const outForm = document.forms.OutForm;
    Object.keys(data).forEach((key) => {
      const el = (outForm && outForm[key]) || document.getElementById('out-' + key) || document.getElementById('in-' + key);
      if (el && 'value' in el) {
        el.value = data[key] == null ? '' : String(data[key]);
      }
    });
  }

  window.AlmanacPages = window.AlmanacPages || {};
  window.AlmanacPages.aries = {
    key: PAGE_KEY,
    get sections() { return getSchemaSections(); },
    get fieldNames() { return getSchemaSections().flatMap((s) => (s.fields || []).map((f) => f.name)); },
    render,
    clear,
    update,
    solveStar: triggerStarSolve
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
