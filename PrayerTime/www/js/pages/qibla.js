/**
 * js/pages/qibla.js
 * صفحہ: سمتِ قبلہ و دیگر مقامات (#page-qibla)
 * - ٹائٹل بار (#fixedCardHeader) میں تاریخ کا خانہ (#out-ymd2) اور ایک سنگل رنگ بدلنے والا ریڈیو بٹن
 * - 8 مقامات کی سمت، فاصلہ اور شمس و قمر کے اوقات (مقام کارڈ اور مکمل جدول)
 * - js/core/fields.js (copyValue) اور js/app-runner.js کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const PAGE_KEY = 'qibla';
  const PAGE_ID = 'page-qibla';
  const STYLE_ID = 'almanac-qibla-style';
  const HDR_WRAP_ID = 'qiblaHeaderControls';

  const SCHEMA_THEME = (window.ALMANAC_SCHEMA && window.ALMANAC_SCHEMA[PAGE_KEY] && window.ALMANAC_SCHEMA[PAGE_KEY].theme) || {};
  const THEME = {
    accent: SCHEMA_THEME.color || '#1d4ed8',
    accentDark: '#93c5fd',
    tint: SCHEMA_THEME.tint || 'rgba(29, 78, 216, 0.09)',
    border: SCHEMA_THEME.border || 'rgba(29, 78, 216, 0.34)'
  };

  const PLACES = [
    { key: 'q',  name: 'قبلہ' },
    { key: 'm',  name: 'مدینۃ المنورہ' },
    { key: 'a',  name: 'مسجد اقصٰی' },
    { key: 'b',  name: 'بغداد شریف' },
    { key: 'br', name: 'بریلی شریف' },
    { key: 'f',  name: 'فیضانِ مدینہ کراچی' },
    { key: 'p',  name: 'مقام مطلوب' },
    { key: 'd',  name: 'سمت مطلوب' }
  ];

  const TABLE_ROWS = [
    { suf: 'dir',   label: 'سمت' },
    { suf: 'ds',    label: 'فاصلہ' },
    { sec: 'اوقاتِ شمس برائے سمت' },
    { suf: 'dir1s', label: 'جانب سمت وقت ١' },
    { suf: 'dir2s', label: 'جانبِ سمت وقت ٢' },
    { suf: 'dir3s', label: '90° انحراف وقت ١' },
    { suf: 'dir4s', label: '90° انحراف وقت ٢' },
    { sec: 'اوقاتِ قمر برائے سمت' },
    { suf: 'dir1m', label: 'جانب سمت وقت ١' },
    { suf: 'dir2m', label: 'جانبِ سمت وقت ٢' },
    { suf: 'dir3m', label: '90° انحراف وقت ١' },
    { suf: 'dir4m', label: '90° انحراف وقت ٢' }
  ];

  const CARD_GROUPS = [
    {
      title: 'سمت و فاصلہ',
      badge: 'بنیادی',
      items: [
        { suf: 'dir', sym: 'Azimuth',  label: 'سمت' },
        { suf: 'ds',  sym: 'Distance', label: 'فاصلہ' }
      ]
    },
    {
      title: 'اوقاتِ شمس برائے سمت',
      badge: 'شمس',
      items: [
        { suf: 'dir1s', sym: 'Sun 1',     label: 'شمس: جانب سمت وقت ١' },
        { suf: 'dir2s', sym: 'Sun 2',     label: 'شمس: جانبِ سمت وقت ٢' },
        { suf: 'dir3s', sym: 'Sun 90° 1', label: 'شمس: 90° انحراف وقت ١' },
        { suf: 'dir4s', sym: 'Sun 90° 2', label: 'شمس: 90° انحراف وقت ٢' }
      ]
    },
    {
      title: 'اوقاتِ قمر برائے سمت',
      badge: 'قمر',
      items: [
        { suf: 'dir1m', sym: 'Moon 1',     label: 'قمر: جانب سمت وقت ١' },
        { suf: 'dir2m', sym: 'Moon 2',     label: 'قمر: جانبِ سمت وقت ٢' },
        { suf: 'dir3m', sym: 'Moon 90° 1', label: 'قمر: 90° انحراف وقت ١' },
        { suf: 'dir4m', sym: 'Moon 90° 2', label: 'قمر: 90° انحراف وقت ٢' }
      ]
    }
  ];

  let viewMode = window.innerWidth >= 720 ? 'table' : 'card';
  let selectedPlace = 'q';

  function notify(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  function copyQiblaValue(text, inputEl) {
    const str = text == null ? '' : String(text).trim();
    if (!str || str === '---') return;
    if (typeof window.copyValue === 'function') {
      window.copyValue(str, inputEl);
    }
    const target = inputEl && inputEl.closest('.zij-field-strip, td, .qb-hdr-date-wrap');
    if (target) {
      target.classList.remove('qb-copied');
      void target.offsetWidth;
      target.classList.add('qb-copied');
    }
  }

  function isQiblaPageActive(pageKey) {
    if (pageKey) return pageKey === PAGE_KEY;
    if (window.currentAppPage === PAGE_KEY) return true;
    const page = document.getElementById(PAGE_ID);
    return Boolean(page && page.classList.contains('active'));
  }

  function ensureHeaderControls() {
    const hdr = document.getElementById('fixedCardHeader');
    if (!hdr) return null;

    let wrap = document.getElementById(HDR_WRAP_ID);
    if (wrap) return wrap;

    wrap = document.createElement('div');
    wrap.id = HDR_WRAP_ID;
    wrap.className = 'qb-hdr-controls';
    wrap.innerHTML = `
      <div class="qb-hdr-date-wrap" title="تاریخ (کاپی کرنے کے لیے کلک کریں)">
        <input type="text" name="ymd2" id="out-ymd2" form="OutForm" class="qb-hdr-date-input" readonly placeholder="تاریخ" aria-label="تاریخ">
      </div>

      <button
        type="button"
        id="qiblaViewToggle"
        class="qb-hdr-radio"
        data-view="${viewMode}"
        role="switch"
        aria-checked="${viewMode === 'table'}"
        title="${viewMode === 'table' ? 'مکمل جدول (کارڈ کے لیے کلک کریں)' : 'مقام کارڈ (جدول کے لیے کلک کریں)'}"
        aria-label="مقام کارڈ یا مکمل جدول تبدیل کریں"
      ></button>
    `;

    const leftSlot = hdr.querySelector('.card-header-left');
    if (leftSlot) leftSlot.appendChild(wrap);
    else hdr.appendChild(wrap);

    const dateInput = document.getElementById('out-ymd2');
    if (dateInput) {
      dateInput.addEventListener('click', () => copyQiblaValue(dateInput.value, dateInput));
    }

    document.getElementById('qiblaViewToggle').addEventListener('click', () => {
      setView(viewMode === 'card' ? 'table' : 'card', true);
    });

    return wrap;
  }

  function syncHeaderControls(pageKey) {
    const wrap = ensureHeaderControls();
    if (!wrap) return;
    wrap.classList.toggle('visible', isQiblaPageActive(pageKey));
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-qibla {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      /* ٹائٹل بار میں تاریخ اور سنگل ریڈیو بٹن */
      .qb-hdr-controls {
        display: none;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .qb-hdr-controls.visible {
        display: inline-flex;
      }

      .qb-hdr-date-wrap {
        height: 28px;
        border: 1.2px solid ${THEME.border};
        border-radius: 8px;
        background: var(--bg-surface);
        display: inline-flex;
        align-items: center;
        overflow: hidden;
      }

      .qb-hdr-date-input {
        width: clamp(78px, 24vw, 108px);
        height: 100%;
        border: none;
        background: transparent;
        color: var(--text-primary);
        font-family: var(--font-mono), var(--font-urdu);
        font-size: 0.74rem;
        font-weight: 700;
        text-align: center;
        padding: 0 5px;
        cursor: pointer;
        outline: none;
      }

      .qb-hdr-date-input::placeholder {
        font-family: var(--font-urdu);
        color: var(--text-muted);
      }

      /* سنگل گول ریڈیو بٹن: نیلا = مقام کارڈ، سبز = مکمل جدول */
      .qb-hdr-radio {
        position: relative;
        width: 19px;
        height: 19px;
        padding: 0;
        border-radius: 50%;
        border: 2px solid #2563eb;
        background: var(--bg-surface);
        box-shadow: 0 0 7px rgba(37, 99, 235, 0.35);
        display: inline-grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.1s ease;
      }

      .qb-hdr-radio::before {
        content: "";
        position: absolute;
        inset: -8px;
        border-radius: 50%;
      }

      .qb-hdr-radio::after {
        content: "";
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: #2563eb;
        transition: background-color 0.18s ease, transform 0.16s ease;
      }

      .qb-hdr-radio:active {
        transform: scale(0.88);
      }

      .qb-hdr-radio[data-view="table"] {
        border-color: #059669;
        box-shadow: 0 0 7px rgba(5, 150, 105, 0.38);
      }

      .qb-hdr-radio[data-view="table"]::after {
        background: #059669;
      }

      [data-theme="dark"] .qb-hdr-radio[data-view="card"] {
        border-color: #60a5fa;
        box-shadow: 0 0 7px rgba(96, 165, 250, 0.45);
      }

      [data-theme="dark"] .qb-hdr-radio[data-view="card"]::after {
        background: #60a5fa;
      }

      [data-theme="dark"] .qb-hdr-radio[data-view="table"] {
        border-color: #34d399;
        box-shadow: 0 0 7px rgba(52, 211, 153, 0.45);
      }

      [data-theme="dark"] .qb-hdr-radio[data-view="table"]::after {
        background: #34d399;
      }

      .qb-card-pane {
        display: flex;
        flex-direction: column;
        gap: 9px;
      }

      .qb-chips-scroll {
        display: flex;
        align-items: center;
        gap: 6px;
        overflow-x: auto;
        scrollbar-width: none;
        padding: 2px 0;
        -webkit-overflow-scrolling: touch;
      }

      .qb-chips-scroll::-webkit-scrollbar {
        display: none;
      }

      .qb-place-chip {
        flex: 0 0 auto;
        padding: 5px 12px;
        border-radius: 999px;
        border: 1.3px solid var(--border-color);
        background: var(--bg-input);
        color: var(--text-secondary);
        font-family: var(--font-urdu);
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.1s ease;
      }

      .qb-place-chip:active {
        transform: scale(0.95);
      }

      .qb-place-chip.active {
        background: var(--zij-accent);
        border-color: var(--zij-accent);
        color: #ffffff;
        box-shadow: 0 2px 7px rgba(29, 78, 216, 0.28);
      }

      .qb-group-card {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .qb-group-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 4px;
        border-bottom: 1px dashed var(--border-color);
      }

      .qb-group-title {
        font-size: 0.82rem;
        font-weight: 700;
        color: var(--text-primary);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .qb-group-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      .qb-group-badge {
        font-size: 0.68rem;
        font-weight: 700;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--zij-tint);
        border: 1px solid var(--zij-border);
        color: var(--zij-accent);
        flex-shrink: 0;
      }

      [data-theme="dark"] .qb-group-badge {
        color: ${THEME.accentDark};
      }

      .qb-table-wrap {
        overflow-x: auto;
        border: 1px solid var(--border-color);
        border-radius: 12px;
        background: var(--bg-surface);
        -webkit-overflow-scrolling: touch;
      }

      table.qb-data-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.8rem;
      }

      table.qb-data-table th,
      table.qb-data-table td {
        border: 1px solid var(--border-color);
        padding: 5px 6px;
        text-align: center;
        white-space: nowrap;
      }

      table.qb-data-table thead th {
        background: rgba(29, 78, 216, 0.09);
        color: #1d4ed8;
        font-weight: 700;
      }

      [data-theme="dark"] table.qb-data-table thead th {
        background: rgba(59, 130, 246, 0.16);
        color: ${THEME.accentDark};
      }

      table.qb-data-table tr.qb-sec-row td {
        background: var(--bg-input);
        color: var(--text-secondary);
        font-weight: 700;
        text-align: right;
        padding: 5px 10px;
      }

      table.qb-data-table th.sticky-col,
      table.qb-data-table td.sticky-col {
        position: sticky;
        right: 0;
        z-index: 2;
        background: var(--bg-surface);
        font-weight: 700;
        color: var(--text-primary);
      }

      table.qb-data-table thead th.sticky-col {
        background: var(--bg-input);
        z-index: 3;
      }

      table.qb-data-table input {
        width: 96px;
        border: none;
        background: transparent;
        color: var(--text-primary);
        font-family: var(--font-mono);
        font-size: 0.78rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        text-align: center;
        direction: ltr;
        padding: 2px;
        cursor: pointer;
        outline: none;
      }

      #page-qibla .zij-out-input {
        cursor: pointer;
      }

      .qb-copied {
        animation: qbCopyFlash 0.45s ease;
      }

      @keyframes qbCopyFlash {
        0%   { box-shadow: inset 0 0 0 2px rgba(29, 78, 216, 0.5); }
        100% { box-shadow: none; }
      }
    `;
    document.head.appendChild(style);
  }

  function getFormInput(name) {
    const outForm = document.forms.OutForm;
    return (outForm && outForm[name]) || document.getElementById('out-' + name);
  }

  function renderMirrorCard() {
    const host = document.getElementById('qiblaMirrorGroups');
    if (!host) return;

    const k = selectedPlace;
    const placeMeta = PLACES.find((p) => p.key === k) || PLACES[0];
    host.innerHTML = '';

    CARD_GROUPS.forEach((grp) => {
      const card = document.createElement('div');
      card.className = 'qb-group-card';

      const hdr = document.createElement('div');
      hdr.className = 'qb-group-hdr';
      hdr.innerHTML = `
        <span class="qb-group-title">
          <span class="qb-group-dot" aria-hidden="true"></span>
          <span>${grp.title} — ${placeMeta.name}</span>
        </span>
        <span class="qb-group-badge">${grp.badge}</span>
      `;
      card.appendChild(hdr);

      const grid = document.createElement('div');
      grid.className = 'zij-fields-list';

      grp.items.forEach((it) => {
        const isStaticDash = k === 'd' && it.suf === 'ds';
        const src = isStaticDash ? null : getFormInput(k + it.suf);
        const val = isStaticDash ? '---' : (src ? src.value : '');

        const strip = document.createElement('div');
        strip.className = 'zij-field-strip';

        const tag = document.createElement('span');
        tag.className = 'zij-eng-tag';
        tag.textContent = it.sym;
        tag.title = it.label;
        tag.setAttribute('role', 'button');
        tag.setAttribute('tabindex', '0');
        tag.addEventListener('click', () => notify(it.label));
        tag.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            notify(it.label);
          }
        });

        const input = document.createElement('input');
        input.type = 'text';
        input.readOnly = true;
        input.className = 'zij-out-input';
        input.value = val;
        input.placeholder = it.label;
        input.setAttribute('aria-label', `${placeMeta.name} — ${it.label}`);
        if (isStaticDash) input.dataset.defaultValue = '---';
        input.addEventListener('click', () => copyQiblaValue(input.value, input));

        strip.appendChild(tag);
        strip.appendChild(input);
        grid.appendChild(strip);
      });

      card.appendChild(grid);
      host.appendChild(card);
    });
  }

  function setView(mode, showNotify = false) {
    viewMode = mode === 'table' ? 'table' : 'card';
    const isCard = viewMode === 'card';

    const toggleBtn = document.getElementById('qiblaViewToggle');
    const cardPane = document.getElementById('qiblaCardPane');
    const tablePane = document.getElementById('qiblaTablePane');

    if (toggleBtn) {
      toggleBtn.dataset.view = viewMode;
      toggleBtn.setAttribute('aria-checked', isCard ? 'false' : 'true');
      toggleBtn.title = isCard ? 'مقام کارڈ (جدول کے لیے کلک کریں)' : 'مکمل جدول (کارڈ کے لیے کلک کریں)';
    }
    if (cardPane) cardPane.style.display = isCard ? 'flex' : 'none';
    if (tablePane) tablePane.style.display = isCard ? 'none' : 'block';

    if (isCard) renderMirrorCard();
    if (showNotify) {
      notify(isCard ? 'اندازِ نمائش: مقام کارڈ' : 'اندازِ نمائش: مکمل جدول');
    }
  }

  function selectPlace(key) {
    if (!PLACES.some((p) => p.key === key)) return;
    selectedPlace = key;
    document.querySelectorAll('#qiblaPlaceChips .qb-place-chip').forEach((chip) => {
      const active = chip.dataset.place === key;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    renderMirrorCard();
  }

  function render() {
    const container = document.getElementById(PAGE_ID);
    if (!container) return;

    injectStyles();
    ensureHeaderControls();

    const theadHtml =
      `<tr><th class="sticky-col">تفصیل</th>` +
      PLACES.map((p) => `<th>${p.name}</th>`).join('') +
      `</tr>`;

    let tbodyHtml = '';
    TABLE_ROWS.forEach((r) => {
      if (r.sec) {
        tbodyHtml += `<tr class="qb-sec-row"><td colspan="${PLACES.length + 1}">${r.sec}</td></tr>`;
        return;
      }
      tbodyHtml += `<tr><th class="sticky-col">${r.label}</th>`;
      PLACES.forEach((p) => {
        if (p.key === 'd' && r.suf === 'ds') {
          tbodyHtml += `<td><input value="---" readonly tabindex="-1" data-static="true" data-default-value="---" aria-label="فاصلہ غیر متعلقہ"></td>`;
        } else {
          const fname = p.key + r.suf;
          tbodyHtml += `<td><input type="text" name="${fname}" id="out-${fname}" form="OutForm" readonly aria-label="${p.name} — ${r.label}"></td>`;
        }
      });
      tbodyHtml += `</tr>`;
    });

    container.innerHTML = `
      <div id="qiblaCardPane" class="qb-card-pane" style="display:${viewMode === 'card' ? 'flex' : 'none'};">
        <div class="qb-chips-scroll" id="qiblaPlaceChips" role="group" aria-label="مقام منتخب کریں">
          ${PLACES.map((p) => `
            <button type="button" class="qb-place-chip ${p.key === selectedPlace ? 'active' : ''}" data-place="${p.key}" aria-pressed="${p.key === selectedPlace ? 'true' : 'false'}">
              ${p.name}
            </button>
          `).join('')}
        </div>
        <div id="qiblaMirrorGroups" style="display:flex;flex-direction:column;gap:9px;"></div>
      </div>

      <div id="qiblaTablePane" class="qb-table-wrap" style="display:${viewMode === 'table' ? 'block' : 'none'};">
        <table class="qb-data-table">
          <thead>${theadHtml}</thead>
          <tbody>${tbodyHtml}</tbody>
        </table>
      </div>
    `;

    container.querySelectorAll('#qiblaPlaceChips .qb-place-chip').forEach((chip) => {
      chip.addEventListener('click', () => selectPlace(chip.dataset.place));
    });

    container.querySelectorAll('#qiblaTablePane input:not([data-static="true"])').forEach((inp) => {
      inp.addEventListener('click', () => copyQiblaValue(inp.value, inp));
    });

    renderMirrorCard();
    syncHeaderControls();
  }

  function clear() {
    const container = document.getElementById(PAGE_ID);
    if (container && typeof window.clearContainerInputs === 'function') {
      window.clearContainerInputs(container);
    }
    const dateInput = document.getElementById('out-ymd2');
    if (dateInput) dateInput.value = '';
    renderMirrorCard();
  }

  function update(data) {
    if (!data || typeof data !== 'object') return;
    Object.keys(data).forEach((key) => {
      const el = getFormInput(key);
      if (el && 'value' in el && el.dataset.static !== 'true') {
        el.value = data[key] == null ? '' : String(data[key]);
      }
    });
    renderMirrorCard();
  }

  function getFieldNames() {
    const names = ['ymd2'];
    TABLE_ROWS.forEach((r) => {
      if (!r.suf) return;
      PLACES.forEach((p) => {
        if (p.key === 'd' && r.suf === 'ds') return;
        names.push(p.key + r.suf);
      });
    });
    return names;
  }

  function bindEvents() {
    window.addEventListener('almanac:pagechange', (e) => {
      syncHeaderControls(e.detail && e.detail.page);
    });
    window.addEventListener('almanac:clearpage', (e) => {
      if (e.detail && e.detail.page === PAGE_KEY) {
        const dateInput = document.getElementById('out-ymd2');
        if (dateInput) dateInput.value = '';
        renderMirrorCard();
      }
    });
    window.addEventListener('almanac:clearall', () => {
      const dateInput = document.getElementById('out-ymd2');
      if (dateInput) dateInput.value = '';
      renderMirrorCard();
    });
    window.addEventListener('almanac:formatchange', renderMirrorCard);
  }

  function init() {
    render();
    bindEvents();
  }

  window.setQiblaView = setView;
  window.selectQiblaPlace = selectPlace;
  window.renderQiblaMirrorCard = renderMirrorCard;

  window.AlmanacPages = window.AlmanacPages || {};
  window.AlmanacPages.qibla = {
    key: PAGE_KEY,
    places: PLACES,
    fieldNames: getFieldNames(),
    render,
    renderCard: renderMirrorCard,
    refresh: renderMirrorCard,
    setView,
    selectPlace,
    syncHeader: syncHeaderControls,
    clear,
    update
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
