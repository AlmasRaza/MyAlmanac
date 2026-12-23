/**
 * js/pages/sun.js
 * صفحہ: سورج (شمس) (#page-sun)
 * - فیلڈز کا مرکزی نقشہ js/core/fields-schema.js (ALMANAC_SCHEMA.sun) سے حاصل کرتا ہے
 * - js/core/fields.js (AlmanacFields.makeStrip / setBurjBadge) کے ذریعے کارڈ انداز میں رینڈرنگ
 * - index.html (OutForm) اور css/app.css کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const PAGE_KEY = 'sun';
  const PAGE_ID = 'page-sun';
  const STYLE_ID = 'almanac-sun-style';

  const THEME = {
    accent: '#d97706',
    accentDark: '#fcd34d',
    tint: 'rgba(217, 119, 6, 0.08)',
    border: 'rgba(217, 119, 6, 0.34)'
  };

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-sun {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .sun-section-card {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .sun-section-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 4px;
        border-bottom: 1px dashed var(--border-color);
      }

      .sun-section-title {
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--text-primary);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .sun-section-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      .sun-section-badge {
        font-size: 0.7rem;
        font-weight: 700;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--zij-tint);
        border: 1px solid var(--zij-border);
        color: var(--zij-accent);
        flex-shrink: 0;
      }

      [data-theme="dark"] .sun-section-badge,
      [data-theme="dark"] #page-sun .zij-burj-badge {
        color: ${THEME.accentDark};
      }

      #page-sun .zij-out-input {
        cursor: pointer;
      }

      #page-sun .zij-out-input.has-urdu:placeholder-shown {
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
      window.setBurjBadge('burj-Ls', text);
      return;
    }
    const badge = document.getElementById('burj-Ls');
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

    const defaultBadges = ['احداثیات', 'افق و وقت', 'جسمانی اقدار'];
    sections.forEach((sec, idx) => {
      const card = document.createElement('div');
      card.className = 'sun-section-card';
      card.dataset.section = sec.id || ('sec-' + idx);

      const badgeText = sec.badge || defaultBadges[idx] || 'شمس';
      const hdr = document.createElement('div');
      hdr.className = 'sun-section-hdr';
      hdr.innerHTML = `
        <span class="sun-section-title">
          <span class="sun-section-dot" aria-hidden="true"></span>
          <span>${sec.title || ''}</span>
        </span>
        <span class="sun-section-badge">${badgeText}</span>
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
      if (key === 'burjLs') {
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
  window.AlmanacPages.sun = {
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
