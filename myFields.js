/**
 * myFields.js
 * خاکے کے تمام صفحات (سورج، چاند، حمل، قطبی، متفرق، کیلکولیشن، فارمولے، سیٹنگ) کی فیلڈز کا معیاری خاکہ
 */
(function () {
  'use strict';

  const DECIMAL_PLACES = 4;
  const ZERO_EPS = 0.00005;
  const LEAP_TO_TT_OFFSET = 32.184;
  const UTC_ERA_START_JD = 2441317.5;  // 1 جنوری 1972، 00:00:00 UT (لیپ سیکنڈز اور DUT1 کا آغاز)
  const CONTINUOUS_UTC_JD = 2461545.5; // 20 مئی 2027، 00:00:00 UT (37 سیکنڈ پر فکس)
  const CONTINUOUS_START_YEAR = 2027 + (139 / 365);
  const CONTINUOUS_BASE_DT = 37 + LEAP_TO_TT_OFFSET;
  const FEET_PER_METER = 3.280839895013123;
  const STORAGE_KEY_SETTINGS = 'zij_settings_data_v1';
  const ELEV_STATE_ID = 'in-elev-ft';

  // IERS کے مطابق 1972 تا 2017 تمام سرکاری لیپ سیکنڈ تبدیلیاں [YYYYMMDD, TAI-UTC]
  const LEAP_SECOND_TABLE = [
    [19720101, 10], [19720701, 11], [19730101, 12], [19740101, 13],
    [19750101, 14], [19760101, 15], [19770101, 16], [19780101, 17],
    [19790101, 18], [19800101, 19], [19810701, 20], [19820701, 21],
    [19830701, 22], [19850701, 23], [19880101, 24], [19900101, 25],
    [19910101, 26], [19920701, 27], [19930701, 28], [19940701, 29],
    [19960101, 30], [19970701, 31], [19990101, 32], [20060101, 33],
    [20090101, 34], [20120701, 35], [20150701, 36], [20170101, 37]
  ];

  // 2005 تا 2026 مشاہداتی IERS ΔT (یکم جنوری) — تاریخی DUT1 کے ڈیفالٹ تخمینے کے لیے
  const OBSERVED_DT_2005_2026 = [
    64.69, 64.85, 65.15, 65.46, 65.78, 66.07, 66.32, 66.60,
    66.91, 67.28, 67.64, 68.10, 68.59, 68.97, 69.22, 69.36,
    69.36, 69.29, 69.21, 69.18, 69.14, 69.12
  ];

  let currentElevUnit = 'ft';
  let hasInitializedUtcSync = false;
  let hasRunInitialSolve = false;
  let lastSyncedEra = null;
  let lastSyncedDefaultLeap = null;
  let lastSyncedDefaultDut1 = null;
  let lastSyncedDateKey = null;

  function notifyToast(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showToast === 'function') {
      window.showToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  function parseNumberOrExpr(raw) {
    if (raw === null || raw === undefined) return NaN;
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? raw : NaN;
    }
    const str = String(raw).trim();
    if (!str) return NaN;
    if (typeof window.evalMathExpr === 'function') {
      return window.evalMathExpr(str);
    }
    const num = Number(str);
    return Number.isFinite(num) ? num : NaN;
  }

  function syncElevUnitUI() {
    const isFeet = currentElevUnit === 'ft';

    const checkbox = document.getElementById('elev-ft-checkbox');
    if (checkbox) {
      checkbox.checked = isFeet;
    }

    const hiddenState = document.getElementById(ELEV_STATE_ID);
    if (hiddenState) {
      hiddenState.checked = isFeet;
    }

    const elevLabel = isFeet ? 'بلندی (فٹ)' : 'بلندی (میٹر)';
    const elevSym = isFeet ? 'Elev ft' : 'Elev m';

    const heightInput = document.getElementById('in-height');
    if (heightInput) {
      heightInput.placeholder = elevLabel;
      heightInput.setAttribute('aria-label', elevLabel + ' (' + elevSym + ')');
    }

    const heightTag = document.querySelector('.zij-eng-tag[data-field-sym="height"]');
    if (heightTag) {
      heightTag.textContent = elevSym;
      heightTag.title = elevLabel;
    }
  }

  function syncElevUnitFromHidden() {
    const hiddenState = document.getElementById(ELEV_STATE_ID);
    if (hiddenState) {
      currentElevUnit = hiddenState.checked ? 'ft' : 'm';
    } else {
      currentElevUnit = 'ft';
    }
    syncElevUnitUI();
  }

  function setElevationUnit(nextUnit, notify = true) {
    const unit = nextUnit === 'm' ? 'm' : 'ft';
    const isFeet = unit === 'ft';
    currentElevUnit = unit;

    syncElevUnitUI();

    if (typeof window.CalcRefraction === 'function') {
      window.CalcRefraction();
    }

    if (notify) {
      notifyToast(isFeet ? 'بلندی: فٹ (محفوظ کریں)' : 'بلندی: میٹر (محفوظ کریں)');
    }
  }
  window.setElevationUnit = setElevationUnit;

  window.getElevationUnit = function () {
    return currentElevUnit;
  };

  window.getElevationInMeters = function (rawVal, unitOverride) {
    const parsed = parseNumberOrExpr(rawVal);
    if (!Number.isFinite(parsed)) return NaN;
    const unit = unitOverride === 'm' || unitOverride === 'ft' ? unitOverride : currentElevUnit;
    return unit === 'ft' ? parsed / FEET_PER_METER : parsed;
  };

  // ================= ΔT کے معیاری تاریخی، جدید و مستقبلی فنکشنز =================
  function getDecimalYearFromDateTime(dt) {
    const ut = dt.ut;
    if (typeof window.calendarToJD === 'function' && Number.isFinite(dt.jd)) {
      const startGreg = ut.year > 1582;
      const nextGreg = (ut.year + 1) > 1582;
      const jdStart = window.calendarToJD(ut.year, 1, 1, startGreg);
      const jdNext = window.calendarToJD(ut.year + 1, 1, 1, nextGreg);
      const yearLen = jdNext - jdStart;
      if (Number.isFinite(yearLen) && yearLen > 0) {
        return ut.year + (dt.jd - jdStart) / yearLen;
      }
    }
    return ut.year + (ut.month - 0.5) / 12;
  }

  /**
   * NASA (Fred Espenak & Jean Meeus) کے معیاری کثیر رقمی فارمولے
   * 1972 سے پہلے، قبلِ مسیح اور مستقبلِ بعید کے تخمینے کے لیے ΔT (سیکنڈز میں)
   */
  function calcAstronomicalDeltaT(y) {
    if (y < -500) {
      const u = (y - 1820) / 100;
      return -20 + 32 * u * u;
    }
    if (y < 500) {
      const u = y / 100;
      return 10583.6
        + u * (-1014.41
        + u * (33.78311
        + u * (-5.952053
        + u * (-0.1798452
        + u * (0.022174192
        + u * 0.0090316521)))));
    }
    if (y < 1600) {
      const u = (y - 1000) / 100;
      return 1574.2
        + u * (-556.01
        + u * (71.23472
        + u * (0.319781
        + u * (-0.8503463
        + u * (-0.005050998
        + u * 0.0083572073)))));
    }
    if (y < 1700) {
      const t = y - 1600;
      return 120 - 0.9808 * t - 0.01532 * t * t + (t * t * t) / 7129;
    }
    if (y < 1800) {
      const t = y - 1700;
      return 8.83
        + 0.1603 * t
        - 0.0059285 * t * t
        + 0.00013336 * t * t * t
        - (t * t * t * t) / 1174000;
    }
    if (y < 1860) {
      const t = y - 1800;
      return 13.72
        + t * (-0.332447
        + t * (0.0068612
        + t * (0.0041116
        + t * (-0.00037436
        + t * (0.0000121272
        + t * (-0.0000001699
        + t * 0.000000000875))))));
    }
    if (y < 1900) {
      const t = y - 1860;
      return 7.62
        + 0.5737 * t
        - 0.251754 * t * t
        + 0.01680668 * t * t * t
        - 0.0004473624 * t * t * t * t
        + (t * t * t * t * t) / 233174;
    }
    if (y < 1920) {
      const t = y - 1900;
      return -2.79
        + 1.494119 * t
        - 0.0598939 * t * t
        + 0.0061966 * t * t * t
        - 0.000197 * t * t * t * t;
    }
    if (y < 1941) {
      const t = y - 1920;
      return 21.20 + 0.84493 * t - 0.076100 * t * t + 0.0020936 * t * t * t;
    }
    if (y < 1961) {
      const t = y - 1950;
      return 29.07 + 0.407 * t - (t * t) / 233 + (t * t * t) / 2547;
    }
    if (y < 1986) {
      const t = y - 1975;
      return 45.45 + 1.067 * t - (t * t) / 260 - (t * t * t) / 718;
    }
    if (y < 2005) {
      const t = y - 2000;
      return 63.86
        + t * (0.3345
        + t * (-0.060374
        + t * (0.0017275
        + t * (0.000651814
        + t * 0.00002373599))));
    }
    if (y < 2050) {
      const t = y - 2000;
      return 62.92 + 0.32217 * t + 0.005589 * t * t;
    }
    if (y < 2150) {
      const u = (y - 1820) / 100;
      return -20 + 32 * u * u - 0.5628 * (2150 - y);
    }
    const u = (y - 1820) / 100;
    return -20 + 32 * u * u;
  }
  window.calcAstronomicalDeltaT = calcAstronomicalDeltaT;

  const CONTINUOUS_MODEL_GAP = calcAstronomicalDeltaT(CONTINUOUS_START_YEAR) - CONTINUOUS_BASE_DT;

  function formatFixedClean(val, decimals = DECIMAL_PLACES) {
    const fixed = Number(val).toFixed(decimals);
    return Number(fixed) === 0 ? (0).toFixed(decimals) : fixed;
  }

  function formatDut1Default(val) {
    if (!Number.isFinite(val) || Math.abs(val) < ZERO_EPS) return '0';
    return formatFixedClean(val, DECIMAL_PLACES);
  }

  function getEngineRecord(dt) {
    if (!dt || !dt.valid || !Number.isFinite(dt.jd)) return null;
    if (
      window.ZijIersEngine &&
      typeof window.ZijIersEngine.hasBundle === 'function' &&
      window.ZijIersEngine.hasBundle() &&
      typeof window.ZijIersEngine.getRecord === 'function'
    ) {
      return window.ZijIersEngine.getRecord(dt.jd);
    }
    return null;
  }

  function getHistoricalLeapSec(ut) {
    if (!ut) return 37;
    const key = ut.year * 10000 + ut.month * 100 + ut.day;
    for (let i = LEAP_SECOND_TABLE.length - 1; i >= 0; i--) {
      if (key >= LEAP_SECOND_TABLE[i][0]) {
        return LEAP_SECOND_TABLE[i][1];
      }
    }
    return 10;
  }

  function getHistoricalDut1(dt, leapSec) {
    const decYear = getDecimalYearFromDateTime(dt);
    // 2026 تا 19 مئی 2027: ڈیفالٹ 0 (صارف خود تحقیق شدہ قدر درج کر سکتا ہے)
    if (decYear >= 2026) return 0;

    let estDeltaT;
    if (decYear >= 2005) {
      const idx = Math.floor(decYear) - 2005;
      const frac = decYear - Math.floor(decYear);
      const d0 = OBSERVED_DT_2005_2026[Math.min(idx, OBSERVED_DT_2005_2026.length - 1)];
      const d1 = OBSERVED_DT_2005_2026[Math.min(idx + 1, OBSERVED_DT_2005_2026.length - 1)];
      estDeltaT = d0 + (d1 - d0) * frac;
    } else {
      estDeltaT = calcAstronomicalDeltaT(decYear);
    }

    const rawDut1 = leapSec + LEAP_TO_TT_OFFSET - estDeltaT;
    const clamped = Math.max(-0.9, Math.min(0.9, rawDut1));
    return Math.abs(clamped) < ZERO_EPS ? 0 : Number(clamped.toFixed(DECIMAL_PLACES));
  }

  /**
   * 20 مئی 2027 کے بعد (Continuous UTC، لیپ سیکنڈ 37 فکس) کے لیے تخمینی DUT1
   * 2027-05-20 پر 0 سے ہموار آغاز کر کے 2050 اور آگے کے NASA ماڈل سے جُڑتا ہے
   */
  function getFutureContinuousDut1(dt) {
    const decYear = getDecimalYearFromDateTime(dt);
    let estDeltaT = calcAstronomicalDeltaT(decYear);
    if (decYear < 2050) {
      const tBlend = Math.max(0, Math.min(1, (2050 - decYear) / (2050 - CONTINUOUS_START_YEAR)));
      estDeltaT -= CONTINUOUS_MODEL_GAP * tBlend;
    }
    const rawDut1 = CONTINUOUS_BASE_DT - estDeltaT;
    return Math.abs(rawDut1) < ZERO_EPS ? 0 : Number(rawDut1.toFixed(DECIMAL_PLACES));
  }

  /**
   * منتخب UT تاریخ کے مطابق لیپ سیکنڈز، DUT1 اور ΔT کا معیاری ڈیفالٹ
   * ترجیح: myIersEngine.js (قطعی IERS/USNO بنڈل) > داخلی ماڈل
   */
  function getHistoricalUtcDefaults(dtOverride) {
    const dt = dtOverride || (typeof window.resolveDateTime === 'function' ? window.resolveDateTime() : null);
    if (!dt || !dt.valid || !Number.isFinite(dt.jd) || !dt.ut) {
      return { era: 'utc', leapSec: 37, dut1: 0, locked: false, deltaT: null, sourceLabel: '' };
    }

    const eng = getEngineRecord(dt);

    if (dt.jd < UTC_ERA_START_JD) {
      const preDt = (eng && Number.isFinite(eng.deltaT))
        ? eng.deltaT
        : calcAstronomicalDeltaT(getDecimalYearFromDateTime(dt));
      return {
        era: 'pre1972',
        leapSec: null,
        dut1: null,
        locked: false,
        deltaT: preDt,
        sourceLabel: eng ? eng.label : 'NASA تاریخی ماڈل'
      };
    }

    if (dt.jd >= CONTINUOUS_UTC_JD) {
      const leapSec = (eng && eng.leapSec !== null) ? eng.leapSec : 37;
      const dut1 = (eng && Number.isFinite(eng.dut1))
        ? (Math.abs(eng.dut1) < ZERO_EPS ? 0 : Number(eng.dut1.toFixed(DECIMAL_PLACES)))
        : getFutureContinuousDut1(dt);
      return {
        era: 'continuous',
        leapSec: leapSec,
        dut1: dut1,
        locked: true,
        deltaT: (eng && Number.isFinite(eng.deltaT)) ? eng.deltaT : (leapSec + LEAP_TO_TT_OFFSET - dut1),
        sourceLabel: eng ? eng.label : 'تخمینی (مستقبل)'
      };
    }

    const leapSec = (eng && eng.leapSec !== null) ? eng.leapSec : getHistoricalLeapSec(dt.ut);
    const dut1 = (eng && Number.isFinite(eng.dut1))
      ? (Math.abs(eng.dut1) < ZERO_EPS ? 0 : Number(eng.dut1.toFixed(DECIMAL_PLACES)))
      : getHistoricalDut1(dt, leapSec);

    return {
      era: 'utc',
      leapSec: leapSec,
      dut1: dut1,
      locked: false,
      deltaT: (eng && Number.isFinite(eng.deltaT)) ? eng.deltaT : (leapSec + LEAP_TO_TT_OFFSET - dut1),
      sourceLabel: eng ? eng.label : 'تخمینی (داخلی ماڈل)'
    };
  }
  window.getHistoricalUtcDefaults = getHistoricalUtcDefaults;

  function syncLeapLockState(dtOverride) {
    const leapInput = document.getElementById('in-leap_sec');
    const dut1Input = document.getElementById('in-dut1');
    if (!leapInput) return false;

    const dt = dtOverride || (typeof window.resolveDateTime === 'function' ? window.resolveDateTime() : null);
    const info = getHistoricalUtcDefaults(dt);
    const locked = Boolean(info.locked);

    leapInput.readOnly = locked;
    leapInput.classList.toggle('is-user-input', !locked);

    if (locked) {
      leapInput.value = String(info.leapSec !== null ? info.leapSec : 37);
      leapInput.dataset.autoFilled = 'true';
    }

    if (!dt || !dt.valid || !dt.ut) return locked;

    const dateKey = dt.ut.year * 10000 + dt.ut.month * 100 + dt.ut.day;

    // ابتدائی لوڈ پر لوکل اسٹوریج سے محفوظ قدروں کو چھیڑے بغیر صرف ریفرنس ریکارڈ کریں
    if (!hasInitializedUtcSync) {
      hasInitializedUtcSync = true;
      lastSyncedEra = info.era;
      lastSyncedDefaultLeap = info.leapSec;
      lastSyncedDefaultDut1 = info.dut1;
      lastSyncedDateKey = dateKey;
      return locked;
    }

    if (info.era === 'utc' || info.era === 'continuous') {
      if (info.era === 'utc') {
        const leapStr = String(info.leapSec);
        if (info.leapSec !== lastSyncedDefaultLeap || leapInput.dataset.autoFilled === 'true') {
          leapInput.value = leapStr;
          leapInput.dataset.autoFilled = 'true';
        }
      }

      if (dut1Input) {
        const dut1Str = formatDut1Default(info.dut1);
        const defaultChanged = info.dut1 !== lastSyncedDefaultDut1;
        const periodChanged = dateKey !== lastSyncedDateKey || info.era !== lastSyncedEra;
        if (dut1Input.dataset.autoFilled === 'true' || (periodChanged && defaultChanged)) {
          dut1Input.value = dut1Str;
          dut1Input.dataset.autoFilled = 'true';
        }
      }
    }

    lastSyncedEra = info.era;
    lastSyncedDefaultLeap = info.leapSec;
    lastSyncedDefaultDut1 = info.dut1;
    lastSyncedDateKey = dateKey;
    return locked;
  }
  window.syncLeapLockState = syncLeapLockState;

  function autoDT(silent) {
    const isSilent = silent === true;
    const leapInput = document.getElementById('in-leap_sec');
    const dut1Input = document.getElementById('in-dut1');
    const deltaInput = document.getElementById('in-delta');
    if (!leapInput || !deltaInput) return;

    const dt = typeof window.resolveDateTime === 'function' ? window.resolveDateTime() : null;
    if (dt && !dt.valid) {
      if (!isSilent) notifyToast('تاریخ یا وقت کا اندراج درست نہیں ہے');
      return;
    }

    syncLeapLockState(dt);
    const info = getHistoricalUtcDefaults(dt);

    // 1. 1972 سے پہلے اور قبلِ مسیح کی تاریخیں: USNO تاریخی جدول یا NASA ماڈل
    if (info.era === 'pre1972' && dt && dt.valid) {
      const estDeltaT = Number.isFinite(info.deltaT)
        ? info.deltaT
        : calcAstronomicalDeltaT(getDecimalYearFromDateTime(dt));
      leapInput.value = '0';
      leapInput.dataset.autoFilled = 'true';
      if (dut1Input) {
        dut1Input.value = '0';
        dut1Input.dataset.autoFilled = 'true';
      }
      deltaInput.value = formatFixedClean(estDeltaT, DECIMAL_PLACES);
      deltaInput.dataset.autoFilled = 'true';
      if (!isSilent) {
        const tag = info.sourceLabel ? ' (' + info.sourceLabel + ')' : ' (تاریخی)';
        notifyToast('ΔT' + tag + ' = ' + deltaInput.value + ' s');
      }
      return;
    }

    // 2. 1972 اور بعد کی تاریخیں: تینوں خانے خودکار ڈیٹابیس/ماڈل سے سیٹ کریں
    const validLeap = info.leapSec !== null ? info.leapSec : 37;
    const validDut1 = info.dut1 !== null ? info.dut1 : 0;
    const deltaT = Number.isFinite(info.deltaT)
      ? info.deltaT
      : (validLeap + LEAP_TO_TT_OFFSET - validDut1);

    leapInput.value = String(validLeap);
    leapInput.dataset.autoFilled = 'true';

    if (dut1Input) {
      dut1Input.value = formatDut1Default(validDut1);
      dut1Input.dataset.autoFilled = 'true';
    }

    deltaInput.value = formatFixedClean(deltaT, DECIMAL_PLACES);
    deltaInput.dataset.autoFilled = 'true';

    if (!isSilent) {
      const srcTag = info.sourceLabel ? ' (' + info.sourceLabel + ')' : '';
      notifyToast('ΔT' + srcTag + ' = ' + deltaInput.value + ' s');
    }
  }
  window.autoDT = autoDT;

  const FIELD_DEFAULTS = {
    id: '',
    name: '',
    label: '',
    sym: '',
    mode: 'output',
    inputType: 'text',
    dataType: 'text',
    defaultValue: '',
    readOnly: null,
    inputMode: '',
    placeholder: '',
    min: null,
    max: null,
    step: null,
    maxLength: null,
    disabled: false,
    required: false,
    dir: '',
    form: '',
    secCol: false,
    wideTag: false,
    actionBtnText: '',
    onAction: null
  };

  const PAGE_SCHEMAS = {
    sun: {
      accent: '#d97706',
      tint: 'rgba(245, 158, 11, 0.08)',
      border: 'rgba(245, 158, 11, 0.34)',
      fields: [
        { id: 'out-SunGHA', name: 'SunGHA', label: 'زاویۂ ساعت از گرینچ بہ جانب غربی', sym: 'GHA', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-SunSHA', name: 'SunSHA', label: 'زاویۂ ساعت از اعتدال ربیعی بہ جانب غربی', sym: 'SHA', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-SunDEC', name: 'SunDEC', label: 'میل شمس', sym: 'Dec', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-EOT', name: 'EOT', label: 'تعدیلِ ایام', sym: 'EOT', mode: 'output', inputType: 'text', dataType: 'time', defaultValue: '', secCol: false },
        { id: 'out-SunSD', name: 'SunSD', label: 'نصف قطر', sym: 'SD', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-SunHP', name: 'SunHP', label: 'اختلاف منظر', sym: 'HP', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-lambda', name: 'lambda', label: 'تقویم شمس', sym: 'Lambda', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-DayOfWeek', name: 'DayOfWeek', label: 'دن', sym: 'Day', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: true },
        { id: 'out-LunarDist', name: 'LunarDist', label: 'بُعدِ قمر از شمس', sym: 'L.Dist', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-UrduDayOfWeek', name: 'UrduDayOfWeek', label: 'یوم', sym: 'UrduDay', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: true }
      ]
    },

    moon: {
      accent: '#4f46e5',
      tint: 'rgba(99, 102, 241, 0.08)',
      border: 'rgba(99, 102, 241, 0.34)',
      fields: [
        { id: 'out-MoonGHA', name: 'MoonGHA', label: 'زاویۂ ساعت از گرینچ بہ جانب غربی', sym: 'GHA', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-MoonSHA', name: 'MoonSHA', label: 'زاویۂ ساعت از اعتدال ربیعی بہ جانب غربی', sym: 'SHA', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-MoonDEC', name: 'MoonDEC', label: 'میل قمر', sym: 'Dec', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-Moonillum', name: 'Moonillum', label: 'روشن حصہ', sym: 'Phase', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: false },
        { id: 'out-MoonSD', name: 'MoonSD', label: 'نصف قطر', sym: 'SD', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-MoonHP', name: 'MoonHP', label: 'اختلاف منظر', sym: 'HP', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-lambdaMapp', name: 'lambdaMapp', label: 'تقویم قمر', sym: 'LambdaMapp', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-elong', name: 'elong', label: 'فصل نیرین', sym: 'Elong_Δλ', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-NewMoon', name: 'NewMoon', label: 'قران نیرین', sym: 'NewMoon', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: false }
      ]
    },

    aries: {
      accent: '#059669',
      tint: 'rgba(16, 185, 129, 0.08)',
      border: 'rgba(16, 185, 129, 0.34)',
      fields: [
        { id: 'out-Aries', name: 'Aries', label: 'زاویۂ ساعت از گرینچ بہ جانب غربی', sym: 'GHA Aries', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false, wideTag: true }
      ]
    },

    polaris: {
      accent: '#0284c7',
      tint: 'rgba(14, 165, 233, 0.08)',
      border: 'rgba(14, 165, 233, 0.34)',
      fields: [
        { id: 'out-PolarisGHA', name: 'PolarisGHA', label: 'زاویۂ ساعت از گرینچ بہ جانب غربی', sym: 'GHA', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-PolarisSHA', name: 'PolarisSHA', label: 'زاویۂ ساعت از اعتدال ربیعی بہ جانب غربی', sym: 'SHA', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-PolarisDEC', name: 'PolarisDEC', label: 'میل قطبی', sym: 'Dec', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false }
      ]
    },

    misc: {
      accent: '#7c3aed',
      tint: 'rgba(139, 92, 246, 0.08)',
      border: 'rgba(139, 92, 246, 0.34)',
      fields: [
        { id: 'out-SidTapp', name: 'SidTapp', label: 'ظاہری نجمی وقت', sym: 'GAST', mode: 'output', inputType: 'text', dataType: 'time', defaultValue: '', secCol: false },
        { id: 'out-SidTmean', name: 'SidTmean', label: 'وسطی نجمی وقت', sym: 'GMST', mode: 'output', inputType: 'text', dataType: 'time', defaultValue: '', secCol: false },
        { id: 'out-EoEquin', name: 'EoEquin', label: 'تعدیلِ اعتدالین', sym: 'Eq.Eqx', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: false },
        { id: 'out-obliq', name: 'obliq', label: 'میلِ کلی وسطی', sym: 'MeanObl', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-trueobliq', name: 'trueobliq', label: 'میلِ کلی حقیقی', sym: 'TrueObl', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'out-JulianDay', name: 'JulianDay', label: 'جولین دن', sym: 'JD', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: false },
        { id: 'out-JulianEphemDay', name: 'JulianEphemDay', label: 'زیجی جولین دن', sym: 'JDE', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: false },
        { id: 'out-dpsi', name: 'dpsi', label: 'ترنح طولی', sym: 'dPsi', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: true },
        { id: 'out-deps', name: 'deps', label: 'ترنح میلی', sym: 'dEps', mode: 'output', inputType: 'text', dataType: 'text', defaultValue: '', secCol: true }
      ]
    },

    calc: {
      accent: '#ea580c',
      tint: 'rgba(234, 88, 12, 0.08)',
      border: 'rgba(234, 88, 12, 0.34)',
      fields: []
    },

    formulas: {
      accent: '#0d9488',
      tint: 'rgba(13, 148, 136, 0.08)',
      border: 'rgba(13, 148, 136, 0.34)',
      fields: []
    },

    settings: {
      accent: '#2563eb',
      tint: 'rgba(37, 99, 235, 0.1)',
      border: 'rgba(37, 99, 235, 0.35)',
      fields: [
        { id: 'in-dut1', name: 'dut1', label: 'فرق گردش (سیکنڈز)', sym: 'DUT1', mode: 'input', inputType: 'text', dataType: 'number', defaultValue: '0', inputMode: 'decimal', secCol: true, section: 'وقت کے پیرامیٹرز (دستی / خودکار)' },
        { id: 'in-leap_sec', name: 'leap_sec', label: 'لیپ سیکنڈز', sym: 'LeapSec', mode: 'input', inputType: 'text', dataType: 'number', defaultValue: '37', inputMode: 'numeric', secCol: true },
        { id: 'in-delta', name: 'delta', label: 'ΔT', sym: 'DeltaT', mode: 'input', inputType: 'text', dataType: 'number', defaultValue: '', inputMode: 'decimal', secCol: false, actionBtnText: 'Get', onAction: () => autoDT(false) },
        { id: 'in-tempc', name: 'tempc', label: 'ٹمپریچر', sym: 'TempC', mode: 'input', inputType: 'text', dataType: 'number', defaultValue: '12.714', inputMode: 'decimal', secCol: true, section: 'مقام اور ماحولیاتی سیٹنگز' },
        { id: 'in-mbar', name: 'mbar', label: 'پریشر', sym: 'Pressure', mode: 'input', inputType: 'text', dataType: 'number', defaultValue: '1010.0', inputMode: 'decimal', secCol: true },
        { id: 'out-TrueRefr', name: 'TrueRefr', label: 'انکسار حقیقی', sym: 'RefrTrue', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: true },
        { id: 'out-AppRefr', name: 'AppRefr', label: 'انکسار مرئی', sym: 'RefrApp', mode: 'output', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: true },
        { id: 'in-zenith', name: 'zenith', label: 'بُعدِ سمتی', sym: 'Zenith', mode: 'input', inputType: 'text', dataType: 'angle', defaultValue: '90', secCol: false, actionBtnText: 'Sun', onAction: function (e) { if (typeof window.GetZenithAction === 'function') window.GetZenithAction(e && e.currentTarget); } },
        { id: 'in-long', name: 'long', label: 'طولِ مقام', sym: 'Longitude', mode: 'input', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'in-lat', name: 'lat', label: 'عرضِ مقام', sym: 'Latitude', mode: 'input', inputType: 'text', dataType: 'angle', defaultValue: '', secCol: false },
        { id: 'in-gmt', name: 'gmt', label: 'معیاری وقت', sym: 'GMT', mode: 'input', inputType: 'text', dataType: 'number', defaultValue: '', inputMode: 'decimal', secCol: true },
        { id: 'in-height', name: 'height', label: 'بلندی (فٹ)', sym: 'Elev ft', mode: 'input', inputType: 'text', dataType: 'number', defaultValue: '', inputMode: 'decimal', secCol: true }
      ]
    }
  };

  function injectStyles() {
    if (document.getElementById('zij-fields-style')) return;
    const style = document.createElement('style');
    style.id = 'zij-fields-style';
    style.textContent = `
      .zij-fields-list {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }

      @media (min-width: 780px) {
        .zij-fields-list {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px 12px;
        }
      }

      .zij-sec-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .zij-field-strip {
        direction: ltr;
        display: flex;
        align-items: stretch;
        background: var(--bg-surface);
        border: 1.3px solid var(--zij-border, var(--border-color));
        border-radius: 11px;
        overflow: hidden;
        min-width: 0;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      .zij-field-strip:focus-within {
        border-color: var(--zij-accent, var(--primary));
        box-shadow: 0 0 0 2px var(--zij-tint, var(--primary-soft));
      }

      .zij-eng-tag {
        flex: 0 0 92px;
        width: 92px;
        padding: 0 6px;
        background: var(--zij-accent, var(--primary));
        color: #ffffff;
        font-family: var(--font-mono);
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.02em;
        direction: ltr;
        display: flex;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
        user-select: none;
        transition: filter 0.12s ease, transform 0.1s ease;
      }

      .zij-eng-tag.wide-tag {
        flex: 0 0 98px;
        width: 98px;
      }

      .zij-sec-grid .zij-eng-tag {
        flex: 0 0 66px;
        width: 66px;
        font-size: 0.68rem;
        padding: 0 4px;
      }

      .zij-eng-tag:hover { filter: brightness(1.08); }
      .zij-eng-tag:active { filter: brightness(0.9); }

      .zij-out-input {
        flex: 1 1 auto;
        width: 100%;
        min-width: 0;
        height: 42px;
        padding: 0 10px;
        border: none;
        background: transparent;
        font-family: var(--font-mono);
        font-size: 0.94rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--text-primary);
        text-align: center;
        outline: none;
        cursor: pointer;
        appearance: textfield;
        -moz-appearance: textfield;
      }

      .zij-out-input::-webkit-outer-spin-button,
      .zij-out-input::-webkit-inner-spin-button {
        -webkit-appearance: none;
        margin: 0;
      }

      .zij-out-input.is-user-input {
        background: var(--bg-input, rgba(15, 23, 42, 0.02));
        cursor: text;
      }

      .zij-out-input:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      .zij-sec-grid .zij-out-input {
        padding: 0 6px;
        font-size: 0.85rem;
      }

      .zij-out-input:placeholder-shown {
        font-family: var(--font-urdu);
        font-size: 0.84rem;
        font-weight: 600;
        text-align: right;
        direction: rtl;
      }

      .zij-sec-grid .zij-out-input:placeholder-shown {
        font-size: 0.76rem;
      }

      .zij-out-input::placeholder {
        font-family: var(--font-urdu);
        font-size: 0.84rem;
        font-weight: 600;
        color: var(--text-muted);
        opacity: 0.85;
      }

      .zij-sec-grid .zij-out-input::placeholder {
        font-size: 0.76rem;
      }

      .zij-elev-check-wrap {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 8px;
        border: 1px solid rgba(37, 99, 235, 0.35);
        background: var(--bg-surface);
        cursor: pointer;
        user-select: none;
        transition: border-color 0.15s ease, background-color 0.15s ease;
      }

      .zij-elev-check-wrap:hover {
        border-color: var(--primary);
        background: var(--primary-soft);
      }

      .zij-elev-checkbox {
        width: 15px;
        height: 15px;
        margin: 0;
        accent-color: var(--primary);
        cursor: pointer;
      }

      .zij-inline-action-btn {
        flex: 0 0 auto;
        height: 42px;
        padding: 0 11px;
        border: none;
        border-left: 1px solid rgba(255, 255, 255, 0.22);
        background: var(--zij-accent, var(--primary));
        color: #ffffff;
        font-family: var(--font-mono);
        font-size: 0.76rem;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        transition: filter 0.12s ease, transform 0.1s ease;
      }

      .zij-inline-action-btn:hover { filter: brightness(1.08); }
      .zij-inline-action-btn:active { filter: brightness(0.92); }
      
      
      
      
      
            .zij-inline-action-btn:hover { filter: brightness(1.08); }
      .zij-inline-action-btn:active { filter: brightness(0.92); }

      .zij-burj-badge {
        flex: 0 0 auto;
        min-width: 56px;
        padding: 0 9px;
        display: none;
        align-items: center;
        justify-content: center;
        background: var(--zij-tint, var(--primary-soft));
        border-left: 1px solid var(--zij-border, var(--border-color));
        color: var(--zij-accent, var(--primary));
        font-family: var(--font-urdu);
        font-size: 0.84rem;
        font-weight: 700;
        direction: rtl;
        white-space: nowrap;
        user-select: none;
      }

      .zij-burj-badge.has-burj {
        display: inline-flex;
      }
    `;
    document.head.appendChild(style);
  }
  

  function ensureFormsExist() {
    const main = document.getElementById('mainContent') || document.body;

    if (!document.forms['InForm']) {
      const inForm = document.createElement('form');
      inForm.name = 'InForm';
      inForm.id = 'InForm';
      main.prepend(inForm);
    } else if (!document.forms['InForm'].id) {
      document.forms['InForm'].id = 'InForm';
    }

    if (!document.forms['OutForm']) {
      const outForm = document.createElement('form');
      outForm.name = 'OutForm';
      outForm.id = 'OutForm';
      main.appendChild(outForm);
    } else if (!document.forms['OutForm'].id) {
      document.forms['OutForm'].id = 'OutForm';
    }
  }

  function copyFieldValue(inputEl) {
    if (!inputEl || !inputEl.value) return;
    const text = inputEl.value;

    const onCopied = () => notifyToast('کاپی: ' + text);

    const fallbackCopy = () => {
      try {
        inputEl.focus();
        inputEl.select();
        if (inputEl.type === 'text' && typeof inputEl.setSelectionRange === 'function') {
          inputEl.setSelectionRange(0, text.length);
        }
        if (document.execCommand('copy')) {
          onCopied();
        }
      } catch (e) {}
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onCopied).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  function normalizeField(rawField) {
    const cfg = Object.assign({}, FIELD_DEFAULTS, rawField || {});
    const isInput = cfg.mode === 'input';
    const isReadOnly = typeof cfg.readOnly === 'boolean' ? cfg.readOnly : !isInput;
    const defVal = cfg.defaultValue !== undefined && cfg.defaultValue !== null
      ? String(cfg.defaultValue)
      : '';

    return {
      id: cfg.id || ((isInput ? 'in-' : 'out-') + cfg.name),
      name: cfg.name,
      label: cfg.label,
      sym: cfg.sym,
      mode: isInput ? 'input' : 'output',
      isInput: isInput,
      readOnly: isReadOnly,
      inputType: cfg.inputType || 'text',
      dataType: cfg.dataType || (cfg.inputType === 'number' ? 'number' : 'text'),
      defaultValue: defVal,
      inputMode: cfg.inputMode || (cfg.inputType === 'number' ? 'decimal' : ''),
      placeholder: cfg.placeholder || cfg.label,
      min: cfg.min,
      max: cfg.max,
      step: cfg.step,
      maxLength: cfg.maxLength,
      disabled: Boolean(cfg.disabled),
      required: Boolean(cfg.required),
      dir: cfg.dir || '',
      form: cfg.form || (isInput ? 'InForm' : 'OutForm'),
      secCol: Boolean(cfg.secCol),
      wideTag: Boolean(cfg.wideTag),
      actionBtnText: cfg.actionBtnText || '',
      onAction: typeof cfg.onAction === 'function' ? cfg.onAction : null
    };
  }

  function createFieldStrip(rawField) {
    const field = normalizeField(rawField);

    const strip = document.createElement('div');
    strip.className = 'zij-field-strip';

    const engTag = document.createElement('span');
    engTag.className = 'zij-eng-tag' + (field.wideTag ? ' wide-tag' : '');
    engTag.dataset.fieldSym = field.name;
    engTag.textContent = field.sym;
    engTag.title = field.label;
    engTag.setAttribute('role', 'button');
    engTag.setAttribute('tabindex', '0');
    engTag.addEventListener('click', () => notifyToast(engTag.title));
    engTag.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        notifyToast(engTag.title);
      }
    });

    const inp = document.createElement('input');
    inp.type = field.inputType;
    inp.id = field.id;
    inp.name = field.name;
    inp.setAttribute('form', field.form);
    inp.readOnly = field.readOnly;
    inp.disabled = field.disabled;
    inp.required = field.required;
    inp.className = 'zij-out-input' + (!field.readOnly ? ' is-user-input' : '');
    inp.placeholder = field.placeholder;
    inp.value = field.defaultValue;
    inp.defaultValue = field.defaultValue;
    inp.dataset.defaultValue = field.defaultValue;
    inp.dataset.fieldType = field.dataType;
    inp.dataset.fieldMode = field.mode;

    if (!field.readOnly) {
      inp.dataset.userInput = 'true';
    }
    if (field.inputMode) {
      inp.setAttribute('inputmode', field.inputMode);
    }
    if (field.dir) {
      inp.dir = field.dir;
    }
    if (field.min !== null && field.min !== undefined && field.min !== '') {
      inp.min = String(field.min);
    }
    if (field.max !== null && field.max !== undefined && field.max !== '') {
      inp.max = String(field.max);
    }
    if (field.step !== null && field.step !== undefined && field.step !== '') {
      inp.step = String(field.step);
    }
    if (field.maxLength !== null && field.maxLength !== undefined && field.maxLength !== '') {
      inp.maxLength = Number(field.maxLength);
    }

    inp.setAttribute('aria-label', field.label + (field.sym ? ' (' + field.sym + ')' : ''));

    if (field.readOnly) {
      inp.addEventListener('click', () => copyFieldValue(inp));
    } else if (field.name === 'leap_sec' || field.name === 'dut1') {
      inp.addEventListener('input', () => {
        inp.dataset.autoFilled = 'false';
        const leapEl = document.getElementById('in-leap_sec');
        const dut1El = document.getElementById('in-dut1');
        const deltaEl = document.getElementById('in-delta');
        if (!deltaEl) return;
        const lVal = leapEl ? parseNumberOrExpr(leapEl.value) : NaN;
        const uVal = dut1El ? parseNumberOrExpr(dut1El.value) : NaN;
        if (Number.isFinite(lVal) && Number.isFinite(uVal)) {
          deltaEl.value = formatFixedClean(lVal + LEAP_TO_TT_OFFSET - uVal, DECIMAL_PLACES);
          deltaEl.dataset.autoFilled = 'false';
        }
      });
    } else if (field.name === 'delta') {
      inp.addEventListener('input', () => {
        inp.dataset.autoFilled = 'false';
      });
    } else if (field.name === 'zenith' || field.name === 'tempc' || field.name === 'mbar' || field.name === 'height') {
      inp.addEventListener('input', () => {
        if (typeof window.CalcRefraction === 'function') {
          window.CalcRefraction();
        }
      });
    }

    strip.appendChild(engTag);
    strip.appendChild(inp);
    
    
    
    
    
        if (field.name === 'lambda' || field.name === 'lambdaMapp') {
      const burjBadge = document.createElement('span');
      burjBadge.className = 'zij-burj-badge';
      burjBadge.id = 'burj-' + field.name;
      burjBadge.setAttribute('aria-label', 'برج');
      strip.appendChild(burjBadge);
    }





    if (field.actionBtnText && field.onAction) {
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'zij-inline-action-btn';
      actionBtn.textContent = field.actionBtnText;
      actionBtn.addEventListener('click', field.onAction);
      strip.appendChild(actionBtn);
    }

    return strip;
  }

  function isSettingsPageActive() {
    if (window.currentAppPage === 'settings') return true;
    const settingsPage = document.getElementById('page-settings');
    return Boolean(settingsPage && settingsPage.classList.contains('active'));
  }

  function injectSettingsUnitCheckboxInHeader(pageKey) {
    const hdr = document.getElementById('fixedCardHeader');
    if (!hdr) return;

    const existing = hdr.querySelector('.zij-elev-check-wrap');
    if (existing) existing.remove();

    const isSettings = pageKey ? pageKey === 'settings' : isSettingsPageActive();
    if (!isSettings) return;

    const label = document.createElement('label');
    label.className = 'zij-elev-check-wrap';
    label.title = 'چیکڈ: فٹ (ft) | ان چیک: میٹر (m)';
    label.setAttribute('aria-label', 'بلندی اکائی فٹ یا میٹر');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = 'elev-ft-checkbox';
    checkbox.className = 'zij-elev-checkbox';
    checkbox.defaultChecked = true;
    checkbox.checked = currentElevUnit === 'ft';

    checkbox.addEventListener('change', (e) => {
      setElevationUnit(e.target.checked ? 'ft' : 'm', true);
    });

    label.appendChild(checkbox);

    const saveBtn = hdr.querySelector('.btn-save-svg');
    if (saveBtn && saveBtn.parentNode) {
      saveBtn.insertAdjacentElement('beforebegin', label);
    } else {
      const leftSlot = hdr.querySelector('.card-header-left');
      if (leftSlot) {
        leftSlot.appendChild(label);
      } else {
        hdr.appendChild(label);
      }
    }
  }

  function hookHostSettingsFunctions() {
    if (typeof window.updateCardHeader === 'function' && !window.updateCardHeader._zijWrapped) {
      const originalUpdateHeader = window.updateCardHeader;
      const wrappedUpdateHeader = function (pageKey) {
        const res = originalUpdateHeader.apply(this, arguments);
        injectSettingsUnitCheckboxInHeader(pageKey);
        if (pageKey === 'settings') syncLeapLockState();
        return res;
      };
      wrappedUpdateHeader._zijWrapped = true;
      window.updateCardHeader = wrappedUpdateHeader;
    }

    if (typeof window.applySettingsState === 'function' && !window.applySettingsState._zijWrapped) {
      const originalApplyState = window.applySettingsState;
      const wrappedApplyState = function () {
        const res = originalApplyState.apply(this, arguments);
        syncElevUnitFromHidden();
        syncLeapLockState();
        return res;
      };
      wrappedApplyState._zijWrapped = true;
      window.applySettingsState = wrappedApplyState;
    }

    if (typeof window.confirmFactoryReset === 'function' && !window.confirmFactoryReset._zijWrapped) {
      const originalReset = window.confirmFactoryReset;
      const wrappedReset = function () {
        const res = originalReset.apply(this, arguments);
        syncElevUnitFromHidden();
        hasInitializedUtcSync = false;
        lastSyncedEra = null;
        lastSyncedDefaultLeap = null;
        lastSyncedDefaultDut1 = null;
        lastSyncedDateKey = null;
        syncLeapLockState();
        return res;
      };
      wrappedReset._zijWrapped = true;
      window.confirmFactoryReset = wrappedReset;
    }
  }

  function syncSettingsWithStorage() {
    if (typeof window.loadSettingsFromStorage === 'function') {
      window.loadSettingsFromStorage();
      syncElevUnitFromHidden();
      return;
    }

    const page = document.getElementById('page-settings');
    if (!page) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          page.querySelectorAll('input, select, textarea').forEach((el, idx) => {
            const key = el.id || el.name || ('field_' + idx);
            if (Object.prototype.hasOwnProperty.call(saved, key)) {
              if (el.type === 'checkbox' || el.type === 'radio') {
                el.checked = Boolean(saved[key]);
              } else {
                el.value = saved[key];
              }
            }
          });
        }
      }
    } catch (e) {}

    syncElevUnitFromHidden();
  }

  function renderPageFields() {
    Object.keys(PAGE_SCHEMAS).forEach((pageKey) => {
      const container = document.getElementById('page-' + pageKey);
      if (!container) return;

      const schema = PAGE_SCHEMAS[pageKey];
      container.innerHTML = '';
      if (!schema.fields || schema.fields.length === 0) return;

      const wrapper = document.createElement('div');
      wrapper.style.setProperty('--zij-accent', schema.accent);
      wrapper.style.setProperty('--zij-tint', schema.tint);
      wrapper.style.setProperty('--zij-border', schema.border);
      wrapper.style.display = 'flex';
      wrapper.style.flexDirection = 'column';
      wrapper.style.gap = '8px';

      let currentGrid = null;
      let currentGridType = null;

      schema.fields.forEach((field) => {
        if (field.section) {
          const secHdr = document.createElement('div');
          secHdr.textContent = field.section;
          secHdr.style.cssText = 'font-size:0.78rem;font-weight:700;color:var(--text-muted);padding:4px 4px 0;margin-top:2px;';
          wrapper.appendChild(secHdr);
          currentGrid = null;
          currentGridType = null;
        }

        const targetType = field.secCol ? 'sec' : 'normal';
        if (!currentGrid || currentGridType !== targetType) {
          currentGrid = document.createElement('div');
          currentGrid.className = targetType === 'sec' ? 'zij-sec-grid' : 'zij-fields-list';
          currentGridType = targetType;
          wrapper.appendChild(currentGrid);
        }
        currentGrid.appendChild(createFieldStrip(field));
      });

      // بلندی کی اکائی (فٹ/میٹر) کو سیٹنگز کے لوکل اسٹوریج، غیر محفوظ انتباہ اور فیکٹری ری سیٹ کے ساتھ منسلک رکھنے والا مخفی کنٹرول
      if (pageKey === 'settings') {
        const hiddenElevState = document.createElement('input');
        hiddenElevState.type = 'checkbox';
        hiddenElevState.id = ELEV_STATE_ID;
        hiddenElevState.name = 'elev_ft';
        hiddenElevState.defaultChecked = true;
        hiddenElevState.checked = currentElevUnit === 'ft';
        hiddenElevState.hidden = true;
        hiddenElevState.setAttribute('aria-hidden', 'true');
        hiddenElevState.tabIndex = -1;
        wrapper.appendChild(hiddenElevState);
      }

      container.appendChild(wrapper);
    });

    syncSettingsWithStorage();
    injectSettingsUnitCheckboxInHeader();
    syncLeapLockState();
  }

  function runInitialAutoSolve() {
    if (hasRunInitialSolve) return;
    hasRunInitialSolve = true;

    hookHostSettingsFunctions();
    syncSettingsWithStorage();
    injectSettingsUnitCheckboxInHeader();
    syncLeapLockState();

    // اگر لوکل اسٹوریج سے ΔT (in-delta) محفوظ نہ آیا ہو تبھی Get (autoDT) خاموشی سے چلائیں
    const deltaEl = document.getElementById('in-delta');
    const hasSavedDelta = Boolean(deltaEl && deltaEl.value.trim() !== '');
    if (!hasSavedDelta) {
      autoDT(true);
    }

    // آخر میں مین حل خودکار چلائیں (جس کے اندر CalcRefraction بھی اپڈیٹ ہو جائے گا)
    if (typeof window.runMain === 'function') {
      window.runMain();
    } else if (typeof window.CalcRefraction === 'function') {
      window.CalcRefraction();
    }
  }

  function init() {
    injectStyles();
    ensureFormsExist();
    hookHostSettingsFunctions();
    renderPageFields();
    window.addEventListener('zij-iers-ready', () => syncLeapLockState());

    if (document.readyState === 'complete') {
      setTimeout(runInitialAutoSolve, 0);
    } else {
      window.addEventListener('load', () => setTimeout(runInitialAutoSolve, 0), { once: true });
    }
  }

  window.ZijFields = {
    defaults: FIELD_DEFAULTS,
    schemas: PAGE_SCHEMAS,
    render: renderPageFields,
    syncSettings: syncSettingsWithStorage,
    syncLeapLockState: syncLeapLockState,
    getHistoricalUtcDefaults: getHistoricalUtcDefaults,
    calcAstronomicalDeltaT: calcAstronomicalDeltaT,
    autoDT: autoDT,
    setElevationUnit: setElevationUnit
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
