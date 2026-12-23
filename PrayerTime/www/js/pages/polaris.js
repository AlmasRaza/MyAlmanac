/**
 * js/pages/polaris.js
 * صفحہ: قطبی تارا (Polaris) (#page-polaris)
 * - فیلڈز کا مرکزی نقشہ js/core/fields-schema.js (ALMANAC_SCHEMA.polaris) سے حاصل کرتا ہے
 * - js/core/fields.js (AlmanacFields.makeStrip) کے ذریعے کارڈ انداز میں رینڈرنگ
 * - index.html (OutForm) اور css/app.css کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const PAGE_KEY = 'polaris';
  const PAGE_ID = 'page-polaris';
  const STYLE_ID = 'almanac-polaris-style';

  const THEME = {
    accent: '#0284c7',
    accentDark: '#7dd3fc',
    tint: 'rgba(2, 132, 199, 0.08)',
    border: 'rgba(2, 132, 199, 0.34)'
  };

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-polaris {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .pol-section-card {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .pol-section-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 4px;
        border-bottom: 1px dashed var(--border-color);
      }

      .pol-section-title {
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--text-primary);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .pol-section-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      .pol-section-badge {
        font-size: 0.7rem;
        font-weight: 700;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--zij-tint);
        border: 1px solid var(--zij-border);
        color: var(--zij-accent);
        flex-shrink: 0;
      }

      [data-theme="dark"] .pol-section-badge {
        color: ${THEME.accentDark};
      }

      #page-polaris .zij-out-input {
        cursor: pointer;
      }

      #page-polaris .zij-out-input:placeholder-shown {
        font-family: var(--font-urdu);
        font-size: 0.8rem;
        font-weight: 600;
        color: var(--text-muted);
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
      card.className = 'pol-section-card';
      card.dataset.section = sec.id || ('sec-' + idx);

      const badgeText = sec.badge || 'احداثیات';
      const hdr = document.createElement('div');
      hdr.className = 'pol-section-hdr';
      hdr.innerHTML = `
        <span class="pol-section-title">
          <span class="pol-section-dot" aria-hidden="true"></span>
          <span>${sec.title || ''}</span>
        </span>
        <span class="pol-section-badge">${badgeText}</span>
      `;
      card.appendChild(hdr);

      const grid = document.createElement('div');
      if (sec.gridClass) {
        grid.className = sec.gridClass;
      } else {
        grid.className = 'zij-fields-list' + (sec.secCol === false ? ' single-col' : '');
        if (sec.secCol === false) grid.style.gridTemplateColumns = '1fr';
      }

      (sec.fields || []).forEach((f) => grid.appendChild(F.makeStrip(f)));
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
      const el = (outForm && outForm[key]) || document.getElementById('out-' + key);
      if (el && 'value' in el) {
        el.value = data[key] == null ? '' : String(data[key]);
      }
    });
  }

  window.AlmanacPages = window.AlmanacPages || {};
  window.AlmanacPages.polaris = {
    key: PAGE_KEY,
    get sections() { return getSchemaSections(); },
    get fieldNames() { return getSchemaSections().flatMap((s) => (s.fields || []).map((f) => f.name)); },
    render,
    clear,
    update
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
