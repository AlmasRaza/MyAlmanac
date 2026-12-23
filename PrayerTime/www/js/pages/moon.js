/**
 * js/pages/moon.js
 * صفحہ: چاند (قمر) (#page-moon)
 * - فیلڈز کا مرکزی نقشہ js/core/fields-schema.js (ALMANAC_SCHEMA.moon) سے حاصل کرتا ہے
 * - js/core/fields.js (AlmanacFields.makeStrip / setBurjBadge) کے ذریعے کارڈ انداز میں رینڈرنگ
 * - index.html (OutForm) اور css/app.css کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const PAGE_KEY = 'moon';
  const PAGE_ID = 'page-moon';
  const STYLE_ID = 'almanac-moon-style';

  const THEME = {
    accent: '#4f46e5',
    accentDark: '#a5b4fc',
    tint: 'rgba(79, 70, 229, 0.08)',
    border: 'rgba(79, 70, 229, 0.34)'
  };

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-moon {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .mn-section-card {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .mn-section-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 4px;
        border-bottom: 1px dashed var(--border-color);
      }

      .mn-section-title {
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--text-primary);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .mn-section-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      .mn-section-badge {
        font-size: 0.7rem;
        font-weight: 700;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--zij-tint);
        border: 1px solid var(--zij-border);
        color: var(--zij-accent);
        flex-shrink: 0;
      }

      [data-theme="dark"] .mn-section-badge,
      [data-theme="dark"] #page-moon .zij-burj-badge {
        color: ${THEME.accentDark};
      }

      #page-moon .zij-out-input {
        cursor: pointer;
      }

      #page-moon .zij-out-input.has-urdu:placeholder-shown {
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

  function setBurj(burjName) {
    const text = burjName == null ? '' : String(burjName).trim();
    if (typeof window.setBurjBadge === 'function') {
      window.setBurjBadge('burj-Lm', text);
      return;
    }
    const badge = document.getElementById('burj-Lm');
    if (!badge) return;
    badge.textContent = text;
    badge.classList.toggle('has-burj', Boolean(text));
  }

  function render() {
    const container = document.getElementById(PAGE_ID);
    const F = window.AlmanacFields;
    if (!container || !F || typeof F.makeStrip !== 'function') return;

    const sections = getSchemaSections();
    if (!sections.length) return;

    injectStyles();
    container.innerHTML = '';

    const defaultBadges = ['احداثیات', 'افق و حالت', 'جسمانی اقدار'];
    sections.forEach((sec, idx) => {
      const card = document.createElement('div');
      card.className = 'mn-section-card';
      card.dataset.section = sec.id || ('sec-' + idx);

      const badgeText = sec.badge || defaultBadges[idx] || 'قمر';
      const hdr = document.createElement('div');
      hdr.className = 'mn-section-hdr';
      hdr.innerHTML = `
        <span class="mn-section-title">
          <span class="mn-section-dot" aria-hidden="true"></span>
          <span>${sec.title || ''}</span>
        </span>
        <span class="mn-section-badge">${badgeText}</span>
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
      if (key === 'burjLm') {
        setBurj(data[key]);
        return;
      }
      const el = (outForm && outForm[key]) || document.getElementById('out-' + key);
      if (el && 'value' in el) {
        el.value = data[key] == null ? '' : String(data[key]);
      }
    });
  }

  window.AlmanacPages = window.AlmanacPages || {};
  window.AlmanacPages.moon = {
    key: PAGE_KEY,
    get sections() { return getSchemaSections(); },
    get fieldNames() { return getSchemaSections().flatMap((s) => (s.fields || []).map((f) => f.name)); },
    render,
    clear,
    update,
    setBurj
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
