/**
 * js/core/formatters.js
 * تمام فلکیاتی اور وقتی ویلیوز کی فارمیٹنگ کا مرکزی ماڈیول
 * - ٹاپ بار کے تین آپشنز (dms | time | decimal) کے ساتھ مکمل ہم آہنگ
 * - ڈیفالٹ ڈگری علامتیں: °  ′  ″
 * - اردو/عربی علامتوں کی صورت میں خودکار BiDi جہت (RLI/LRI) کی حفاظت
 */
(function () {
  'use strict';

  const RTL_REGEX = /[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  const LRI = '\u2066';
  const RLI = '\u2067';
  const PDI = '\u2069';

  const DEFAULT_CONFIG = {
    mode: 'dms',          // 'dms' | 'time' | 'decimal'
    degSym: '°',
    minSym: '′',
    secSym: '″',
    timeHourSym: ':',
    timeMinSym: ':',
    timeSecSym: ''
  };

  function getConfig() {
    const cfg = window.angleFormatConfig;
    if (!cfg || typeof cfg !== 'object') {
      window.angleFormatConfig = { ...DEFAULT_CONFIG };
      return window.angleFormatConfig;
    }
    return {
      mode: cfg.mode || DEFAULT_CONFIG.mode,
      degSym: cfg.degSym !== undefined ? cfg.degSym : DEFAULT_CONFIG.degSym,
      minSym: cfg.minSym !== undefined ? cfg.minSym : DEFAULT_CONFIG.minSym,
      secSym: cfg.secSym !== undefined ? cfg.secSym : DEFAULT_CONFIG.secSym,
      timeHourSym: cfg.timeHourSym !== undefined ? cfg.timeHourSym : DEFAULT_CONFIG.timeHourSym,
      timeMinSym: cfg.timeMinSym !== undefined ? cfg.timeMinSym : DEFAULT_CONFIG.timeMinSym,
      timeSecSym: cfg.timeSecSym !== undefined ? cfg.timeSecSym : DEFAULT_CONFIG.timeSecSym
    };
  }

  function isDecimalMode() {
    return getConfig().mode === 'decimal';
  }

  function hasRtl(str) {
    return RTL_REGEX.test(String(str || ''));
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /**
   * ستینی (Sexagesimal) تقسیم کا بنیادی فنکشن (راؤنڈنگ اوور فلو کی مکمل حفاظت کے ساتھ)
   */
  function splitSexagesimal(absVal, secDecimals = 2) {
    const dec = Math.max(0, Math.min(6, Math.trunc(secDecimals)));
    const factor = Math.pow(10, dec);

    let totalSec = Math.round(absVal * 3600 * factor) / factor;
    let d = Math.floor(totalSec / 3600);
    totalSec -= d * 3600;

    let m = Math.floor(totalSec / 60);
    let s = Math.round((totalSec - m * 60) * factor) / factor;

    if (s >= 60) {
      s = 0;
      m += 1;
    }
    if (m >= 60) {
      m = 0;
      d += 1;
    }

    const sFixed = dec > 0 ? s.toFixed(dec) : String(Math.round(s));
    const sStr = s < 10 ? '0' + sFixed : sFixed;

    return { d, m, s, sStr };
  }

  /**
   * اردو/انگریزی علامتوں کے مطابق جہت (BiDi) درست رکھتے ہوئے ستینی عبارت جوڑنا
   */
  function composeSexagesimal(sign, p1, sym1, p2, sym2, p3, sym3, hemiLabel) {
    const rtlDetected = hasRtl(sym1) || hasRtl(sym2) || hasRtl(sym3) || hasRtl(hemiLabel);

    if (rtlDetected) {
      const n1 = `${LRI}${sign}${p1}${PDI}`;
      const n2 = `${LRI}${p2}${PDI}`;
      const n3 = `${LRI}${p3}${PDI}`;
      const sep1 = hasRtl(sym1) && !/^\s/.test(sym1) ? ' ' + sym1 : sym1;
      const sep2 = hasRtl(sym2) && !/^\s/.test(sym2) ? ' ' + sym2 : sym2;
      const sep3 = hasRtl(sym3) && !/^\s/.test(sym3) ? ' ' + sym3 : sym3;
      const tail1 = hasRtl(sym1) && !/\s$/.test(sym1) ? ' ' : '';
      const tail2 = hasRtl(sym2) && !/\s$/.test(sym2) ? ' ' : '';
      const hemiPart = hemiLabel ? ` ${hemiLabel}` : '';
      return `${RLI}${n1}${sep1}${tail1}${n2}${sep2}${tail2}${n3}${sep3}${hemiPart}${PDI}`;
    }

    const hemiPart = hemiLabel ? ` ${hemiLabel}` : '';
    return `${LRI}${sign}${p1}${sym1}${p2}${sym2}${p3}${sym3}${hemiPart}${PDI}`;
  }

  /**
   * زاویہ (Angle) فارمیٹنگ — ان پٹ ڈگری میں
   * @param {number} degVal      - زاویہ (ڈگری)
   * @param {number} secDecimals - سیکنڈ کے اعشاری ہندسے (بائی ڈیفالٹ 2)
   * @param {Object} opts        - { showPlus, hemi: ['N','S']|['E','W'], padDeg, decPlaces }
   */
  function formatAngle(degVal, secDecimals = 2, opts = {}) {
    if (!Number.isFinite(degVal)) return '';
    const cfg = getConfig();

    const hemi = Array.isArray(opts.hemi) && opts.hemi.length === 2 ? opts.hemi : null;
    const isNeg = degVal < 0;
    const absVal = Math.abs(degVal);
    const hemiLabel = hemi ? (isNeg ? hemi[1] : hemi[0]) : '';
    const sign = hemi ? '' : (isNeg ? '-' : (opts.showPlus ? '+' : ''));

    if (cfg.mode === 'decimal') {
      const dp = opts.decPlaces !== undefined ? opts.decPlaces : Math.min(6, secDecimals + 4);
      const numStr = `${LRI}${sign}${absVal.toFixed(dp)}${PDI}`;
      if (!hemiLabel) return numStr;
      return hasRtl(hemiLabel) ? `${RLI}${numStr} ${hemiLabel}${PDI}` : `${LRI}${sign}${absVal.toFixed(dp)} ${hemiLabel}${PDI}`;
    }

    const { d, m, sStr } = splitSexagesimal(absVal, secDecimals);
    const dStr = opts.padDeg === 3
      ? String(d).padStart(3, '0')
      : (opts.padDeg === 0 ? String(d) : pad2(d));

    return composeSexagesimal(sign, dStr, cfg.degSym, pad2(m), cfg.minSym, sStr, cfg.secSym, hemiLabel);
  }

  /**
   * وقت (Time) فارمیٹنگ — ان پٹ گھنٹوں (Hours) میں
   * @param {number} hoursVal    - وقت (گھنٹے)
   * @param {number} secDecimals - سیکنڈ کے اعشاری ہندسے (بائی ڈیفالٹ 1)
   * @param {Object} opts        - { wrap24, showPlus, decPlaces }
   */
  function formatTime(hoursVal, secDecimals = 1, opts = {}) {
    if (!Number.isFinite(hoursVal)) return '';
    const cfg = getConfig();

    let val = hoursVal;
    if (opts.wrap24) {
      val = ((val % 24) + 24) % 24;
    }

    const isNeg = val < 0;
    const absVal = Math.abs(val);
    const sign = isNeg ? '-' : (opts.showPlus ? '+' : '');

    if (cfg.mode === 'decimal') {
      const dp = opts.decPlaces !== undefined ? opts.decPlaces : Math.min(6, secDecimals + 4);
      return `${LRI}${sign}${absVal.toFixed(dp)}${PDI}`;
    }

    const { d, m, sStr } = splitSexagesimal(absVal, secDecimals);
    const h = opts.wrap24 ? (d % 24) : d;

    return composeSexagesimal(sign, pad2(h), cfg.timeHourSym, pad2(m), cfg.timeMinSym, sStr, cfg.timeSecSym, '');
  }

  /**
   * صرف منٹ اور سیکنڈ (مثلاً تعدیلِ ایام یا چھوٹے وقفے — ان پٹ سیکنڈز میں)
   */
  function formatSecondsAsTime(totalSeconds, secDecimals = 1, opts = {}) {
    if (!Number.isFinite(totalSeconds)) return '';
    return formatTime(totalSeconds / 3600, secDecimals, opts);
  }

  /**
   * عام عددی (Number) فارمیٹنگ
   */
  function formatNumber(val, decimals = 4, showPlus = false) {
    if (!Number.isFinite(val)) return '';
    const sign = (showPlus && val > 0) ? '+' : '';
    return `${LRI}${sign}${val.toFixed(decimals)}${PDI}`;
  }

  /**
   * ڈیٹا ٹائپ کے مطابق یکجا فارمیٹر
   * @param {number} value
   * @param {'angle'|'time'|'number'} dataType
   * @param {number} decimals
   * @param {Object} opts
   */
  function formatByType(value, dataType = 'angle', decimals = 2, opts = {}) {
    if (dataType === 'time') return formatTime(value, decimals, opts);
    if (dataType === 'number') return formatNumber(value, decimals, Boolean(opts.showPlus));
    return formatAngle(value, decimals, opts);
  }

  /**
   * تاریخ (YYYY-MM-DD) کی فارمیٹنگ
   */
  function formatDateYMD(y, m, d) {
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return '';
    const yr = Math.trunc(y);
    const yStr = yr < 0 ? '-' + String(Math.abs(yr)).padStart(4, '0') : String(yr).padStart(4, '0');
    return `${LRI}${yStr}-${pad2(Math.trunc(m))}-${pad2(Math.trunc(d))}${PDI}`;
  }

  // ================= مختصر معاون فنکشنز (Global Compatibility) =================
  const f24 = (h, dec = 1) => formatTime(h, dec, { wrap24: true });

  window.formatAngle = formatAngle;
  window.formatTime = formatTime;
  window.formatSecondsAsTime = formatSecondsAsTime;
  window.formatNumber = formatNumber;
  window.formatByType = formatByType;
  window.formatDateYMD = formatDateYMD;
  window.f24 = f24;

  window.AlmanacFormatters = {
    getConfig,
    isDecimalMode,
    hasRtl,
    splitSexagesimal,
    formatAngle,
    formatTime,
    formatSecondsAsTime,
    formatNumber,
    formatByType,
    formatDateYMD,
    f24
  };
})();
