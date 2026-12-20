/**
 * myRunner.js
 * مین پروگرام (Main) کو رن کرنے کے لیے ضروری مددگار، تاریخ و وقت ایڈجسٹمنٹ،
 * GMT تفریق، 1582 جولین/گریگورین JD/JDE، ویلیڈیشن، سائنسی ترقیم اور فارمیٹنگ فنکشنز
 * index.html، myIersEngine.js، myFields.js اور myAlert-card.js کے ساتھ خودکار ہم آہنگ
 */
(function () {
  'use strict';

  const DEFAULT_DECIMALS = 3;
  const DELTA_DECIMALS = 4;
  const ZERO_EPS = 0.00005;
  const ANGLE_DECIMAL_PLACES = 6;
  const LEAP_TO_TT_OFFSET = 32.184;
  const UTC_ERA_START_JD = 2441317.5;  // 1 جنوری 1972، 00:00:00 UT
  const CONTINUOUS_UTC_JD = 2461545.5; // 20 مئی 2027، 00:00:00 UT
  const GREGORIAN_START_Z = 2299161;   // 1582-10-15 00:00 UT (JD = 2299160.5)
  const STORAGE_KEY_FORMAT = 'zij_angle_format_v1';
  const STORAGE_KEY_SETTINGS = 'zij_settings_data_v1';
  const DEFAULT_FORMAT_CONFIG = {
    mode: 'dms',
    degSym: '°',
    minSym: '′',
    secSym: '″',
    timeHourSym: ':',
    timeMinSym: ':',
    timeSecSym: ''
  };

  const PURE_SCI_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)[eE][+-]?\d+$/;
  const EMBEDDED_SCI_RE = /(^|[^A-Za-z0-9_.])([+-]?(?:\d+(?:\.\d+)?|\.\d+)[eE][+-]?\d+)(?![A-Za-z0-9_.])/g;
  const NEG_ZERO_RE = /^-0(?:\.0+)?$/;

  const NUMERIC_SETTINGS_FIELDS = ['dut1', 'leap_sec', 'delta', 'tempc', 'mbar', 'height'];
  const ANGLE_SETTINGS_FIELDS = ['zenith', 'long', 'lat'];

  let isRunningFromRunner = false;
  let lastCalculation = null;

  // ================= 1. اطلاعات اور الرٹ =================
  function notifyToast(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  if (typeof window.showToast !== 'function') {
    window.showToast = notifyToast;
  }

  function showErrorNotice(messages, title = 'اندراج میں خطا') {
    const list = Array.isArray(messages) ? messages.filter(Boolean) : [messages].filter(Boolean);
    if (list.length === 0) return;

    if (typeof window.showAlertCard === 'function') {
      window.showAlertCard({
        type: 'error',
        title: title,
        message: list
      });
    } else {
      notifyToast(list[0]);
    }
  }

  function showWarningNotice(messages, title = 'تنبیہ') {
    const list = Array.isArray(messages) ? messages.filter(Boolean) : [messages].filter(Boolean);
    if (list.length === 0) return;

    if (typeof window.showAlertCard === 'function') {
      window.showAlertCard({
        type: 'warning',
        title: title,
        message: list
      });
    } else {
      notifyToast(list[0]);
    }
  }

  // ================= 2. ہندسوں کی یکسانی اور محفوظ ریاضیاتی پارسر =================
  function normalizeDigits(str) {
    return String(str)
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/٫/g, '.');
  }

  function toEvalSafeNumberString(num) {
    const n = Number(num);
    if (!Number.isFinite(n) || n === 0) return '0';
    return String(n);
  }

  function evalMathExpr(raw) {
    if (raw === null || raw === undefined) return NaN;
    if (typeof raw === 'number') return Number.isFinite(raw) ? (raw === 0 ? 0 : raw) : NaN;

    const s = normalizeDigits(raw)
      .replace(/[×✕✖]/g, '*')
      .replace(/[÷∕]/g, '/')
      .replace(/[−–—]/g, '-')
      .replace(/\s+/g, '');

    if (!s || !/^[0-9+\-*/().eE]+$/.test(s)) return NaN;

    let pos = 0;

    function parseExpression() {
      let val = parseTerm();
      while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
        const op = s[pos++];
        const right = parseTerm();
        if (!Number.isFinite(right)) return NaN;
        val = op === '+' ? val + right : val - right;
      }
      return val;
    }

    function parseTerm() {
      let val = parseUnary();
      while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
        const op = s[pos++];
        const right = parseUnary();
        if (!Number.isFinite(right)) return NaN;
        if (op === '/') {
          if (right === 0) return NaN;
          val /= right;
        } else {
          val *= right;
        }
      }
      return val;
    }

    function parseUnary() {
      if (s[pos] === '+') {
        pos++;
        return parseUnary();
      }
      if (s[pos] === '-') {
        pos++;
        const v = parseUnary();
        return Number.isFinite(v) ? -v : NaN;
      }
      return parsePrimary();
    }

    function parsePrimary() {
      if (s[pos] === '(') {
        pos++;
        const val = parseExpression();
        if (s[pos] !== ')') return NaN;
        pos++;
        return val;
      }

      const start = pos;
      let hasDigit = false;
      let hasDot = false;

      while (pos < s.length) {
        const ch = s[pos];
        if (ch >= '0' && ch <= '9') {
          hasDigit = true;
          pos++;
        } else if (ch === '.' && !hasDot) {
          hasDot = true;
          pos++;
        } else {
          break;
        }
      }

      if (!hasDigit) return NaN;

      // سائنسی ترقیم کا قوت نما (مثلاً 1.5e-7 یا 2E+3)
      if (pos < s.length && (s[pos] === 'e' || s[pos] === 'E')) {
        pos++;
        if (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
          pos++;
        }
        let hasExpDigit = false;
        while (pos < s.length && s[pos] >= '0' && s[pos] <= '9') {
          hasExpDigit = true;
          pos++;
        }
        if (!hasExpDigit) return NaN;
      }

      const num = Number(s.slice(start, pos));
      return Number.isFinite(num) ? num : NaN;
    }

    const result = parseExpression();
    if (pos !== s.length || !Number.isFinite(result)) return NaN;
    return result === 0 ? 0 : result;
  }
  window.evalMathExpr = evalMathExpr;

  function hasArithmeticOperator(raw, allowLeadingMinus = false) {
    const s = normalizeDigits(String(raw ?? '')).trim();
    if (!s) return false;
    const check = allowLeadingMinus ? s.replace(/^[−–—-]/, '') : s;
    return /[+\-−–—*/×✕✖÷∕()eE]/.test(check);
  }

  function snapInteger(val, eps = 1e-9) {
    const rounded = Math.round(val);
    return Math.abs(val - rounded) <= eps ? rounded : NaN;
  }

  // ================= 3. سخت زاویہ پارسر (ڈگری میں تبدیلی) =================
  function parseAnyAngleToDeg(str) {
    if (str === null || str === undefined) return null;
    let s = normalizeDigits(str).trim();
    if (!s) return null;

    s = s
      .replace(/[×✕✖]/g, '*')
      .replace(/[÷∕]/g, '/')
      .replace(/[−–—]/g, '-')
      .replace(/[˚º]/g, '°')
      .replace(/[′´’`]/g, "'")
      .replace(/[″˝”]/g, '"')
      .replace(/''/g, '"');

    // خالص اعشاری، صحیح یا سائنسی ترقیم والا عدد (مثلاً -9.176748327792405e-7)
    if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) {
      const n = Number(s);
      return Number.isFinite(n) ? (n === 0 ? 0 : n) : null;
    }

    const mathVal = evalMathExpr(s);
    if (Number.isFinite(mathVal)) return mathVal === 0 ? 0 : mathVal;

    let dirChar = '';
    const leadDir = s.match(/^([NSEWnsew])\s*/);
    const trailDir = s.match(/\s*([NSEWnsew])$/);
    if (leadDir && trailDir) return null;
    if (leadDir) {
      dirChar = leadDir[1].toUpperCase();
      s = s.slice(leadDir[0].length).trim();
    } else if (trailDir) {
      dirChar = trailDir[1].toUpperCase();
      s = s.slice(0, s.length - trailDir[0].length).trim();
    }
    if (!s) return null;

    let sign = 1;
    let hasExplicitSign = false;
    const signMatch = s.match(/^([+-])\s*/);
    if (signMatch) {
      hasExplicitSign = true;
      if (signMatch[1] === '-') sign = -1;
      s = s.slice(signMatch[0].length).trim();
    }
    if (hasExplicitSign && dirChar) return null;

    const finalSign = (dirChar === 'S' || dirChar === 'W') ? -1 : sign;

    if (dirChar) {
      if (/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) {
        const n = Number(s);
        if (!Number.isFinite(n)) return null;
        const res = finalSign * n;
        return res === 0 ? 0 : res;
      }
      const mv = evalMathExpr(s);
      if (Number.isFinite(mv)) {
        if (mv < 0) return null;
        const res = finalSign * mv;
        return res === 0 ? 0 : res;
      }
    }

    const NUM = '(?:\\d+(?:\\.\\d+)?|\\.\\d+)';

    const colonRe = new RegExp(`^(${NUM})\\s*:\\s*(${NUM})(?:\\s*:\\s*(${NUM}))?$`);
    const colonMatch = s.match(colonRe);
    if (colonMatch) {
      const dStr = colonMatch[1];
      const mStr = colonMatch[2];
      const sStr = colonMatch[3];
      const hasSec = sStr !== undefined;

      if (dStr.includes('.')) return null;
      if (hasSec && mStr.includes('.')) return null;

      const d = Number(dStr);
      const m = Number(mStr);
      const sec = hasSec ? Number(sStr) : 0;

      if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(sec)) return null;
      if (m >= 60 || sec >= 60) return null;

      const res = finalSign * (d + m / 60 + sec / 3600);
      return res === 0 ? 0 : res;
    }

    const tokenRe = new RegExp(`(${NUM})\\s*([°'"]?)`, 'g');
    const tokens = [];
    let consumed = 0;
    let match;

    while ((match = tokenRe.exec(s)) !== null) {
      if (s.slice(consumed, match.index).trim() !== '') return null;
      tokens.push({ raw: match[1], val: Number(match[1]), unit: match[2] });
      consumed = tokenRe.lastIndex;
    }
    if (s.slice(consumed).trim() !== '' || tokens.length === 0 || tokens.length > 3) {
      return null;
    }

    const SLOT_MAP = { '°': 0, "'": 1, '"': 2 };
    let prevSlot = -1;
    let d = 0, m = 0, sec = 0;

    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (!t.unit || !(t.unit in SLOT_MAP)) return null;
      if (!Number.isFinite(t.val)) return null;

      const slot = SLOT_MAP[t.unit];
      if (slot <= prevSlot) return null;
      if (i < tokens.length - 1 && t.raw.includes('.')) return null;

      if (slot === 0) d = t.val;
      else if (slot === 1) m = t.val;
      else sec = t.val;

      prevSlot = slot;
    }

    if (m >= 60 || sec >= 60) return null;

    const res = finalSign * (d + m / 60 + sec / 3600);
    return res === 0 ? 0 : res;
  }
  window.parseAnyAngleToDeg = parseAnyAngleToDeg;

  // ================= 4. 1582 جولین / گریگورین کیلنڈر، JD اور JDE =================
  function isGregorianBaseDate(year, month, day) {
    if (year > 1582) return true;
    if (year < 1582) return false;
    if (month > 10) return true;
    if (month < 10) return false;
    return day >= 15;
  }

  function calendarToJD(year, month, dayWithFraction, forceGregorian) {
    const useGregorian = typeof forceGregorian === 'boolean'
      ? forceGregorian
      : isGregorianBaseDate(year, month, dayWithFraction);

    let y = year;
    let m = month;
    if (m <= 2) {
      y -= 1;
      m += 12;
    }

    let B = 0;
    if (useGregorian) {
      const A = Math.floor(y / 100);
      B = 2 - A + Math.floor(A / 4);
    }

    return Math.floor(365.25 * (y + 4716))
      + Math.floor(30.6001 * (m + 1))
      + dayWithFraction + B - 1524.5;
  }
  window.calendarToJD = calendarToJD;

  function jdToCalendar(jd) {
    const jdPlus = jd + 0.5;
    const Z = Math.floor(jdPlus);
    const F = jdPlus - Z;

    let adjZ = Z;
    let msInDay = Math.round(F * 86400000);
    if (msInDay >= 86400000) {
      adjZ += Math.floor(msInDay / 86400000);
      msInDay = msInDay % 86400000;
    } else if (msInDay < 0) {
      const borrow = Math.ceil(-msInDay / 86400000);
      adjZ -= borrow;
      msInDay += borrow * 86400000;
    }

    // 4713 ق م سے بھی پہلے کے منفی Z کے لیے 4 سالہ جولین دور (1461 دن) کی درست شفٹ
    let shiftCycles = 0;
    let calcZ = adjZ;
    if (calcZ < 0) {
      shiftCycles = Math.ceil(-calcZ / 1461);
      calcZ += shiftCycles * 1461;
    }

    const isGregorian = adjZ >= GREGORIAN_START_Z;
    let A = calcZ;
    if (isGregorian) {
      const alpha = Math.floor((calcZ - 1867216.25) / 36524.25);
      A = calcZ + 1 + alpha - Math.floor(alpha / 4);
    }

    const B = A + 1524;
    const C = Math.floor((B - 122.1) / 365.25);
    const D = Math.floor(365.25 * C);
    const E = Math.floor((B - D) / 30.6001);

    const day = B - D - Math.floor(30.6001 * E);
    const month = E < 14 ? E - 1 : E - 13;
    const year = (month > 2 ? C - 4716 : C - 4715) - (shiftCycles * 4);

    const hour = Math.floor(msInDay / 3600000);
    const remAfterHour = msInDay % 3600000;
    const minute = Math.floor(remAfterHour / 60000);
    const remAfterMin = remAfterHour % 60000;
    const second = remAfterMin / 1000;

    return {
      year: year,
      month: month,
      day: day,
      hour: hour,
      minute: minute,
      second: second,
      isGregorian: isGregorian,
      calendarType: isGregorian ? 'gregorian' : 'julian'
    };
  }
  window.jdToCalendar = jdToCalendar;

  function formatYearPart(y) {
    const trunc = Math.trunc(y);
    return trunc < 0
      ? '-' + String(Math.abs(trunc)).padStart(4, '0')
      : String(trunc).padStart(4, '0');
  }

  function formatDateString(cal) {
    return `${formatYearPart(cal.year)}-${String(cal.month).padStart(2, '0')}-${String(cal.day).padStart(2, '0')}`;
  }

  function formatTimeString(cal) {
    const hh = String(cal.hour).padStart(2, '0');
    const mi = String(cal.minute).padStart(2, '0');
    const ss = cal.second.toFixed(DEFAULT_DECIMALS).padStart(3 + DEFAULT_DECIMALS, '0');
    return `${hh}:${mi}:${ss}`;
  }

  function getFormElement(fieldName) {
    const form = document.forms['InForm'];
    return (form && form.elements[fieldName])
      || document.getElementById('in-' + fieldName)
      || document.querySelector(`[name="${fieldName}"]`);
  }

  function getFormFieldValue(fieldName) {
    const el = getFormElement(fieldName);
    return el ? String(el.value ?? '').trim() : '';
  }

  function parseGmtValue(raw) {
    if (!raw) return 0;
    const mathVal = evalMathExpr(raw);
    if (Number.isFinite(mathVal)) return mathVal;
    const angleLike = parseAnyAngleToDeg(raw);
    return (angleLike !== null && Number.isFinite(angleLike)) ? angleLike : NaN;
  }

  // ================= 4B. خودکار DUT1، LeapSec اور ΔT سنک (صرف خالی اسٹوریج پر) =================
  function formatFixedDelta(val, places = DELTA_DECIMALS) {
    const fixed = Number(val).toFixed(places);
    return Number(fixed) === 0 ? (0).toFixed(places) : fixed;
  }

  function formatDut1Clean(val) {
    if (!Number.isFinite(val) || Math.abs(val) < ZERO_EPS) return '0';
    return formatFixedDelta(val, DELTA_DECIMALS);
  }

  function hasSavedTimeParams() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (!raw) return false;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return false;
      return (
        (saved['in-delta'] !== undefined && String(saved['in-delta']).trim() !== '') ||
        (saved['in-dut1'] !== undefined && String(saved['in-dut1']).trim() !== '') ||
        (saved['in-leap_sec'] !== undefined && String(saved['in-leap_sec']).trim() !== '')
      );
    } catch (e) {
      return false;
    }
  }

  function bindTimeParamEditTracking() {
    ['dut1', 'leap_sec', 'delta'].forEach((name) => {
      const el = getFormElement(name);
      if (!el || el._zijManualTrackBound) return;
      el.addEventListener('input', () => {
        el.dataset.autoFilled = 'false';
      });
      el._zijManualTrackBound = true;
    });
  }

  function isFieldUntouched(el, factoryDefault) {
    if (!el) return false;
    if (el.dataset.autoFilled === 'false') return false;
    if (el.dataset.autoFilled === 'true') return true;
    const raw = String(el.value ?? '').trim();
    if (raw === '' || raw === factoryDefault) return true;
    el.dataset.autoFilled = 'false';
    return false;
  }

  function autoSyncTimeParams(resolved) {
    if (!resolved || !resolved.valid || !Number.isFinite(resolved.jd)) return;
    if (hasSavedTimeParams()) return;
    bindTimeParamEditTracking();

    const dut1El = getFormElement('dut1');
    const leapEl = getFormElement('leap_sec');
    const deltaEl = getFormElement('delta');
    if (!dut1El && !leapEl && !deltaEl) return;

    let info = null;
    if (typeof window.getHistoricalUtcDefaults === 'function') {
      info = window.getHistoricalUtcDefaults(resolved);
    } else if (
      window.ZijIersEngine &&
      typeof window.ZijIersEngine.hasBundle === 'function' &&
      window.ZijIersEngine.hasBundle() &&
      typeof window.ZijIersEngine.getRecord === 'function'
    ) {
      const rec = window.ZijIersEngine.getRecord(resolved.jd);
      if (rec) {
        info = {
          era: resolved.jd < UTC_ERA_START_JD ? 'pre1972' : (resolved.jd >= CONTINUOUS_UTC_JD ? 'continuous' : 'utc'),
          leapSec: rec.leapSec,
          dut1: rec.dut1,
          deltaT: rec.deltaT,
          locked: resolved.jd >= CONTINUOUS_UTC_JD
        };
      }
    }
    if (!info) return;

    const leapUntouched = isFieldUntouched(leapEl, '37');
    const dut1Untouched = isFieldUntouched(dut1El, '0');
    const deltaUntouched = isFieldUntouched(deltaEl, '');

    if (info.era === 'utc' || info.era === 'continuous') {
      if (leapEl && (info.locked || leapUntouched) && info.leapSec !== null) {
        leapEl.value = String(info.leapSec);
        leapEl.dataset.autoFilled = 'true';
      }
      if (dut1El && dut1Untouched && Number.isFinite(info.dut1)) {
        dut1El.value = formatDut1Clean(info.dut1);
        dut1El.dataset.autoFilled = 'true';
      }
    }

    if (deltaEl && deltaUntouched) {
      let nextDelta = NaN;
      if (info.era === 'pre1972') {
        nextDelta = Number.isFinite(info.deltaT) ? info.deltaT : NaN;
      } else if (leapUntouched && dut1Untouched && Number.isFinite(info.deltaT)) {
        nextDelta = info.deltaT;
      } else {
        const lVal = leapEl ? evalMathExpr(leapEl.value) : info.leapSec;
        const uVal = dut1El ? evalMathExpr(dut1El.value) : info.dut1;
        if (Number.isFinite(lVal) && Number.isFinite(uVal)) {
          nextDelta = lVal + LEAP_TO_TT_OFFSET - uVal;
        }
      }
      if (Number.isFinite(nextDelta)) {
        deltaEl.value = formatFixedDelta(nextDelta, DELTA_DECIMALS);
        deltaEl.dataset.autoFilled = 'true';
        resolved.deltaT = nextDelta;
        resolved.jde = resolved.jd + (nextDelta / 86400);
      }
    }

    if (typeof window.refreshSettingsSnapshot === 'function') {
      window.refreshSettingsSnapshot();
    }
  }

  function resolveDeltaTSeconds(utJD) {
    const deltaRaw = getFormFieldValue('delta');
    if (deltaRaw) {
      const d = evalMathExpr(deltaRaw);
      if (Number.isFinite(d)) return d;
    }

    if (
      Number.isFinite(utJD) &&
      window.ZijIersEngine &&
      typeof window.ZijIersEngine.hasBundle === 'function' &&
      window.ZijIersEngine.hasBundle() &&
      typeof window.ZijIersEngine.getRecord === 'function'
    ) {
      const rec = window.ZijIersEngine.getRecord(utJD);
      if (rec && Number.isFinite(rec.deltaT)) return rec.deltaT;
    }

    let leap = 37;
    const isContinuous = Number.isFinite(utJD) && utJD >= CONTINUOUS_UTC_JD;
    if (!isContinuous) {
      const leapRaw = getFormFieldValue('leap_sec');
      if (leapRaw) {
        const l = evalMathExpr(leapRaw);
        if (Number.isFinite(l)) leap = l;
      }
    }

    let dut1 = 0;
    const dut1Raw = getFormFieldValue('dut1');
    if (dut1Raw) {
      const u = evalMathExpr(dut1Raw);
      if (Number.isFinite(u)) dut1 = u;
    }

    return leap + LEAP_TO_TT_OFFSET - dut1;
  }

  /**
   * تاریخ، وقت اور GMT کی مکمل جانچ، ایڈجسٹمنٹ اور JD/JDE کا حساب
   * ان پٹ فیلڈز میں کوئی تبدیلی نہیں کی جاتی
   */
  function resolveDateTime() {
    const errors = [];

    const yRaw = getFormFieldValue('year');
    const mRaw = getFormFieldValue('month');
    const dRaw = getFormFieldValue('day');
    const hRaw = getFormFieldValue('hour');
    const minRaw = getFormFieldValue('minute');
    const sRaw = getFormFieldValue('second');
    const gmtRaw = getFormFieldValue('gmt');

    const yVal = yRaw ? evalMathExpr(yRaw) : NaN;
    const mVal = mRaw ? evalMathExpr(mRaw) : NaN;
    const dVal = dRaw ? evalMathExpr(dRaw) : NaN;

    const hVal = hRaw ? evalMathExpr(hRaw) : 0;
    const minVal = minRaw ? evalMathExpr(minRaw) : 0;
    const sVal = sRaw ? evalMathExpr(sRaw) : 0;
    const gmtVal = parseGmtValue(gmtRaw);

    const yInt = Number.isFinite(yVal) ? snapInteger(yVal) : NaN;
    const mInt = Number.isFinite(mVal) ? snapInteger(mVal) : NaN;

    if (!yRaw || !Number.isFinite(yVal)) {
      errors.push('سال میں درست عدد یا حسابی عبارت درج کریں۔');
    } else if (!Number.isFinite(yInt)) {
      errors.push('سال کا نتیجہ صحیح عدد ہونا چاہیے۔');
    }

    if (!mRaw || !Number.isFinite(mVal)) {
      errors.push('ماہ میں درست عدد یا حسابی عبارت درج کریں۔');
    } else if (!Number.isFinite(mInt)) {
      errors.push('ماہ کا نتیجہ صحیح عدد ہونا چاہیے۔');
    }

    if (!dRaw || !Number.isFinite(dVal)) {
      errors.push('تاریخ میں درست عدد یا حسابی عبارت درج کریں۔');
    }

    if (hRaw && !Number.isFinite(hVal)) {
      errors.push('گھنٹہ میں درست عدد یا حسابی عبارت درج کریں۔');
    }
    if (minRaw && !Number.isFinite(minVal)) {
      errors.push('منٹ میں درست عدد یا حسابی عبارت درج کریں۔');
    }
    if (sRaw && !Number.isFinite(sVal)) {
      errors.push('سیکنڈ میں درست عدد یا حسابی عبارت درج کریں۔');
    }

    if (gmtRaw && !Number.isFinite(gmtVal)) {
      errors.push('معیاری وقت (GMT) کا اندراج درست عدد یا وقت (مثلاً 5.5 یا 5:30) ہونا چاہیے۔');
    } else if (Number.isFinite(gmtVal) && (gmtVal < -14 || gmtVal > 14)) {
      errors.push('معیاری وقت (GMT) کی مقدار -14 سے +14 کے درمیان ہونی چاہیے۔');
    }

    if (errors.length > 0) {
      return { valid: false, errors: errors };
    }

    // 1. ماہ کا سال میں رول اوور
    const totalMonths = yInt * 12 + (mInt - 1);
    const normYear = Math.floor(totalMonths / 12);
    const normMonth = ((totalMonths % 12) + 12) % 12 + 1;

    // 2. مقامی تاریخ کے لیے 1582 جولین/گریگورین بنیاد کا تعین
    const baseIsGregorian = isGregorianBaseDate(normYear, normMonth, dVal);
    const localDayFrac = dVal + (hVal + minVal / 60 + sVal / 3600) / 24;
    const localJD = calendarToJD(normYear, normMonth, localDayFrac, baseIsGregorian);
    const localCal = jdToCalendar(localJD);

    // 3. سیٹنگ سے GMT کی تفریق (UT = Local - GMT)
    const utJD = localJD - (gmtVal / 24);
    const utCal = jdToCalendar(utJD);

    // 4. JDE (ΔT کی بنیاد پر)
    const deltaT = resolveDeltaTSeconds(utJD);
    const utJDE = utJD + (deltaT / 86400);

    // 5. ایڈجسٹمنٹ کی شناخت
    const usedMathExpr = hasArithmeticOperator(yRaw, true)
      || hasArithmeticOperator(mRaw, false)
      || hasArithmeticOperator(dRaw, false)
      || hasArithmeticOperator(hRaw, false)
      || hasArithmeticOperator(minRaw, false)
      || hasArithmeticOperator(sRaw, false);

    const skipped1582Gap = normYear === 1582 && normMonth === 10 && dVal >= 5 && dVal < 15;

    const localRolledOver = localCal.year !== yInt
      || localCal.month !== mInt
      || localCal.day !== dVal
      || localCal.hour !== hVal
      || localCal.minute !== minVal
      || Math.abs(localCal.second - sVal) > 0.0005;

    const hasGmtOffset = Math.abs(gmtVal) > 1e-9;
    const calendarSwitched1582 = baseIsGregorian !== utCal.isGregorian;
    const isAdjusted = usedMathExpr || localRolledOver || skipped1582Gap || hasGmtOffset;

    const dateStr = formatDateString(utCal);
    const timeStr = formatTimeString(utCal);
    const calTag = utCal.isGregorian ? '' : ' (جولین)';

    let adjustMessage = '';
    if (isAdjusted) {
      const reasons = [];
      if (skipped1582Gap || calendarSwitched1582) {
        reasons.push('1582 کیلنڈر تبدیلی');
      } else if (usedMathExpr || localRolledOver) {
        reasons.push('ایڈجسٹ');
      }
      if (hasGmtOffset) {
        const gmtSign = gmtVal > 0 ? '+' : '';
        const gmtFmt = Number.isInteger(gmtVal) ? String(gmtVal) : Number(gmtVal.toFixed(3)).toString();
        reasons.push(`GMT ${gmtSign}${gmtFmt} تفریق`);
      }
      const prefix = reasons.length > 0 ? reasons.join('، ') : 'ایڈجسٹ';
      const utSuffix = hasGmtOffset ? ' UT' : '';
      adjustMessage = `${prefix}: ${dateStr} ${timeStr}${utSuffix}${calTag}`;
    }

    return {
      valid: true,
      errors: [],
      raw: {
        year: yRaw,
        month: mRaw,
        day: dRaw,
        hour: hRaw,
        minute: minRaw,
        second: sRaw,
        gmt: gmtRaw
      },
      gmt: gmtVal,
      deltaT: deltaT,
      local: localCal,
      ut: utCal,
      jd: utJD,
      jde: utJDE,
      isGregorian: utCal.isGregorian,
      calendarType: utCal.calendarType,
      dateStr: dateStr,
      timeStr: timeStr,
      isAdjusted: isAdjusted,
      usedMathExpr: usedMathExpr,
      localRolledOver: localRolledOver,
      skipped1582Gap: skipped1582Gap,
      hasGmtOffset: hasGmtOffset,
      adjustMessage: adjustMessage
    };
  }
  window.resolveDateTime = resolveDateTime;

  function applyTopBarDisplay(resolved) {
    if (!resolved || !resolved.valid) return;
    const dateEl = document.getElementById('displayDate');
    const timeEl = document.getElementById('displayTime');
    if (dateEl) {
      dateEl.textContent = resolved.dateStr;
      dateEl.title = `حسابی تاریخ (${resolved.isGregorian ? 'گریگورین' : 'جولین'} UT) — تبدیل کرنے کے لیے کلک کریں`;
    }
    if (timeEl) {
      timeEl.textContent = resolved.timeStr;
      timeEl.title = resolved.hasGmtOffset
        ? `حسابی وقت (UT، GMT ${resolved.gmt > 0 ? '+' : ''}${resolved.gmt} تفریق کے بعد) — تبدیل کرنے کے لیے کلک کریں`
        : 'حسابی وقت (UT) — تبدیل کرنے کے لیے کلک کریں';
    }
    if (typeof window.syncLeapLockState === 'function') {
      window.syncLeapLockState(resolved);
    }
    autoSyncTimeParams(resolved);
  }

  // ================= 5. زاویہ، ٹائم اور غیر اینگل آؤٹ پٹ فارمیٹنگ (بشمول سائنسی ترقیم) =================
  function formatPlainNumber(val, decimals = DEFAULT_DECIMALS) {
    const num = Number(val);
    if (!Number.isFinite(num)) return '';
    const dec = Number.isInteger(decimals) && decimals >= 0 ? decimals : DEFAULT_DECIMALS;
    if (Math.abs(num) >= 1e21) return String(num);
    const fixed = num.toFixed(dec);
    return Number(fixed) === 0 ? (0).toFixed(dec) : fixed;
  }
  window.formatPlainNumber = formatPlainNumber;

  function getActiveAngleFormat() {
    try {
      if (typeof angleFormatConfig !== 'undefined' && angleFormatConfig) {
        return Object.assign({}, DEFAULT_FORMAT_CONFIG, angleFormatConfig);
      }
    } catch (e) {}

    if (window.angleFormatConfig && typeof window.angleFormatConfig === 'object') {
      return Object.assign({}, DEFAULT_FORMAT_CONFIG, window.angleFormatConfig);
    }

    const decBtn = document.getElementById('btnModeDec');
    const timeBtn = document.getElementById('btnModeTime');
    const degEl = document.getElementById('sym-deg');
    const minEl = document.getElementById('sym-min');
    const secEl = document.getElementById('sym-sec');
    if (decBtn || timeBtn || degEl || minEl || secEl) {
      const mode = decBtn && decBtn.classList.contains('active')
        ? 'decimal'
        : (timeBtn && timeBtn.classList.contains('active') ? 'time' : 'dms');
      return Object.assign({}, DEFAULT_FORMAT_CONFIG, {
        mode: mode,
        degSym: mode === 'dms' && degEl ? degEl.value : DEFAULT_FORMAT_CONFIG.degSym,
        minSym: mode === 'dms' && minEl ? minEl.value : DEFAULT_FORMAT_CONFIG.minSym,
        secSym: mode === 'dms' && secEl ? secEl.value : DEFAULT_FORMAT_CONFIG.secSym,
        timeHourSym: mode === 'time' && degEl ? degEl.value : DEFAULT_FORMAT_CONFIG.timeHourSym,
        timeMinSym: mode === 'time' && minEl ? minEl.value : DEFAULT_FORMAT_CONFIG.timeMinSym,
        timeSecSym: mode === 'time' && secEl ? secEl.value : DEFAULT_FORMAT_CONFIG.timeSecSym
      });
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY_FORMAT);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return Object.assign({}, DEFAULT_FORMAT_CONFIG, parsed);
        }
      }
    } catch (e) {}

    return Object.assign({}, DEFAULT_FORMAT_CONFIG);
  }

  function formatAngleValue(degDecimal, secDecimals = DEFAULT_DECIMALS, decDecimals = ANGLE_DECIMAL_PLACES) {
    const val = Number(degDecimal);
    if (!Number.isFinite(val)) return '';

    const cfg = getActiveAngleFormat();
    if (cfg.mode === 'decimal') {
      return formatPlainNumber(val, decDecimals);
    }

    const abs = Math.abs(val);
    let d = Math.floor(abs);
    const remMin = (abs - d) * 60;
    let m = Math.floor(remMin);
    let s = (remMin - m) * 60;

    if (Number(s.toFixed(secDecimals)) >= 60) {
      s = 0;
      m += 1;
    }
    if (m >= 60) {
      m = 0;
      d += 1;
    }

    const isZero = d === 0 && m === 0 && Number(s.toFixed(secDecimals)) === 0;
    const sign = (val < 0 && !isZero) ? '-' : '';
    const mm = String(m).padStart(2, '0');
    const secPad = secDecimals > 0 ? (3 + secDecimals) : 2;
    const ss = s.toFixed(secDecimals).padStart(secPad, '0');

    const degSym = cfg.degSym !== undefined ? cfg.degSym : '°';
    const minSym = cfg.minSym !== undefined ? cfg.minSym : '′';
    const secSym = cfg.secSym !== undefined ? cfg.secSym : '″';
    const sep = (degSym === ':' && minSym === ':') ? '' : ' ';

    return `${sign}${d}${degSym}${sep}${mm}${minSym}${sep}${ss}${secSym}`;
  }
  window.formatAngleValue = formatAngleValue;

  function formatTimeValue(valDecimal, secDecimals = DEFAULT_DECIMALS, decDecimals = ANGLE_DECIMAL_PLACES) {
    const val = Number(valDecimal);
    if (!Number.isFinite(val)) return '';

    const cfg = getActiveAngleFormat();
    if (cfg.mode === 'decimal') {
      return formatPlainNumber(val, decDecimals);
    }

    const abs = Math.abs(val);
    let h = Math.floor(abs);
    const remMin = (abs - h) * 60;
    let m = Math.floor(remMin);
    let s = (remMin - m) * 60;

    if (Number(s.toFixed(secDecimals)) >= 60) {
      s = 0;
      m += 1;
    }
    if (m >= 60) {
      m = 0;
      h += 1;
    }

    const isZero = h === 0 && m === 0 && Number(s.toFixed(secDecimals)) === 0;
    const sign = (val < 0 && !isZero) ? '-' : '';
    const mm = String(m).padStart(2, '0');
    const secPad = secDecimals > 0 ? (3 + secDecimals) : 2;
    const ss = s.toFixed(secDecimals).padStart(secPad, '0');

    const hSym = cfg.timeHourSym !== undefined ? cfg.timeHourSym : ':';
    const mSym = cfg.timeMinSym !== undefined ? cfg.timeMinSym : ':';
    const sSym = cfg.timeSecSym !== undefined ? cfg.timeSecSym : '';
    const sep = (hSym === ':' && mSym === ':') ? '' : ' ';

    return `${sign}${h}${hSym}${sep}${mm}${mSym}${sep}${ss}${sSym}`;
  }
  window.formatTimeValue = formatTimeValue;

  function getAngleOutputInputs() {
    return document.querySelectorAll('.zij-out-input:not([data-user-input="true"])[data-field-type="angle"]');
  }

  function getTimeOutputInputs() {
    return document.querySelectorAll('.zij-out-input:not([data-user-input="true"])[data-field-type="time"]');
  }

  function getNonAngleOutputInputs() {
    return document.querySelectorAll('.zij-out-input:not([data-user-input="true"]):not([data-field-type="angle"]):not([data-field-type="time"])');
  }

  function getDecimalsForNonAngleInput(inp) {
    if (inp && inp.dataset.decimals !== undefined && inp.dataset.decimals !== '') {
      const custom = Number(inp.dataset.decimals);
      if (Number.isInteger(custom) && custom >= 0) return custom;
    }
    if (inp && (inp.name === 'JulianDay' || inp.name === 'JulianEphemDay')) {
      return 6;
    }
    return DEFAULT_DECIMALS;
  }

    const BUROOJ_NAMES = ['حمل', 'ثور', 'جوزا', 'سرطان', 'اسد', 'سنبلہ', 'میزان', 'عقرب', 'قوس', 'جدی', 'دلو', 'حوت'];

  function updateBurjBadge(inp, deg) {
    if (!inp || (inp.name !== 'lambda' && inp.name !== 'lambdaMapp')) return;
    const badge = document.getElementById('burj-' + inp.name);
    if (!badge) return;
    if (deg !== null && Number.isFinite(deg)) {
      const norm = ((deg % 360) + 360) % 360;
      badge.textContent = BUROOJ_NAMES[Math.floor(norm / 30)];
      badge.classList.add('has-burj');
    } else {
      badge.textContent = '';
      badge.classList.remove('has-burj');
    }
  }

  function applyFormatToAngleOutput(inp) {
    if (!inp) return;
    const currentVal = inp.value;

    if (!currentVal && (!inp.dataset.rawDeg || inp.dataset.rawDeg === '')) {
      delete inp.dataset.rawDeg;
      delete inp.dataset.formattedVal;
      updateBurjBadge(inp, null);
      return;
    }

    const deg = (inp.dataset.rawDeg !== undefined && inp.dataset.rawDeg !== '')
      ? Number(inp.dataset.rawDeg)
      : parseAnyAngleToDeg(currentVal);

    if (deg !== null && Number.isFinite(deg)) {
      inp.dataset.rawDeg = String(deg);
      inp.value = formatAngleValue(deg, DEFAULT_DECIMALS, ANGLE_DECIMAL_PLACES);
      inp.dataset.formattedVal = inp.value;
      updateBurjBadge(inp, deg);
    } else {
      delete inp.dataset.rawDeg;
      delete inp.dataset.formattedVal;
      updateBurjBadge(inp, null);
    }
  }


  function applyFormatToTimeOutput(inp) {
    if (!inp) return;
    const currentVal = inp.value;

    if (!currentVal && (!inp.dataset.rawDeg || inp.dataset.rawDeg === '')) {
      delete inp.dataset.rawDeg;
      delete inp.dataset.formattedVal;
      return;
    }

    const num = (inp.dataset.rawDeg !== undefined && inp.dataset.rawDeg !== '')
      ? Number(inp.dataset.rawDeg)
      : parseAnyAngleToDeg(currentVal);

    if (num !== null && Number.isFinite(num)) {
      inp.dataset.rawDeg = String(num);
      inp.value = formatTimeValue(num, DEFAULT_DECIMALS, ANGLE_DECIMAL_PLACES);
      inp.dataset.formattedVal = inp.value;
    } else {
      delete inp.dataset.rawDeg;
      delete inp.dataset.formattedVal;
    }
  }

  function applyFormatToNonAngleOutput(inp) {
    if (!inp) return;
    const raw = String(inp.value ?? '').trim();

    if (!raw) {
      delete inp.dataset.rawVal;
      delete inp.dataset.formattedVal;
      return;
    }

    const decimals = getDecimalsForNonAngleInput(inp);

    // 1. خالص سائنسی ترقیم (مثلاً -9.176748327792405e-7)
    if (PURE_SCI_RE.test(raw)) {
      const num = Number(raw);
      if (Number.isFinite(num)) {
        inp.dataset.rawVal = raw;
        inp.value = formatPlainNumber(num, decimals);
        inp.dataset.formattedVal = inp.value;
        return;
      }
    }

    // 2. متن یا اکائی کے ساتھ شامل سائنسی ترقیم (مثلاً -9.17e-7 s)
    if (/[eE][+-]?\d/.test(raw)) {
      let replaced = false;
      const cleaned = raw.replace(EMBEDDED_SCI_RE, (full, prefix, token) => {
        const num = Number(token);
        if (!Number.isFinite(num)) return full;
        replaced = true;
        return prefix + formatPlainNumber(num, decimals);
      });
      if (replaced) {
        inp.dataset.rawVal = raw;
        inp.value = cleaned;
        inp.dataset.formattedVal = inp.value;
        return;
      }
    }

    // 3. منفی صفر (-0 یا -0.000) کی درستگی
    if (NEG_ZERO_RE.test(raw)) {
      inp.value = raw.slice(1);
      inp.dataset.formattedVal = inp.value;
    }
  }

  function refreshDisplayedAngles() {
    getAngleOutputInputs().forEach(applyFormatToAngleOutput);
    getTimeOutputInputs().forEach(applyFormatToTimeOutput);
  }
  window.refreshDisplayedAngles = refreshDisplayedAngles;

  function captureAndFormatOutputs(force = true) {
    getAngleOutputInputs().forEach((inp) => {
      if (!force && inp.dataset.formattedVal !== undefined && inp.value === inp.dataset.formattedVal) {
        return;
      }
      delete inp.dataset.rawDeg;
      delete inp.dataset.formattedVal;
      applyFormatToAngleOutput(inp);
    });

    getTimeOutputInputs().forEach((inp) => {
      if (!force && inp.dataset.formattedVal !== undefined && inp.value === inp.dataset.formattedVal) {
        return;
      }
      delete inp.dataset.rawDeg;
      delete inp.dataset.formattedVal;
      applyFormatToTimeOutput(inp);
    });

    getNonAngleOutputInputs().forEach((inp) => {
      if (!force && inp.dataset.formattedVal !== undefined && inp.value === inp.dataset.formattedVal) {
        return;
      }
      delete inp.dataset.rawVal;
      delete inp.dataset.formattedVal;
      applyFormatToNonAngleOutput(inp);
    });
  }
  window.captureAndFormatOutputs = captureAndFormatOutputs;

  function syncAccurateJDOutputs(resolved) {
    if (!resolved || !resolved.valid) return;
    const outForm = document.forms['OutForm'];
    const jdEl = (outForm && outForm.elements['JulianDay']) || document.getElementById('out-JulianDay');
    const jdeEl = (outForm && outForm.elements['JulianEphemDay']) || document.getElementById('out-JulianEphemDay');

    if (jdEl) {
      const existing = Number(jdEl.value);
      if (!jdEl.value || !Number.isFinite(existing) || Math.abs(existing - resolved.jd) > 0.001) {
        jdEl.value = resolved.jd.toFixed(6);
      }
    }

    if (jdeEl) {
      const existing = Number(jdeEl.value);
      if (!jdeEl.value || !Number.isFinite(existing) || Math.abs(existing - resolved.jde) > 0.001) {
        jdeEl.value = resolved.jde.toFixed(6);
      }
    }
  }

    function clearOutputCache(container) {
    const scope = container || document;
    scope.querySelectorAll('.zij-out-input:not([data-user-input="true"])').forEach((inp) => {
      delete inp.dataset.rawDeg;
      delete inp.dataset.rawVal;
      delete inp.dataset.formattedVal;
    });
    scope.querySelectorAll('.zij-burj-badge').forEach((badge) => {
      badge.textContent = '';
      badge.classList.remove('has-burj');
    });
  }

  function clearAllOutputs() {
    if (document.OutForm) document.OutForm.reset();
    document.querySelectorAll('.zij-out-input:not([data-user-input="true"])').forEach((inp) => {
      inp.value = '';
      delete inp.dataset.rawDeg;
      delete inp.dataset.rawVal;
      delete inp.dataset.formattedVal;
    });
    document.querySelectorAll('.zij-burj-badge').forEach((badge) => {
      badge.textContent = '';
      badge.classList.remove('has-burj');
    });
  }


  // ================= 6. ان پٹ ریڈرز اور ویلیڈیشن =================
  function readNumericField(fieldName, fallback = NaN) {
    const raw = getFormFieldValue(fieldName);
    if (!raw) return fallback;
    const val = evalMathExpr(raw);
    return Number.isFinite(val) ? val : NaN;
  }

  function readAngleField(fieldName, fallback = NaN) {
    const raw = getFormFieldValue(fieldName);
    if (!raw) return fallback;
    const val = parseAnyAngleToDeg(raw);
    return (val !== null && Number.isFinite(val)) ? val : NaN;
  }

  function validateMainInputs() {
    const dt = resolveDateTime();
    const errors = dt.valid ? [] : dt.errors.slice();

    const numericChecks = [
      { name: 'dut1', label: 'فرق گردش (سیکنڈز)' },
      { name: 'leap_sec', label: 'لیپ سیکنڈز' },
      { name: 'delta', label: 'ΔT' },
      { name: 'tempc', label: 'ٹمپریچر' },
      { name: 'mbar', label: 'پریشر', min: 0 },
      { name: 'height', label: 'بلندی' }
    ];

    numericChecks.forEach((rule) => {
      const raw = getFormFieldValue(rule.name);
      if (!raw) return;
      const val = evalMathExpr(raw);
      if (!Number.isFinite(val)) {
        errors.push(`${rule.label} کا اندراج درست عدد یا حسابی عبارت نہیں ہے۔`);
        return;
      }
      if (rule.min !== undefined && val < rule.min) {
        errors.push(`${rule.label} کی مقدار ${rule.min} سے کم نہیں ہو سکتی۔`);
      }
      if (rule.max !== undefined && val > rule.max) {
        errors.push(`${rule.label} کی مقدار ${rule.max} سے زیادہ نہیں ہو سکتی۔`);
      }
    });

    const angleChecks = [
      { name: 'zenith', label: 'بُعدِ سمتی (Zenith)', min: 0, max: 180 },
      { name: 'long', label: 'طولِ مقام (Longitude)', min: -180, max: 180 },
      { name: 'lat', label: 'عرضِ مقام (Latitude)', min: -90, max: 90 }
    ];

    angleChecks.forEach((rule) => {
      const raw = getFormFieldValue(rule.name);
      if (!raw) return;
      const deg = parseAnyAngleToDeg(raw);
      if (deg === null || !Number.isFinite(deg)) {
        errors.push(`${rule.label} کا زاویہ درست انداز میں درج نہیں ہے۔`);
        return;
      }
      if (deg < rule.min || deg > rule.max) {
        errors.push(`${rule.label} کا زاویہ ${rule.min}° سے ${rule.max}° کے درمیان ہونا چاہیے۔`);
      }
    });

    return {
      valid: errors.length === 0,
      errors: errors,
      dateTime: dt
    };
  }
  window.validateMainInputs = validateMainInputs;

  function getParsedInputs() {
    const dt = resolveDateTime();
    const ut = dt.valid ? dt.ut : { year: NaN, month: NaN, day: NaN, hour: 0, minute: 0, second: 0, isGregorian: true, calendarType: 'gregorian' };
    const local = dt.valid ? dt.local : ut;
    const isContinuous = dt.valid && Number.isFinite(dt.jd) && dt.jd >= CONTINUOUS_UTC_JD;

    const heightRaw = getFormFieldValue('height');
    const heightVal = heightRaw ? evalMathExpr(heightRaw) : 0;
    const elevUnit = typeof window.getElevationUnit === 'function' ? window.getElevationUnit() : 'ft';
    const elevMeters = typeof window.getElevationInMeters === 'function'
      ? (heightRaw ? window.getElevationInMeters(heightRaw, elevUnit) : 0)
      : (Number.isFinite(heightVal) ? heightVal : 0);

    return {
      year: ut.year,
      month: ut.month,
      day: ut.day,
      hour: ut.hour,
      minute: ut.minute,
      second: ut.second,
      local: local,
      ut: ut,
      jd: dt.valid ? dt.jd : NaN,
      jde: dt.valid ? dt.jde : NaN,
      isGregorian: ut.isGregorian,
      calendarType: ut.calendarType,
      dut1: readNumericField('dut1', 0),
      leapSec: isContinuous ? 37 : readNumericField('leap_sec', 37),
      deltaT: dt.valid ? dt.deltaT : resolveDeltaTSeconds(),
      tempC: readNumericField('tempc', 12.714),
      pressureMbar: readNumericField('mbar', 1010.0),
      zenith: readAngleField('zenith', 90),
      longitude: readAngleField('long', 0),
      latitude: readAngleField('lat', 0),
      gmt: dt.valid ? dt.gmt : 0,
      elevationRaw: Number.isFinite(heightVal) ? heightVal : 0,
      elevationUnit: elevUnit,
      elevationMeters: Number.isFinite(elevMeters) ? elevMeters : 0
    };
  }
  window.getParsedInputs = getParsedInputs;

  // ================= 7. مین پروگرام کو چلانا =================
  function ensureDateTimeFilled() {
    const noDate = !getFormFieldValue('year') && !getFormFieldValue('month') && !getFormFieldValue('day');
    if (noDate && typeof window.fillTodayOnly === 'function') {
      window.fillTodayOnly();
    }

    const noTime = !getFormFieldValue('hour') && !getFormFieldValue('minute') && !getFormFieldValue('second');
    if (noTime && typeof window.fillNowTimeOnly === 'function') {
      window.fillNowTimeOnly();
    }
  }

  /**
   * Main() کو اضافی ابتدائی صفر، اردو ہندسوں اور ستینی علامات سے پاک خالص اعداد فراہم کرتا ہے
   * اور حساب مکمل ہوتے ہی ان پٹ فیلڈز میں صارف کا اصل اندراج فوراً بحال کر دیتا ہے
   */
  function withAdjustedInFormValues(dt, callback) {
    const ut = dt && dt.ut ? dt.ut : dt;
    const isContinuous = Boolean(dt && Number.isFinite(dt.jd) && dt.jd >= CONTINUOUS_UTC_JD);
    const restoreList = [];

    function setTemporarily(name, nextVal) {
      const el = getFormElement(name);
      if (!el) return;
      const prevVal = el.value;
      if (prevVal === nextVal) return;
      restoreList.push({ el: el, value: prevVal });
      el.value = nextVal;
    }

    try {
      // 1. تاریخ و وقت: بغیر ابتدائی صفر کے خالص عددی شکلیں (eval() کے لیے مکمل محفوظ)
      setTemporarily('year', toEvalSafeNumberString(ut.year));
      setTemporarily('month', toEvalSafeNumberString(ut.month));
      setTemporarily('day', toEvalSafeNumberString(ut.day));
      setTemporarily('hour', toEvalSafeNumberString(ut.hour));
      setTemporarily('minute', toEvalSafeNumberString(ut.minute));
      setTemporarily('second', toEvalSafeNumberString(Number(ut.second.toFixed(DEFAULT_DECIMALS))));

      // 2. سیٹنگ کے غیر خالی عددی خانے: اضافی صفر، اردو ہندسوں اور حسابی عبارات کی صفائی
      NUMERIC_SETTINGS_FIELDS.forEach((name) => {
        if (name === 'leap_sec' && isContinuous) {
          setTemporarily('leap_sec', '37');
          return;
        }
        const raw = getFormFieldValue(name);
        if (!raw) return;
        const val = evalMathExpr(raw);
        if (Number.isFinite(val)) {
          setTemporarily(name, toEvalSafeNumberString(val));
        }
      });

      // 3. GMT خانہ (اگر درج ہو)
      const gmtRaw = getFormFieldValue('gmt');
      if (gmtRaw) {
        const gmtVal = parseGmtValue(gmtRaw);
        if (Number.isFinite(gmtVal)) {
          setTemporarily('gmt', toEvalSafeNumberString(gmtVal));
        }
      }

      // 4. سیٹنگ کے غیر خالی زاویاتی خانے: ستینی/سمتی شکل کو خالص اعشاری ڈگری میں دینا
      ANGLE_SETTINGS_FIELDS.forEach((name) => {
        const raw = getFormFieldValue(name);
        if (!raw) return;
        const deg = parseAnyAngleToDeg(raw);
        if (deg !== null && Number.isFinite(deg)) {
          setTemporarily(name, toEvalSafeNumberString(deg));
        }
      });

      return callback();
    } finally {
      // ان پٹ فیلڈز میں صارف کا اصل اندراج فوراً بحال کریں
      for (let i = restoreList.length - 1; i >= 0; i--) {
        restoreList[i].el.value = restoreList[i].value;
      }
    }
  }

  function runMain() {
    ensureDateTimeFilled();

    const check = validateMainInputs();
    if (!check.valid) {
      showErrorNotice(check.errors, 'اندراج میں خطا');
      return false;
    }

    const dt = check.dateTime;
    lastCalculation = dt;

    // ٹاپ بار میں وہی حتمی UT وقت و تاریخ دکھائیں جس پر کیلکولیشن ہو رہی ہے
    applyTopBarDisplay(dt);

    if (typeof window.Main !== 'function') {
      if (dt.isAdjusted) {
        notifyToast(dt.adjustMessage);
      } else {
        showWarningNotice('مین پروگرام (Main) لوڈ نہیں ہوا۔', 'اطلاع');
      }
      return false;
    }

    try {
      isRunningFromRunner = true;
      const result = withAdjustedInFormValues(dt, () => window.Main());
      if (result === false) {
        return false;
      }

      syncAccurateJDOutputs(dt);
      captureAndFormatOutputs(true);
      setTimeout(() => {
        syncAccurateJDOutputs(dt);
        captureAndFormatOutputs(false);
      }, 0);

      notifyToast(dt.isAdjusted ? dt.adjustMessage : 'حل مکمل');
      return true;
    } catch (err) {
      const msg = (err && err.message) ? err.message : String(err || 'نامعلوم خرابی');
      showErrorNotice('حساب کے دوران خرابی پیش آئی:\n' + msg, 'حسابی خطا');
      return false;
    } finally {
      isRunningFromRunner = false;
    }
  }
  window.runMain = runMain;

  // ================= 8. خاکے اور مین فائل کے فنکشنز سے خودکار ربط =================
  function hookHostAndMain() {
    // ٹاپ بار ریڈ آؤٹ کو ہمیشہ ایڈجسٹ شدہ UT وقت سے ہم آہنگ رکھنا (اصل ان پٹ بدلے بغیر)
    if (typeof window.syncTopReadout === 'function' && !window.syncTopReadout._zijRunnerWrapped) {
      const origSync = window.syncTopReadout;
      const wrappedSync = function () {
        const dt = resolveDateTime();
        if (dt.valid) {
          applyTopBarDisplay(dt);
          return;
        }
        return origSync.apply(this, arguments);
      };
      wrappedSync._zijRunnerWrapped = true;
      window.syncTopReadout = wrappedSync;
    }

    // تاریخ اور وقت پاپ اپ محفوظ کرنے پر ایڈجسٹمنٹ کی جانچ اور ٹوسٹ نوٹفکیشن
    ['saveDateModal', 'saveTimeModal'].forEach((fnName) => {
      if (typeof window[fnName] === 'function' && !window[fnName]._zijRunnerWrapped) {
        const origSave = window[fnName];
        const wrappedSave = function () {
          const res = origSave.apply(this, arguments);
          const dt = resolveDateTime();
          if (dt.valid) {
            applyTopBarDisplay(dt);
            if (dt.isAdjusted) {
              notifyToast(dt.adjustMessage);
            }
          } else {
            showErrorNotice(dt.errors, 'تاریخ و وقت میں خطا');
          }
          return res;
        };
        wrappedSave._zijRunnerWrapped = true;
        window[fnName] = wrappedSave;
      }
    });

    // سیٹنگ محفوظ یا لوڈ ہونے پر GMT کے مطابق ٹاپ بار تازہ کرنا
    ['saveSettingsToStorage', 'loadSettingsFromStorage', 'confirmSaveAndLeaveSettings', 'confirmDiscardAndLeaveSettings'].forEach((fnName) => {
      if (typeof window[fnName] === 'function' && !window[fnName]._zijRunnerWrapped) {
        const origFn = window[fnName];
        const wrappedFn = function () {
          const res = origFn.apply(this, arguments);
          const dt = resolveDateTime();
          if (dt.valid) {
            applyTopBarDisplay(dt);
          }
          return res;
        };
        wrappedFn._zijRunnerWrapped = true;
        window[fnName] = wrappedFn;
      }
    });

    // حل بٹن کو runMain سے جوڑنا
    if (typeof window.onSolveAction === 'function' && !window.onSolveAction._zijRunnerWrapped) {
      const wrappedSolve = function () {
        return runMain();
      };
      wrappedSolve._zijRunnerWrapped = true;
      window.onSolveAction = wrappedSolve;
    }

    // اگر Main براہِ راست کال ہو تو بھی درست UT، JD/JDE، محفوظ اعداد اور فارمیٹنگ چلے
    if (typeof window.Main === 'function' && !window.Main._zijRunnerWrapped) {
      const originalMain = window.Main;
      const wrappedMain = function () {
        if (isRunningFromRunner) {
          return originalMain.apply(this, arguments);
        }

        ensureDateTimeFilled();
        const check = validateMainInputs();
        if (!check.valid) {
          showErrorNotice(check.errors, 'اندراج میں خطا');
          return false;
        }

        const dt = check.dateTime;
        lastCalculation = dt;
        applyTopBarDisplay(dt);

        try {
          const res = withAdjustedInFormValues(dt, () => originalMain.apply(this, arguments));
          if (res !== false) {
            syncAccurateJDOutputs(dt);
            captureAndFormatOutputs(true);
            setTimeout(() => {
              syncAccurateJDOutputs(dt);
              captureAndFormatOutputs(false);
            }, 0);
          }
          return res;
        } catch (err) {
          const msg = (err && err.message) ? err.message : String(err || 'نامعلوم خرابی');
          showErrorNotice('حساب کے دوران خرابی پیش آئی:\n' + msg, 'حسابی خطا');
          return false;
        }
      };
      wrappedMain._zijRunnerWrapped = true;
      window.Main = wrappedMain;
    }

    // زاویہ / ٹائم فارمیٹ یا علامت تبدیل ہونے پر نتائج فوراً تازہ ہوں
    ['setAngleMode', 'onCustomSymbolInput', 'saveAngleSettings'].forEach((fnName) => {
      if (typeof window[fnName] === 'function' && !window[fnName]._zijRunnerWrapped) {
        const orig = window[fnName];
        const wrapped = function () {
          const res = orig.apply(this, arguments);
          refreshDisplayedAngles();
          return res;
        };
        wrapped._zijRunnerWrapped = true;
        window[fnName] = wrapped;
      }
    });

    // صفحہ صاف یا فیکٹری ری سیٹ پر آؤٹ پٹ کیش اور ٹاپ بار تازہ ہوں
    if (typeof window.clearCurrentPage === 'function' && !window.clearCurrentPage._zijRunnerWrapped) {
      const origClearPage = window.clearCurrentPage;
      const wrappedClearPage = function () {
        const activePage = document.querySelector('.celestial-page.active');
        const res = origClearPage.apply(this, arguments);
        if (activePage && activePage.id !== 'page-settings') {
          clearOutputCache(activePage);
        }
        return res;
      };
      wrappedClearPage._zijRunnerWrapped = true;
      window.clearCurrentPage = wrappedClearPage;
    }

    if (typeof window.clearAllPagesExceptSettings === 'function' && !window.clearAllPagesExceptSettings._zijRunnerWrapped) {
      const origClearAll = window.clearAllPagesExceptSettings;
      const wrappedClearAll = function () {
        const res = origClearAll.apply(this, arguments);
        document.querySelectorAll('.celestial-page:not(#page-settings)').forEach(clearOutputCache);
        return res;
      };
      wrappedClearAll._zijRunnerWrapped = true;
      window.clearAllPagesExceptSettings = wrappedClearAll;
    }

    if (typeof window.confirmFactoryReset === 'function' && !window.confirmFactoryReset._zijRunnerWrapped) {
      const origReset = window.confirmFactoryReset;
      const wrappedReset = function () {
        const res = origReset.apply(this, arguments);
        ['dut1', 'leap_sec', 'delta'].forEach((name) => {
          const el = getFormElement(name);
          if (el) delete el.dataset.autoFilled;
        });
        clearAllOutputs();
        refreshDisplayedAngles();
        const dt = resolveDateTime();
        if (dt.valid) applyTopBarDisplay(dt);
        return res;
      };
      wrappedReset._zijRunnerWrapped = true;
      window.confirmFactoryReset = wrappedReset;
    }
  }

  function bindFormReset() {
    if (document.forms['InForm'] && !document.forms['InForm']._zijResetBound) {
      document.forms['InForm'].addEventListener('reset', clearAllOutputs);
      document.forms['InForm']._zijResetBound = true;
    }
  }

  function init() {
    hookHostAndMain();
    bindFormReset();
    bindTimeParamEditTracking();
    const dt = resolveDateTime();
    if (dt.valid) applyTopBarDisplay(dt);
    window.addEventListener('zij-iers-ready', () => {
      const readyDt = resolveDateTime();
      if (readyDt.valid) applyTopBarDisplay(readyDt);
    });
    setTimeout(() => {
      hookHostAndMain();
      bindFormReset();
      bindTimeParamEditTracking();
      const laterDt = resolveDateTime();
      if (laterDt.valid) applyTopBarDisplay(laterDt);
    }, 0);
  }

  window.ZijRunner = {
    evalMathExpr: evalMathExpr,
    parseAnyAngleToDeg: parseAnyAngleToDeg,
    calendarToJD: calendarToJD,
    jdToCalendar: jdToCalendar,
    resolveDateTime: resolveDateTime,
    autoSyncTimeParams: autoSyncTimeParams,
    formatPlainNumber: formatPlainNumber,
    formatAngleValue: formatAngleValue,
    formatTimeValue: formatTimeValue,
    refreshDisplayedAngles: refreshDisplayedAngles,
    captureAndFormatOutputs: captureAndFormatOutputs,
    validateMainInputs: validateMainInputs,
    readNumericField: readNumericField,
    readAngleField: readAngleField,
    getParsedInputs: getParsedInputs,
    getLastCalculation: function () { return lastCalculation; },
    clearAllOutputs: clearAllOutputs,
    runMain: runMain
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  window.addEventListener('load', hookHostAndMain);
})();
