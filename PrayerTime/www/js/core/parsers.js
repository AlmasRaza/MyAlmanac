/**
 * js/core/parsers.js
 * یونیورسل ان پٹ پارسر، ویلیڈیٹر اور ڈیٹ/ٹائم نارملائزر
 * - اعشاری (Decimal)، ستینی (DMS / HMS)، سمت (N/S/E/W) اور حسابی عبارات (+ - * / ())
 * - صفر کے انتہائی قریب اقدار پر 1e-... (سائنسی انداز) کا مکمل خاتمہ
 * - ایڈجسٹمنٹ پر لازمی ٹوسٹ نوٹیفکیشن
 * - نامقبول ان پٹ پر اندراج ممنوع (شیک + فوکس + ایرر ٹوسٹ + حساب/محفوظگی کی ممانعت)
 */
(function () {
  'use strict';

  const pad2 = (n) => (n < 10 ? '0' + n : String(n));
  const ZERO_EPS = 1e-12;

  function cleanNearZero(num) {
    if (!Number.isFinite(num)) return NaN;
    return Math.abs(num) < ZERO_EPS ? 0 : num;
  }

  // کسی بھی عدد کو بغیر 1e-... (سائنسی انداز) کے عام اعشاری عبارت میں بدلنا
  function toPlainDecimalString(num, maxDecimals = 12) {
    if (!Number.isFinite(num)) return '';
    const v = cleanNearZero(num);
    if (v === 0) return '0';
    return v.toFixed(maxDecimals).replace(/\.?0+$/, '');
  }

  function formatYearNumber(y) {
    const trunc = Math.trunc(y);
    return trunc < 0
      ? '-' + String(Math.abs(trunc)).padStart(4, '0')
      : String(trunc).padStart(4, '0');
  }

  function notifyToast(msg, type = 'warning') {
    if (!msg) return;
    if (type === 'warning' && typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg, type);
    } else if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    }
  }

  // نامقبول اندراج پر خانہ شیک + فوکس + ایرر اطلاع
  function rejectInvalidInput(el, message = 'نامقبول اندراج! براہِ کرم درست قدر درج کریں') {
    if (typeof window.shakeAndFocus === 'function') {
      window.shakeAndFocus(el, message);
    } else {
      if (el && typeof el.focus === 'function') {
        el.focus();
        if (typeof el.select === 'function') el.select();
      }
      notifyToast(message, 'error');
    }
    return false;
  }

  // اردو/عربی ہندسوں اور متبادل علامات کو معیاری شکل دینا
  function normalizeChars(raw) {
    if (raw === null || raw === undefined) return '';
    return String(raw)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
      .replace(/[×]/g, '*')
      .replace(/[÷]/g, '/')
      .replace(/[−–—]/g, '-')
      .replace(/[´’']/g, '′')
      .replace(/[˝”"]/g, '″')
      .trim();
  }

  /* ============================================================================
     1. SAFE ARITHMETIC EVALUATOR (بغیر eval کے)
     ============================================================================ */
  function evalMathExpr(raw) {
    const str = normalizeChars(raw);
    if (!str) return NaN;
    if (/[^0-9.+\-*/()\s]/.test(str)) return NaN;

    const tokens = str.match(/\d+(?:\.\d*)?|\.\d+|[+\-*/()]/g);
    if (!tokens || tokens.join('') !== str.replace(/\s+/g, '')) return NaN;

    let pos = 0;
    function parseExpr() {
      let val = parseTerm();
      while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
        const op = tokens[pos++];
        const rhs = parseTerm();
        val = op === '+' ? val + rhs : val - rhs;
      }
      return val;
    }
    function parseTerm() {
      let val = parseFactor();
      while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
        const op = tokens[pos++];
        const rhs = parseFactor();
        val = op === '*' ? val * rhs : val / rhs;
      }
      return val;
    }
    function parseFactor() {
      if (pos >= tokens.length) return NaN;
      if (tokens[pos] === '+') { pos++; return parseFactor(); }
      if (tokens[pos] === '-') { pos++; return -parseFactor(); }
      if (tokens[pos] === '(') {
        pos++;
        const val = parseExpr();
        if (tokens[pos] !== ')') return NaN;
        pos++;
        return val;
      }
      const n = Number(tokens[pos++]);
      return Number.isFinite(n) ? n : NaN;
    }

    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) return NaN;
    return cleanNearZero(result);
  }

  /* ============================================================================
     2. SEXAGESIMAL (DMS / HMS) + HEMISPHERE (N/S/E/W) + BOUNDS PARSER
     ============================================================================ */
  const KIND_BOUNDS = {
    lat: { min: -90, max: 90, label: 'عرض بلد (-90° تا +90°)' },
    lon: { min: -180, max: 180, label: 'طول بلد (-180° تا +180°)' }
  };

  function dmsToDecimal(dStr, mStr, sStr) {
    const d = dStr ? Number(dStr) : 0;
    const m = mStr ? Number(mStr) : 0;
    const s = sStr ? Number(sStr) : 0;
    if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(s)) return NaN;
    return cleanNearZero(Math.abs(d) + Math.abs(m) / 60 + Math.abs(s) / 3600);
  }

  function parseSmartNumber(raw, opts = {}) {
    if (typeof raw === 'number') return cleanNearZero(raw);
    let str = normalizeChars(raw);
    if (!str) return NaN;

    const kind = opts.kind || 'number';

    // 1. سمت کے حروف (N/S/E/W) کی شناخت
    let hemiSign = 1;
    const hemiMatches = str.match(/[NSEW]/gi);
    if (hemiMatches) {
      if (hemiMatches.length > 1) return NaN;
      const ch = hemiMatches[0].toUpperCase();
      const validForKind =
        (kind === 'lat' && (ch === 'N' || ch === 'S')) ||
        (kind === 'lon' && (ch === 'E' || ch === 'W')) ||
        (kind !== 'lat' && kind !== 'lon');

      if (!validForKind) return NaN;
      if (ch === 'S' || ch === 'W') hemiSign = -1;
      str = str.replace(/[NSEW]/gi, ' ').trim();
    }

    // 2. علامتی ستینی ٹوکنز کو بغیر سائنسی انداز (1e-...) کے عام اعشاریہ میں بدلنا
    str = str.replace(
      /(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)(?:\s*:\s*(\d+(?:\.\d+)?))?/g,
      (_, a, b, c) => toPlainDecimalString(dmsToDecimal(a, b, c))
    );

    str = str.replace(
      /(\d+(?:\.\d+)?)\s*[°dh]\s*(?:(\d+(?:\.\d+)?)\s*[′m]?\s*(?:(\d+(?:\.\d+)?)\s*[″s]?)?)?/gi,
      (_, a, b, c) => toPlainDecimalString(dmsToDecimal(a, b, c))
    );

    str = str.replace(
      /(\d+(?:\.\d+)?)\s*[′m]\s*(?:(\d+(?:\.\d+)?)\s*[″s]?)?/gi,
      (_, b, c) => toPlainDecimalString(dmsToDecimal(0, b, c))
    );

    str = str.replace(
      /(\d+(?:\.\d+)?)\s*[″s]/gi,
      (_, c) => toPlainDecimalString(dmsToDecimal(0, 0, c))
    );

    // 3. اسپیس سے الگ ستینی اعداد (مثلاً "30 15 20" یا "-21 30")
    let val = NaN;
    if (!/[+*/()]/.test(str)) {
      const spaceDMS = str.match(/^([+-]?)\s*(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?))?$/);
      if (spaceDMS) {
        const leadSign = spaceDMS[1] === '-' ? -1 : 1;
        const dmsVal = dmsToDecimal(spaceDMS[2], spaceDMS[3], spaceDMS[4]);
        const finalSign = (hemiSign === -1) ? -1 : leadSign;
        val = Number.isFinite(dmsVal) ? cleanNearZero(finalSign * dmsVal) : NaN;
      }
    }

    // 4. حتمی حسابی عبارت حل کرنا
    if (!Number.isFinite(val)) {
      val = evalMathExpr(str);
      if (!Number.isFinite(val)) return NaN;
      if (hemiSign === -1) val = cleanNearZero(-Math.abs(val));
    }

    // 5. حد (Min/Max Bounds) کی جانچ
    const defaultBounds = KIND_BOUNDS[kind];
    const min = opts.min !== undefined ? opts.min : defaultBounds?.min;
    const max = opts.max !== undefined ? opts.max : defaultBounds?.max;
    if (min !== undefined && val < min) return NaN;
    if (max !== undefined && val > max) return NaN;

    return cleanNearZero(val);
  }

  /* ============================================================================
     3. INPUT -> VALIDATE/BLOCK -> DECIMAL -> RE-FORMAT + TOAST
     ============================================================================ */
  function parseAndFormatField(el, opts = {}) {
    if (!el) return NaN;
    const raw = (el.value ?? '').trim();
    const label = opts.label || el.placeholder || el.name || 'ان پٹ';

    if (!raw) {
      if (opts.required) {
        rejectInvalidInput(el, `${label} خالی نہیں ہو سکتا`);
        if (opts.revertOnInvalid && el.dataset.lastValidDisplay !== undefined) {
          el.value = el.dataset.lastValidDisplay;
        }
        return NaN;
      }
      delete el.dataset.decimalValue;
      return NaN;
    }

    const dec = parseSmartNumber(raw, {
      kind: opts.kind || opts.dataType || 'number',
      min: opts.min,
      max: opts.max
    });

    if (!Number.isFinite(dec)) {
      const boundHint = KIND_BOUNDS[opts.kind]?.label;
      const errMsg = boundHint
        ? `نامقبول اندراج: ${boundHint}`
        : `نامقبول اندراج (${label})`;
      rejectInvalidInput(el, errMsg);

      if (opts.revertOnInvalid && el.dataset.lastValidDisplay !== undefined) {
        el.value = el.dataset.lastValidDisplay;
      }
      return NaN;
    }

    const prevRawNormalized = normalizeChars(raw);
    const wasMathOrDms = /[+\-*/()°′″:dhmsNSEW\s]/i.test(prevRawNormalized.replace(/^-/, ''));

    el.dataset.decimalValue = toPlainDecimalString(dec);

    let formattedDisplay = raw;
    if (opts.formatBack && typeof window.formatByType === 'function') {
      const dataType = opts.dataType || (opts.kind === 'lat' || opts.kind === 'lon' ? 'angle' : 'number');
      const decimals = opts.decimals !== undefined ? opts.decimals : (dataType === 'time' ? 2 : 3);
      const fmtOpts = { ...(opts.formatOpts || {}) };
      if (opts.kind === 'lat' && !fmtOpts.hemi) fmtOpts.hemi = ['N', 'S'];
      if (opts.kind === 'lon' && !fmtOpts.hemi) fmtOpts.hemi = ['E', 'W'];
      formattedDisplay = window.formatByType(dec, dataType, decimals, fmtOpts);
      el.value = formattedDisplay;
    } else if (wasMathOrDms) {
      formattedDisplay = toPlainDecimalString(dec);
      el.value = formattedDisplay;
    }

    el.dataset.lastValidDisplay = el.value;

    if (opts.notifyOnAdjust !== false && (wasMathOrDms || formattedDisplay !== raw)) {
      notifyToast(`${label} ایڈجسٹ: ${formattedDisplay}`, 'warning');
    }

    return dec;
  }

  function readFieldDecimal(el, fallback = 0, opts = {}) {
    if (!el) return fallback;
    const raw = (el.value ?? '').trim();
    if (!raw) return fallback;
    const parsed = parseSmartNumber(raw, opts);
    if (Number.isFinite(parsed)) {
      el.dataset.decimalValue = toPlainDecimalString(parsed);
      el.dataset.lastValidDisplay = el.value;
      return parsed;
    }
    if (opts.rejectOnInvalid) {
      rejectInvalidInput(el, `نامقبول اندراج (${opts.label || el.placeholder || el.name})`);
      return NaN;
    }
    const cached = Number(el.dataset.decimalValue);
    return Number.isFinite(cached) ? cleanNearZero(cached) : fallback;
  }

  /* ============================================================================
     4. DATE & TIME NORMALIZER (مع ایڈجسٹمنٹ ٹوسٹ اور نامقبول اندراج کی ممانعت)
     ============================================================================ */
  function dateToJDN(yearIn, monthIn, dayIn, forceGregorian = null) {
    let y = yearIn;
    let m = monthIn;
    const isGreg = forceGregorian !== null
      ? forceGregorian
      : ((yearIn > 1582) || (yearIn === 1582 && (monthIn > 10 || (monthIn === 10 && dayIn >= 15))));
    if (m <= 2) { y -= 1; m += 12; }
    let B = 0;
    if (isGreg) {
      const A = Math.floor(y / 100);
      B = 2 - A + Math.floor(A / 4);
    }
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + dayIn + B - 1524;
  }

  function jdnToDate(jdn) {
    if (typeof window.jdToDate === 'function') return window.jdToDate(jdn);
    let a = jdn;
    if (jdn >= 2299161) {
      const alpha = Math.floor((jdn - 1867216.25) / 36524.25);
      a = jdn + 1 + alpha - Math.floor(alpha / 4);
    }
    const b = a + 1524;
    const c = Math.floor((b - 122.1) / 365.25);
    const d = Math.floor(365.25 * c);
    const e = Math.floor((b - d) / 30.6001);
    const day = b - d - Math.floor(30.6001 * e);
    const month = e < 14 ? e - 1 : e - 13;
    const year = month > 2 ? c - 4716 : c - 4715;
    return [year, month, day];
  }

  /**
   * @param {Object} opts - { notifyOnAdjust: boolean, rejectOnInvalid: boolean }
   */
  function resolveNormalizedDateTime(opts = {}) {
    const f = document.InForm || {};
    const now = new Date();

    const yEl = f.year, mEl = f.month, dEl = f.day;
    const hEl = f.hour, miEl = f.minute, sEl = f.second;

    const yRaw = (yEl?.value ?? '').trim();
    const mRaw = (mEl?.value ?? '').trim();
    const dRaw = (dEl?.value ?? '').trim();
    const hRaw = (hEl?.value ?? '').trim();
    const miRaw = (miEl?.value ?? '').trim();
    const sRaw = (sEl?.value ?? '').trim();

    const hasDate = Boolean(yRaw || mRaw || dRaw);
    const hasTime = Boolean(hRaw || miRaw || sRaw);

    const yVal = yRaw ? evalMathExpr(yRaw) : now.getFullYear();
    const mVal = mRaw ? evalMathExpr(mRaw) : (hasDate ? 1 : now.getMonth() + 1);
    const dVal = dRaw ? evalMathExpr(dRaw) : (hasDate ? 1 : now.getDate());

    const hVal = hRaw ? evalMathExpr(hRaw) : 0;
    const miVal = miRaw ? evalMathExpr(miRaw) : 0;
    const sVal = sRaw ? evalMathExpr(sRaw) : 0;

    // نامقبول خانے کی درست شناخت
    let invalidEl = null;
    let invalidName = '';
    if (!Number.isFinite(yVal))      { invalidEl = yEl;  invalidName = 'سال'; }
    else if (!Number.isFinite(mVal)) { invalidEl = mEl;  invalidName = 'ماہ'; }
    else if (!Number.isFinite(dVal)) { invalidEl = dEl;  invalidName = 'تاریخ'; }
    else if (!Number.isFinite(hVal)) { invalidEl = hEl;  invalidName = 'گھنٹہ'; }
    else if (!Number.isFinite(miVal)){ invalidEl = miEl; invalidName = 'منٹ'; }
    else if (!Number.isFinite(sVal)) { invalidEl = sEl;  invalidName = 'سیکنڈ'; }

    if (invalidEl || invalidName) {
      if (opts.rejectOnInvalid) {
        rejectInvalidInput(invalidEl, `نامقبول اندراج (${invalidName})`);
      }
      return {
        valid: false,
        validDate: Number.isFinite(yVal) && Number.isFinite(mVal) && Number.isFinite(dVal),
        validTime: Number.isFinite(hVal) && Number.isFinite(miVal) && Number.isFinite(sVal),
        hasDate,
        hasTime,
        invalidEl,
        invalidName
      };
    }

    const dInt = Math.floor(dVal);
    const dFrac = dVal - dInt;
    const totalSec = hVal * 3600 + miVal * 60 + sVal + dFrac * 86400;

    let extraDays = Math.floor(totalSec / 86400);
    let remSec = totalSec - extraDays * 86400;
    if (Math.round(remSec * 1000) >= 86400000) {
      remSec = 0;
      extraDays += 1;
    }

    const adjHour = Math.floor(remSec / 3600);
    const adjMin  = Math.floor((remSec - adjHour * 3600) / 60);
    const adjSec  = cleanNearZero(remSec - adjHour * 3600 - adjMin * 60);

    let baseY = Math.trunc(yVal);
    const mIdx = Math.floor(mVal) - 1;
    baseY += Math.floor(mIdx / 12);
    const baseM = ((mIdx % 12) + 12) % 12 + 1;

    let jdn;
    if (baseY === 1582 && baseM === 10 && dInt >= 15) {
      jdn = dateToJDN(1582, 10, 15, true) + (dInt - 15) + extraDays;
    } else {
      const monthIsGreg = (baseY > 1582) || (baseY === 1582 && baseM > 10);
      jdn = dateToJDN(baseY, baseM, 1, monthIsGreg) + (dInt - 1) + extraDays;
    }

    const [adjYear, adjMonth, adjDay] = jdnToDate(jdn);
    const secParts = adjSec.toFixed(3).split('.');
    const secStr = `${secParts[0].padStart(2, '0')}.${secParts[1]}`;
    const dateStr = `${formatYearNumber(adjYear)}-${pad2(adjMonth)}-${pad2(adjDay)}`;
    const timeStr = `${pad2(adjHour)}:${pad2(adjMin)}:${secStr}`;

    // کیا تاریخ یا وقت میں ایڈجسٹمنٹ یا حسابی عبارت استعمال ہوئی؟
    const usedExpr = [yRaw, mRaw, dRaw, hRaw, miRaw, sRaw].some((r) => {
      const s = normalizeChars(r);
      return /[+*/()]/.test(s) || /.-/.test(s);
    });
    const wasAdjusted =
      usedExpr ||
      adjYear !== Math.trunc(yVal) ||
      adjMonth !== Math.trunc(mVal) ||
      adjDay !== dInt ||
      Math.abs(dFrac) > 1e-9 ||
      adjHour !== Math.trunc(hVal) ||
      adjMin !== Math.trunc(miVal) ||
      Math.abs(adjSec - sVal) > 1e-4;

    if (opts.notifyOnAdjust && wasAdjusted) {
      notifyToast(`ایڈجسٹ: ${dateStr} ${timeStr}`, 'warning');
    }

    return {
      valid: true,
      validDate: true,
      validTime: true,
      hasDate,
      hasTime,
      wasAdjusted,
      year: adjYear,
      month: adjMonth,
      day: adjDay,
      hour: adjHour,
      minute: adjMin,
      second: adjSec,
      dateStr,
      timeStr
    };
  }

  /* ============================================================================
     5. GLOBAL EXPORTS
     ============================================================================ */
  const api = {
    cleanNearZero,
    toPlainDecimalString,
    normalizeChars,
    evalMathExpr,
    parseSmartNumber,
    parseAndFormatField,
    readFieldDecimal,
    rejectInvalidInput,
    resolveNormalizedDateTime
  };

  window.AlmanacParsers = api;
  Object.assign(window, api);
})();
