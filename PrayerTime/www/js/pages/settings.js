/**
 * js/pages/settings.js
 * صفحہ: سیٹنگ (#page-settings)
 * - فقط دو موڈز (آٹو / مینول) کے ساتھ مکمل ہم آہنگ
 * - آٹو موڈ: تاریخ و وقت، LeapSec، DUT1 اور ΔT از خود IERS/USNO ڈیٹابیس یا معیاری فارمولے سے
 * - مینول موڈ: صارف کی درج کردہ یا Get سے حاصل کردہ قدروں پر حساب اور localStorage میں محفوظگی
 * - js/core/fields.js اور js/core/parsers.js کے ساتھ مکمل منسلک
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
      badge: 'وقت و انکسار',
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

  // قابلِ ترمیم فیلڈز کا مستند نقشہ (DOM dataset یا اضافی ان پٹس پر انحصار ختم کرنے کے لیے)
  const EDITABLE_META = [];
  const FIELD_META_BY_KEY = {};
  SECTIONS.forEach((sec) => {
    sec.groups.forEach((grp) => {
      grp.fields.forEach((f) => {
        if (f.mode === 'output') return;
        EDITABLE_META.push(f);
        if (f.id) FIELD_META_BY_KEY[f.id] = f;
        if (f.name) FIELD_META_BY_KEY[f.name] = f;
      });
    });
  });

  let currentElevUnit = 'ft';
  let savedSnapshot = null;   // موجودہ اسکرین کی آخری محفوظ/ہم آہنگ حالت (isDirty کے لیے)
  let persistedState = null;  // localStorage میں محفوظ صارف کی اصل حالت (مینول موڈ بحالی کے لیے)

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
    // 1. اگر IERS/USNO ڈیٹابیس فعال ہو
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

    // 3. آخری بیک اپ: خانوں میں درج LeapSec اور DUT1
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
    // آٹو موڈ: ہمیشہ ڈیٹابیس یا معیاری فارمولے سے خودکار حساب
    if (getAppMode() === 'auto') {
      const date = (Number.isFinite(y) && Number.isFinite(m))
        ? { y, m, d: Number.isFinite(d) ? d : 15 }
        : getActiveDate();
      const res = queryCoreDeltaT(date.y, date.m, date.d);
      if (res && Number.isFinite(res.deltaT)) return res.deltaT;
    }

    // مینول موڈ: صارف کے درج کردہ ΔT یا (LeapSec + 32.184 − DUT1) کو ترجیح
    const parsed = readDec(document.getElementById('in-delta'), NaN);
    if (Number.isFinite(parsed)) return parsed;

    const fromManualInputs = computeFormulaDeltaTFromInputs();
    if (Number.isFinite(fromManualInputs)) return fromManualInputs;

    // اگر تینوں خانے خالی ہوں تو ڈیٹابیس یا معیاری فارمولا
    const date = (Number.isFinite(y) && Number.isFinite(m))
      ? { y, m, d: Number.isFinite(d) ? d : 15 }
      : getActiveDate();
    const res = queryCoreDeltaT(date.y, date.m, date.d);
    return (res && Number.isFinite(res.deltaT)) ? res.deltaT : 69.184;
  }

  // مینول موڈ میں حل بٹن دبانے پر اگر ΔT، DUT1 اور LeapSec تینوں خالی ہوں تو خودکار بھرنا
  function fillEmptyDeltaOnSolve() {
    const deltaEl = document.getElementById('in-delta');
    const dut1El  = document.getElementById('in-dut1');
    const leapEl  = document.getElementById('in-leap_sec');
    const isDeltaEmpty = !deltaEl || deltaEl.value.trim() === '';
    const isDut1Empty  = !dut1El  || dut1El.value.trim() === '';
    const isLeapEmpty  = !leapEl  || leapEl.value.trim() === '';

    if (isDeltaEmpty && isDut1Empty && isLeapEmpty) {
      const wasDirty = isDirty();
      requestDeltaT(true);
      if (!wasDirty) {
        savedSnapshot = captureState();
      }
      return true;
    }
    return false;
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
            deltaEl.dataset.lastValidDisplay = deltaEl.value;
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
    if (input) {
      if (isOutput) {
        input.dataset.outputOnly = 'true';
      } else {
        input.dataset.defaultValue = field.defaultValue !== undefined ? String(field.defaultValue) : '';
        if (field.kind) input.dataset.kind = field.kind;
        if (field.dataType) input.dataset.dataType = field.dataType;
        if (input.value === '' && field.defaultValue !== undefined) {
          input.value = String(field.defaultValue);
        }
        input.dataset.lastValidDisplay = input.value;
      }
    }

    return strip;
  }

  function getControls() {
    const container = document.getElementById(PAGE_ID);
    if (!container) return [];
    return EDITABLE_META
      .map((f) => document.getElementById(f.id) || container.querySelector(`[name="${f.name}"]`))
      .filter((el) => el && container.contains(el));
  }

  function validateAllInputs() {
    const controls = getControls();
    for (let i = 0; i < controls.length; i++) {
      const el = controls[i];
      if (String(el.value == null ? '' : el.value).trim() === '') continue;
      const meta = FIELD_META_BY_KEY[el.id] || FIELD_META_BY_KEY[el.name] || {};
      const opts = {
        label: meta.label || el.placeholder || el.name,
        rejectOnInvalid: true
      };
      if (meta.kind) opts.kind = meta.kind;
      const val = readDec(el, NaN, opts);
      if (!Number.isFinite(val)) {
        if (typeof el.focus === 'function') el.focus();
        notify('غلط اندراج: ' + (meta.label || el.name));
        return false;
      }
    }
    return true;
  }

  function captureState() {
    const fields = {};
    getControls().forEach((el) => {
      const key = el.id || el.name;
      if (key) fields[key] = String(el.value == null ? '' : el.value).trim();
    });
    fields.elevUnit = currentElevUnit;
    return fields;
  }

  function applyState(state) {
    if (!state || typeof state !== 'object') return;
    getControls().forEach((el) => {
      const key = el.id || el.name;
      if (key && Object.prototype.hasOwnProperty.call(state, key)) {
        el.value = state[key] == null ? '' : String(state[key]);
        el.dataset.lastValidDisplay = el.value;
      }
    });
    setElevationUnit(state.elevUnit === 'm' ? 'm' : 'ft');

    if (getAppMode() === 'auto') {
      requestDeltaT(true);
    }
    updateRefraction();
  }

  function save() {
    const container = document.getElementById(PAGE_ID);
    const active = document.activeElement;
    if (container && active && container.contains(active) && typeof active.blur === 'function') {
      active.blur();
    }

    if (!validateAllInputs()) return false;

    const state = captureState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      notify('سیٹنگ لوکل اسٹوریج میں محفوظ نہیں ہو سکی');
      return false;
    }
    persistedState = Object.assign({}, state);

    updateRefraction();

    try {
      if (typeof window.Main === 'function') window.Main();
    } catch (e) {
      console.error('settings.save -> Main() error:', e);
    }
    try {
      if (typeof window.gen === 'function') window.gen();
    } catch (e) {
      console.error('settings.save -> gen() error:', e);
    }

    // Main()/gen() اور کسی بھی خودکار فارمیٹنگ کے بعد حتمی اسنیپ شاٹ محفوظ کریں
    savedSnapshot = captureState();
    return true;
  }

  function load() {
    let saved = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (e) {}

    if (saved && typeof saved === 'object') {
      persistedState = Object.assign({}, saved);
      applyState(saved);
    } else {
      persistedState = null;
      setElevationUnit('ft');
      if (getAppMode() === 'auto') requestDeltaT(true);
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
    persistedState = null;

    getControls().forEach((el) => {
      const meta = FIELD_META_BY_KEY[el.id] || FIELD_META_BY_KEY[el.name];
      el.value = meta && meta.defaultValue !== undefined ? String(meta.defaultValue) : '';
      el.dataset.lastValidDisplay = el.value;
    });
    setElevationUnit('ft');
    if (getAppMode() === 'auto') requestDeltaT(true);
    updateRefraction();

    try {
      if (typeof window.Main === 'function') window.Main();
    } catch (e) {
      console.error('settings.reset -> Main() error:', e);
    }
    try {
      if (typeof window.gen === 'function') window.gen();
    } catch (e) {
      console.error('settings.reset -> gen() error:', e);
    }
    savedSnapshot = captureState();
  }

  function isDirty() {
    if (!savedSnapshot) return false;
    const curr = captureState();
    const keys = new Set([...Object.keys(savedSnapshot), ...Object.keys(curr)]);
    for (const k of keys) {
      if (String(curr[k] == null ? '' : curr[k]) !== String(savedSnapshot[k] == null ? '' : savedSnapshot[k])) {
        return true;
      }
    }
    return false;
  }

  function syncAutoDeltaWithoutDirty() {
    const wasDirty = isDirty();
    requestDeltaT(true);
    if (!wasDirty) {
      savedSnapshot = captureState();
    }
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
      hdr.innerHTML = `
        <span class="st-section-title">
          <span class="st-section-dot" aria-hidden="true"></span>
          <span>${sec.title}</span>
        </span>
        <span class="st-section-badge">${sec.badge}</span>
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

    load();
  }

  function onIersUpdated() {
    if (getAppMode() === 'auto') {
      syncAutoDeltaWithoutDirty();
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
        syncAutoDeltaWithoutDirty();
      } else {
        // مینول موڈ پر آنے پر صارف کی localStorage والی محفوظ قدریں بحال کریں
        const wasDirty = isDirty();
        const src = persistedState || savedSnapshot;
        if (src) {
          ['in-delta', 'in-dut1', 'in-leap_sec'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && src[id] !== undefined) {
              el.value = src[id] == null ? '' : String(src[id]);
              el.dataset.lastValidDisplay = el.value;
            }
          });
        }
        if (!wasDirty) savedSnapshot = captureState();
      }
    });

    window.addEventListener('almanac:datetimechange', () => {
      if (getAppMode() === 'auto') {
        syncAutoDeltaWithoutDirty();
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
    requestDeltaT,
    getEffectiveDeltaT,
    fillEmptyDeltaOnSolve,
    updateRefraction
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
