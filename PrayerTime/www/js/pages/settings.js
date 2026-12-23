/**
 * js/pages/settings.js
 * صفحہ: سیٹنگ (#page-settings)
 * - خالص UI اور localStorage ماڈیول (js/core/fields.js اور js/core/parsers.js کے ساتھ مکمل منسلک)
 * - DUT1، LeapSec، ΔT (مع Get بٹن و خودکار/دستی سوئچ)، درستگی کی حد
 * - پریشر و ٹمپریچر، انکسار مرئی/حقیقی (RefrApp / RefrTrue) اور بُعدِ سمتی (Zenith)
 * - معیاری وقت و بلندی (ft/m)، طول و عرضِ بلد اور سمتِ مطلوب
 */
(function () {
  'use strict';

  const PAGE_KEY = 'settings';
  const PAGE_ID = 'page-settings';
  const STYLE_ID = 'almanac-settings-style';
  const STORAGE_KEY = 'tahqiqi_almanac_settings_v1';
  const LEAP_TO_TT_OFFSET = 32.184;
  const DTR = Math.PI / 180;

  const SCHEMA_THEME = (window.ALMANAC_SCHEMA && window.ALMANAC_SCHEMA[PAGE_KEY] && window.ALMANAC_SCHEMA[PAGE_KEY].theme) || {};
  const THEME = {
    accent: SCHEMA_THEME.color || '#2563eb',
    accentDark: '#93c5fd',
    tint: SCHEMA_THEME.tint || 'rgba(37, 99, 235, 0.1)',
    border: SCHEMA_THEME.border || 'rgba(37, 99, 235, 0.35)'
  };

  const SECTIONS = [
    {
      id: 'settings-time',
      title: 'حساب، وقت اور انکسار کے پیرامیٹرز',
      hasDeltaSwitch: true,
      groups: [
        {
          gridClass: 'zij-sec-grid',
          fields: [
            { name: 'dut1',     id: 'in-dut1',     mode: 'input', label: 'فرق گردش (DUT1 سیکنڈ)', sym: 'DUT1',    defaultValue: '0',  inputMode: 'text', formatBack: false },
            { name: 'leap_sec', id: 'in-leap_sec', mode: 'input', label: 'لیپ سیکنڈز (TAI−UTC)',  sym: 'LeapSec', defaultValue: '37', inputMode: 'text', formatBack: false }
          ]
        },
        {
          gridClass: 'zij-fields-list',
          fields: [
            {
              name: 'delta',
              id: 'in-delta',
              mode: 'input',
              label: 'ΔT (TT − UT1 سیکنڈ)',
              sym: 'DeltaT',
              defaultValue: '69.184',
              inputMode: 'text',
              formatBack: false,
              actionText: 'Get',
              onAction: () => requestDeltaT(false)
            },
            {
              name: 'amsec',
              id: 'in-amsec',
              mode: 'input',
              label: 'درستگی کی حد (سیکنڈ)',
              sym: 'Tol (s)',
              defaultValue: '0.000999',
              inputMode: 'text',
              formatBack: false
            }
          ]
        },
        {
          gridClass: 'zij-sec-grid',
          fields: [
            { name: 'mbar',  id: 'in-mbar',  mode: 'input', label: 'پریشر ہوا (mbar)', sym: 'Pressure', defaultValue: '1010',   inputMode: 'text', formatBack: false },
            { name: 'tempc', id: 'in-tempc', mode: 'input', label: 'ٹمپریچر (°C)',     sym: 'TempC',    defaultValue: '12.714', inputMode: 'text', formatBack: false }
          ]
        },
        {
          gridClass: 'zij-sec-grid',
          fields: [
            { name: 'AppRefr',  id: 'out-AppRefr',  form: 'OutForm', mode: 'output', label: 'انکسار مرئی',   sym: 'RefrApp',  defaultValue: '' },
            { name: 'TrueRefr', id: 'out-TrueRefr', form: 'OutForm', mode: 'output', label: 'انکسار حقیقی', sym: 'RefrTrue', defaultValue: '' }
          ]
        },
        {
          gridClass: 'zij-fields-list',
          fields: [
            { name: 'zenith', id: 'in-zenith', mode: 'input', kind: 'angle', dataType: 'angle', label: 'بُعدِ سمتی (Zenith°)', sym: 'Zenith', defaultValue: '90', inputMode: 'text', formatBack: false, spanFull: true }
          ]
        }
      ]
    },
    {
      id: 'settings-location',
      title: 'مقام کی سیٹنگز',
      badge: 'مقام',
      groups: [
        {
          gridClass: 'zij-sec-grid',
          fields: [
            { name: 'st1',  id: 'in-st1',  mode: 'input', kind: 'time', dataType: 'time', label: 'معیاری وقت (UTC±)', sym: 'GMT/ST',  defaultValue: '5',   inputMode: 'text', formatBack: false },
            { name: 'arzh', id: 'in-arzh', mode: 'input', label: 'بلندی (Elev ft)', sym: 'Elev ft', defaultValue: '426', inputMode: 'text', formatBack: false }
          ]
        },
        {
          gridClass: 'zij-fields-list',
          fields: [
            { name: 'arzb',  id: 'in-arzb',  mode: 'input', kind: 'lat', dataType: 'angle', label: 'عرض بلد (Lat°)', sym: 'Latitude',  defaultValue: '30.18607', inputMode: 'text', formatBack: false },
            { name: 'toolb', id: 'in-toolb', mode: 'input', kind: 'lon', dataType: 'angle', label: 'طول بلد (Lon°)', sym: 'Longitude', defaultValue: '71.45647', inputMode: 'text', formatBack: false }
          ]
        }
      ]
    },
    {
      id: 'settings-target',
      title: 'سمت و مقامِ مطلوب',
      badge: 'مطلوب',
      groups: [
        {
          gridClass: 'zij-fields-list',
          fields: [
            { name: 'arzm',  id: 'in-arzm',  mode: 'input', kind: 'lat',   dataType: 'angle', label: 'عرض مطلوب (Lat°)', sym: 'TargetLat', defaultValue: '31.775818', inputMode: 'text', formatBack: false },
            { name: 'toolm', id: 'in-toolm', mode: 'input', kind: 'lon',   dataType: 'angle', label: 'طول مطلوب (Lon°)', sym: 'TargetLon', defaultValue: '35.235761', inputMode: 'text', formatBack: false },
            { name: 'ddir',  id: 'in-ddir',  mode: 'input', kind: 'angle', dataType: 'angle', label: 'سمت مطلوب (Az°)',  sym: 'TargetAz',  defaultValue: '92',        inputMode: 'text', formatBack: false }
          ]
        }
      ]
    }
  ];

  let currentElevUnit = 'ft';
  let deltaMode = 'auto'; // 'auto' | 'manual'
  let savedSnapshot = null;

  function notify(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  function readDec(el, fallback = NaN, opts = {}) {
    if (!el) return fallback;
    if (window.AlmanacParsers && typeof window.AlmanacParsers.readFieldDecimal === 'function') {
      return window.AlmanacParsers.readFieldDecimal(el, fallback, opts);
    }
    const n = parseFloat(el.value);
    return Number.isFinite(n) ? n : fallback;
  }

  function getAppMode() {
    if (window.currentAppMode === 'manual') return 'manual';
    const am1 = document.getElementById('in-am1');
    return (am1 && String(am1.value) !== '1') ? 'manual' : 'auto';
  }

  function getActiveDate() {
    const now = new Date();
    if (getAppMode() === 'auto') {
      return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
    }
    if (window.AlmanacParsers && typeof window.AlmanacParsers.resolveNormalizedDateTime === 'function') {
      const norm = window.AlmanacParsers.resolveNormalizedDateTime();
      if (norm.valid) {
        return { y: norm.year, m: norm.month, d: norm.day };
      }
    }
    const f = document.forms.InForm;
    const y = readDec(f && f.year, now.getFullYear());
    const m = readDec(f && f.month, now.getMonth() + 1);
    const d = readDec(f && f.day, now.getDate());
    return { y, m, d };
  }

  // ================= انکسار (RefrApp و RefrTrue) کا فوری حساب =================
  function formatRefrAngle(degVal) {
    if (!Number.isFinite(degVal)) return '';
    if (typeof window.formatAngle === 'function') return window.formatAngle(degVal, 2);
    return degVal.toFixed(6);
  }

  function updateRefraction() {
    const appEl = document.getElementById('out-AppRefr');
    const trueEl = document.getElementById('out-TrueRefr');
    if (!appEl && !trueEl) return;

    const z = readDec(document.getElementById('in-zenith'), NaN, { kind: 'angle' });
    const mbar = readDec(document.getElementById('in-mbar'), NaN);
    const tempC = readDec(document.getElementById('in-tempc'), NaN);

    if (!Number.isFinite(z) || !Number.isFinite(mbar) || !Number.isFinite(tempC) || z < 0 || z > 93 || tempC <= -273) {
      if (appEl) appEl.value = '';
      if (trueEl) trueEl.value = '';
      return;
    }

    const rApp = z === 0 ? 0
      : (typeof window.refractionApp === 'function'
          ? window.refractionApp(tempC, mbar, z)
          : (mbar / 1010) * (283 / (273 + tempC)) * Math.tan((z - 7.31 / (94.4 - z)) * DTR) / 60);

    const rTrue = z === 0 ? 0
      : (typeof window.refractionTrue === 'function'
          ? window.refractionTrue(tempC, mbar, z)
          : (mbar / 1010) * (283 / (273 + tempC)) * 1.02 * Math.tan((z - 10.3 / (95.11 - z)) * DTR) / 60);

    if (appEl) appEl.value = formatRefrAngle(rApp);
    if (trueEl) trueEl.value = formatRefrAngle(rTrue);
  }

  // ================= ΔT کو core انجن یا دستی فارمولے سے حاصل کرنا =================
  function computeFormulaDeltaTFromInputs() {
    const lVal = readDec(document.getElementById('in-leap_sec'), NaN);
    const uVal = readDec(document.getElementById('in-dut1'), NaN);
    if (Number.isFinite(lVal) && Number.isFinite(uVal)) {
      return lVal + LEAP_TO_TT_OFFSET - uVal;
    }
    return NaN;
  }

  function queryCoreDeltaT(y, m, d) {
    // 1. اگر IERS امپورٹ انجن فعال ہو
    const iers = window.ZijIersEngine || window.AlmanacIersEngine;
    if (
      iers &&
      typeof iers.hasBundle === 'function' &&
      iers.hasBundle() &&
      typeof iers.getRecordByDate === 'function'
    ) {
      const rec = iers.getRecordByDate(y, m, d);
      if (rec && Number.isFinite(rec.deltaT)) {
        return {
          deltaT: rec.deltaT,
          dut1: Number.isFinite(rec.dut1) ? rec.dut1 : null,
          leapSec: rec.leapSec !== undefined ? rec.leapSec : null,
          source: rec.label || 'IERS'
        };
      }
    }

    // 2. اگر core/formatters.js کا معیاری NASA/Meeus فارمولا لوڈ ہو
    if (typeof window.calcAstronomicalDeltaT === 'function') {
      const decY = y + (m - 0.5) / 12;
      const dt = window.calcAstronomicalDeltaT(decY);
      if (Number.isFinite(dt)) {
        return { deltaT: dt, dut1: null, leapSec: null, source: 'معیاری فارمولا' };
      }
    }

    // 3. بصورت دیگر خانوں میں درج LeapSec اور DUT1 سے معیاری فارمولا
    const manualFormula = computeFormulaDeltaTFromInputs();
    if (Number.isFinite(manualFormula)) {
      return { deltaT: manualFormula, dut1: null, leapSec: null, source: 'LeapSec − DUT1' };
    }

    return null;
  }

  function requestDeltaT(silent = false) {
    const { y, m, d } = getActiveDate();
    const res = queryCoreDeltaT(y, m, d);
    if (!res) {
      if (!silent) notify('ΔT کا حساب ممکن نہیں (core ماڈیول یا LeapSec/DUT1 درکار)');
      return NaN;
    }

    const deltaEl = document.getElementById('in-delta');
    const dut1El = document.getElementById('in-dut1');
    const leapEl = document.getElementById('in-leap_sec');

    const dtStr = Number(res.deltaT).toFixed(3);
    if (deltaEl) {
      deltaEl.value = dtStr;
      deltaEl.dataset.lastValidDisplay = dtStr;
    }
    if (dut1El && res.dut1 !== null) {
      dut1El.value = res.dut1 === 0 ? '0' : Number(res.dut1).toFixed(3);
      dut1El.dataset.lastValidDisplay = dut1El.value;
    }
    if (leapEl && res.leapSec !== null) {
      leapEl.value = String(res.leapSec);
      leapEl.dataset.lastValidDisplay = leapEl.value;
    }

    if (!silent) {
      notify(`ΔT (${res.source}) = ${dtStr} s`);
    }
    return res.deltaT;
  }

  function getEffectiveDeltaT(y, m, d) {
    const appMode = getAppMode();
    if (appMode === 'auto' || deltaMode === 'auto') {
      const date = (Number.isFinite(y) && Number.isFinite(m))
        ? { y, m, d: Number.isFinite(d) ? d : 15 }
        : getActiveDate();
      const res = queryCoreDeltaT(date.y, date.m, date.d);
      if (res && Number.isFinite(res.deltaT)) return res.deltaT;
    }

    const parsed = readDec(document.getElementById('in-delta'), NaN);
    if (Number.isFinite(parsed)) return parsed;

    const fallback = computeFormulaDeltaTFromInputs();
    return Number.isFinite(fallback) ? fallback : 69.184;
  }

  function syncDeltaSwitchUI() {
    const btn = document.getElementById('stDeltaSwitchBtn');
    const lbl = document.getElementById('stDeltaSwitchLabel');
    const isManual = deltaMode === 'manual';

    if (btn) {
      btn.dataset.mode = deltaMode;
      btn.setAttribute('aria-checked', isManual ? 'true' : 'false');
      btn.title = isManual
        ? 'ΔT دستی (مینول موڈ میں محفوظ/درج ΔT استعمال ہوگا)'
        : 'ΔT خودکار (IERS فائلوں یا فارمولے سے خودکار حساب)';
    }
    if (lbl) {
      lbl.textContent = isManual ? 'ΔT دستی' : 'ΔT خودکار';
    }
  }

  function setDeltaMode(mode, showMsg = false) {
    deltaMode = mode === 'manual' ? 'manual' : 'auto';
    syncDeltaSwitchUI();
    if (deltaMode === 'auto') requestDeltaT(true);
    if (showMsg) {
      notify(deltaMode === 'manual'
        ? 'ΔT: دستی (مینول موڈ میں محفوظ قدر چلے گی)'
        : 'ΔT: خودکار (تاریخ کے مطابق خودکار حساب)');
    }
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-settings {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .st-section-card {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 9px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .st-section-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 3px 5px;
        border-bottom: 1px dashed var(--border-color);
      }

      .st-section-title {
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--text-primary);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .st-section-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--zij-accent);
        flex-shrink: 0;
      }

      .st-section-badge {
        font-size: 0.7rem;
        font-weight: 700;
        padding: 1px 8px;
        border-radius: 999px;
        background: var(--zij-tint);
        border: 1px solid var(--zij-border);
        color: var(--zij-accent);
        flex-shrink: 0;
      }

      [data-theme="dark"] .st-section-badge { color: ${THEME.accentDark}; }

      .st-delta-switch {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 26px;
        padding: 0 9px 0 6px;
        border-radius: 999px;
        border: 1.2px solid rgba(5, 150, 105, 0.4);
        background: rgba(5, 150, 105, 0.1);
        color: #047857;
        font-family: var(--font-urdu);
        font-size: 0.72rem;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.16s ease;
      }

      .st-delta-switch .st-sw-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: #10b981;
        box-shadow: 0 0 6px rgba(16, 185, 129, 0.5);
        flex-shrink: 0;
        transition: background-color 0.16s ease, box-shadow 0.16s ease;
      }

      .st-delta-switch[data-mode="manual"] {
        border-color: rgba(217, 119, 6, 0.48);
        background: rgba(234, 179, 8, 0.14);
        color: #b45309;
      }

      .st-delta-switch[data-mode="manual"] .st-sw-dot {
        background: #eab308;
        box-shadow: 0 0 6px rgba(234, 179, 8, 0.55);
      }

      [data-theme="dark"] .st-delta-switch { color: #6ee7b7; }
      [data-theme="dark"] .st-delta-switch[data-mode="manual"] { color: #fde047; }
      .st-delta-switch:active { transform: scale(0.95); }

      #page-settings .zij-out-input { cursor: pointer; }
      #page-settings .zij-out-input.is-user-input {
        background: var(--bg-surface);
        cursor: text;
      }

      #page-settings .zij-sec-grid .zij-eng-tag {
        flex: 0 0 66px;
        width: 66px;
        font-size: 0.67rem;
        padding: 0 4px;
      }

      #page-settings .zij-sec-grid .zij-out-input {
        padding: 0 6px;
        font-size: 0.82rem;
      }

      #page-settings .zij-inline-action-btn:hover { filter: brightness(1.08); }
      #page-settings .zij-inline-action-btn:active { filter: brightness(0.92); }
    `;
    document.head.appendChild(style);
  }

  function ensureHiddenElevControl() {
    const inForm = document.getElementById('InForm');
    if (!inForm) return;
    let arzh1 = document.getElementById('in-arzh1');
    if (!arzh1) {
      arzh1 = document.createElement('input');
      arzh1.type = 'hidden';
      arzh1.id = 'in-arzh1';
      arzh1.name = 'arzh1';
      arzh1.value = '1';
      inForm.appendChild(arzh1);
    }
  }

  function setElevationUnit(unit) {
    currentElevUnit = unit === 'm' ? 'm' : 'ft';
    const isFt = currentElevUnit === 'ft';

    ensureHiddenElevControl();
    const arzh1 = document.getElementById('in-arzh1');
    if (arzh1) arzh1.value = isFt ? '1' : '2';

    const hdrCb = document.getElementById('elev-ft-checkbox');
    if (hdrCb) hdrCb.checked = isFt;

    const hdrLbl = document.getElementById('elevUnitLabel');
    if (hdrLbl) hdrLbl.textContent = isFt ? 'ft' : 'm';

    const elevInp = document.getElementById('in-arzh');
    if (elevInp) {
      elevInp.placeholder = isFt ? 'بلندی (Elev ft)' : 'بلندی (Elev m)';
      elevInp.setAttribute('aria-label', isFt ? 'بلندی (فٹ)' : 'بلندی (میٹر)');
    }

    const elevTag = document.querySelector('#page-settings .zij-eng-tag[data-field="arzh"]');
    if (elevTag) {
      elevTag.textContent = isFt ? 'Elev ft' : 'Elev m';
      elevTag.title = isFt ? 'بلندی (فٹ)' : 'بلندی (میٹر)';
    }
  }

  function buildStrip(field) {
    const F = window.AlmanacFields;
    const isOutput = field.mode === 'output';

    const cfg = Object.assign({}, field);
    if (!isOutput) {
      if (field.name === 'dut1' || field.name === 'leap_sec') {
        cfg.onInput = () => {
          const val = computeFormulaDeltaTFromInputs();
          const deltaEl = document.getElementById('in-delta');
          if (deltaEl && Number.isFinite(val)) {
            deltaEl.value = val.toFixed(3);
          }
        };
      } else if (field.name === 'zenith' || field.name === 'mbar' || field.name === 'tempc') {
        cfg.onInput = updateRefraction;
        cfg.onCommit = updateRefraction;
      }
    }

    const strip = F && typeof F.makeStrip === 'function'
      ? F.makeStrip(cfg)
      : document.createElement('div');

    const tag = strip.querySelector('.zij-eng-tag');
    if (tag) tag.dataset.field = field.name;

    const input = strip.querySelector('input');
    if (input && isOutput) {
      input.dataset.outputOnly = 'true';
    }

    return strip;
  }

  function getControls() {
    const container = document.getElementById(PAGE_ID);
    return container
      ? Array.from(container.querySelectorAll('input:not([data-output-only="true"]), select, textarea'))
      : [];
  }

  function validateAllInputs() {
    const controls = getControls();
    for (let i = 0; i < controls.length; i++) {
      const el = controls[i];
      const val = readDec(el, NaN, {
        kind: el.dataset.kind || el.dataset.dataType || 'number',
        label: el.placeholder || el.name,
        rejectOnInvalid: true
      });
      if (!Number.isFinite(val)) return false;
    }
    return true;
  }

  function captureState() {
    const fields = {};
    getControls().forEach((el) => {
      const key = el.id || el.name;
      if (key) fields[key] = el.value;
    });
    fields.elevUnit = currentElevUnit;
    fields.deltaMode = deltaMode;
    return fields;
  }

  function applyState(state) {
    if (!state || typeof state !== 'object') return;
    getControls().forEach((el) => {
      const key = el.id || el.name;
      if (key && Object.prototype.hasOwnProperty.call(state, key)) {
        el.value = state[key];
        el.dataset.lastValidDisplay = el.value;
      }
    });
    setElevationUnit(state.elevUnit === 'm' ? 'm' : 'ft');
    deltaMode = state.deltaMode === 'manual' ? 'manual' : 'auto';
    syncDeltaSwitchUI();

    if (getAppMode() === 'auto' || deltaMode === 'auto') {
      requestDeltaT(true);
    }
    updateRefraction();
  }

  function save() {
    if (!validateAllInputs()) return false;

    const state = captureState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
    savedSnapshot = state;
    updateRefraction();

    if (typeof window.Main === 'function') window.Main();
    if (typeof window.gen === 'function') window.gen();
    return true;
  }

  function load() {
    let saved = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (e) {}

    if (saved && typeof saved === 'object') {
      applyState(saved);
    } else {
      setElevationUnit('ft');
      deltaMode = 'auto';
      syncDeltaSwitchUI();
      requestDeltaT(true);
      updateRefraction();
    }
    savedSnapshot = captureState();
  }

  function discard() {
    if (savedSnapshot) applyState(savedSnapshot);
  }

  function resetToDefaults() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}

    getControls().forEach((el) => {
      el.value = el.dataset.defaultValue !== undefined ? el.dataset.defaultValue : '';
      el.dataset.lastValidDisplay = el.value;
    });
    setElevationUnit('ft');
    deltaMode = 'auto';
    syncDeltaSwitchUI();
    requestDeltaT(true);
    updateRefraction();
    savedSnapshot = captureState();

    if (typeof window.Main === 'function') window.Main();
    if (typeof window.gen === 'function') window.gen();
  }

  function isDirty() {
    if (!savedSnapshot) return false;
    return JSON.stringify(captureState()) !== JSON.stringify(savedSnapshot);
  }

  function render() {
    const container = document.getElementById(PAGE_ID);
    if (!container) return;

    injectStyles();
    ensureHiddenElevControl();
    container.innerHTML = '';

    SECTIONS.forEach((sec) => {
      const card = document.createElement('div');
      card.className = 'st-section-card';
      card.dataset.section = sec.id;

      const hdr = document.createElement('div');
      hdr.className = 'st-section-hdr';

      const rightHtml = sec.hasDeltaSwitch
        ? `<button type="button" id="stDeltaSwitchBtn" class="st-delta-switch" data-mode="${deltaMode}" role="switch" aria-checked="${deltaMode === 'manual'}">
             <span class="st-sw-dot" aria-hidden="true"></span>
             <span id="stDeltaSwitchLabel">${deltaMode === 'manual' ? 'ΔT دستی' : 'ΔT خودکار'}</span>
           </button>`
        : `<span class="st-section-badge">${sec.badge}</span>`;

      hdr.innerHTML = `
        <span class="st-section-title">
          <span class="st-section-dot" aria-hidden="true"></span>
          <span>${sec.title}</span>
        </span>
        ${rightHtml}
      `;
      card.appendChild(hdr);

      sec.groups.forEach((grp) => {
        const grid = document.createElement('div');
        grid.className = grp.gridClass || 'zij-fields-list';
        grp.fields.forEach((f) => grid.appendChild(buildStrip(f)));
        card.appendChild(grid);
      });

      container.appendChild(card);
    });

    const swBtn = document.getElementById('stDeltaSwitchBtn');
    if (swBtn) {
      swBtn.addEventListener('click', () => {
        setDeltaMode(deltaMode === 'auto' ? 'manual' : 'auto', true);
      });
    }

    load();
  }

  function onIersUpdated() {
    if (getAppMode() === 'auto' || deltaMode === 'auto') {
      requestDeltaT(true);
    }
  }

  function bindEvents() {
    window.addEventListener('almanac:savesettings', save);
    window.addEventListener('almanac:discardsettings', discard);
    window.addEventListener('almanac:factoryreset', resetToDefaults);
    window.addEventListener('almanac:formatchange', updateRefraction);
    window.addEventListener('almanac:elevunitchange', (e) => {
      if (e.detail && e.detail.unit) setElevationUnit(e.detail.unit);
    });

    window.addEventListener('almanac:modechange', (e) => {
      const mode = e.detail && e.detail.mode;
      if (mode === 'auto') {
        requestDeltaT(true);
      } else if (deltaMode === 'manual' && savedSnapshot) {
        if (savedSnapshot['in-delta'] !== undefined) document.getElementById('in-delta').value = savedSnapshot['in-delta'];
        if (savedSnapshot['in-dut1'] !== undefined) document.getElementById('in-dut1').value = savedSnapshot['in-dut1'];
        if (savedSnapshot['in-leap_sec'] !== undefined) document.getElementById('in-leap_sec').value = savedSnapshot['in-leap_sec'];
      } else {
        requestDeltaT(true);
      }
    });

    window.addEventListener('almanac:datetimechange', () => {
      if (getAppMode() === 'auto' || deltaMode === 'auto') {
        requestDeltaT(true);
      }
    });

    window.addEventListener('almanac:iers-imported', onIersUpdated);
    window.addEventListener('almanac:iers-ready', onIersUpdated);
  }

  function init() {
    render();
    bindEvents();
  }

  window.AlmanacPages = window.AlmanacPages || {};
  window.AlmanacPages.settings = {
    key: PAGE_KEY,
    sections: SECTIONS,
    fieldNames: SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.fields.map((f) => f.name))),
    render,
    save,
    load,
    discard,
    reset: resetToDefaults,
    isDirty,
    setElevationUnit,
    setDeltaMode,
    getDeltaMode: () => deltaMode,
    requestDeltaT,
    getEffectiveDeltaT,
    updateRefraction
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
