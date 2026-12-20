/**
 * myTimeScale.js
 * IERS Data Center کے معیار کے مطابق جامع ٹائم اسکیل، EOP اور کیلنڈر کنورٹر
 * صفحہ کیلکولیشن (#page-calc) کے لیے مستقل اسکرپٹ
 * myIersEngine.js (myIersRawData.js)، IAU 2000/2006، myFields.js اور myRunner.js سے مکمل ہم آہنگ
 */
(function () {
  'use strict';

  // ================= 1. IAU / IERS مستقلات =================
  const DAY_SEC = 86400;
  const MJD_EPOCH = 2400000.5;
  const J2000_JD = 2451545.0;            // 2000-01-01 12:00:00 TT
  const B1900_JD = 2415020.31352;        // Besselian Epoch B1900.0
  const TROPICAL_YEAR = 365.242198781;   // Besselian year length (days)
  const GREGORIAN_START_Z = 2299161;     // 1582-10-15 00:00:00 UT (JD = 2299160.5)

  const UTC_ERA_START_JD = 2441317.5;    // 1972-01-01 00:00:00 UTC
  const GPS_EPOCH_JD = 2444244.5;        // 1980-01-06 00:00:00 UTC / GPS (MJD 44244.0)
  const CONTINUOUS_UTC_JD = 2461545.5;   // 2027-05-20 00:00:00 UT (37s فکس)

  const TT_MINUS_TAI = 32.184;           // exact (s)
  const TAI_MINUS_GPS = 19.0;            // exact (s)
  const T0_JD = 2443144.5003725;         // 1977-01-01 00:00:32.184 TT (IAU 2000/2006)
  const LG = 6.969290134e-10;            // IAU 2000 defining constant for TCG
  const LB = 1.550519768e-8;             // IAU 2006 defining constant for TCB
  const TDB0 = -6.55e-5;                 // IAU 2006 defining constant (s)

  // IERS Bulletin C — بنیادی لیپ سیکنڈز (انجن دستیاب ہونے پر اس کی تازہ فہرست استعمال ہوگی)
  const FALLBACK_LEAP_RECORDS = [
    [1972, 1, 1, 10], [1972, 7, 1, 11], [1973, 1, 1, 12], [1974, 1, 1, 13],
    [1975, 1, 1, 14], [1976, 1, 1, 15], [1977, 1, 1, 16], [1978, 1, 1, 17],
    [1979, 1, 1, 18], [1980, 1, 1, 19], [1981, 7, 1, 20], [1982, 7, 1, 21],
    [1983, 7, 1, 22], [1985, 7, 1, 23], [1988, 1, 1, 24], [1990, 1, 1, 25],
    [1991, 1, 1, 26], [1992, 7, 1, 27], [1993, 7, 1, 28], [1994, 7, 1, 29],
    [1996, 1, 1, 30], [1997, 7, 1, 31], [1999, 1, 1, 32], [2006, 1, 1, 33],
    [2009, 1, 1, 34], [2012, 7, 1, 35], [2015, 7, 1, 36], [2017, 1, 1, 37]
  ].map(([y, m, d, leap]) => {
    const jdUtc = calendarToJDLocal(y, m, d, true);
    return {
      y, m, d, leap,
      key: y * 10000 + m * 100 + d,
      jdUtc: jdUtc,
      jdTai: jdUtc + leap / DAY_SEC
    };
  });

  const WEEKDAYS_UR = ['اتوار', 'پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ'];
  const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const SCALE_OPTIONS = [
    { value: 'UTC', label: 'UTC — معیاری عالمی وقت' },
    { value: 'UT1', label: 'UT1 — عالمی گردشی وقت' },
    { value: 'TAI', label: 'TAI — بین الاقوامی ایٹمی وقت' },
    { value: 'TT',  label: 'TT — ارضی / زیجی وقت' },
    { value: 'TDB', label: 'TDB — مرکزِ ثقل حرکی وقت' },
    { value: 'TCG', label: 'TCG — ارض مرکزی محدداتی وقت' },
    { value: 'TCB', label: 'TCB — نظامِ شمسی محدداتی وقت' },
    { value: 'GPS', label: 'GPS — جی پی ایس وقت' }
  ];

  let inputMode = 'cal';       // 'cal' | 'jd' | 'mjd'
  let deltaMode = 'auto';      // 'auto' (IERS/USNO/Model) | 'settings' (Manual InForm)
  let lastResult = null;
  let engineListenerBound = false;

  // ================= 2. بنیادی کیلنڈر، ہندسے اور اطلاعات =================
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

  function showError(msg) {
    if (!msg) return;
    if (typeof window.showAlertCard === 'function') {
      window.showAlertCard({ type: 'error', title: 'ٹائم اسکیل خطا', message: msg });
    } else {
      notifyToast(msg);
    }
  }

  function normalizeDigits(str) {
    return String(str ?? '')
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/٫/g, '.');
  }

  function parseNumeric(raw) {
    if (raw === null || raw === undefined) return NaN;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
    const s = normalizeDigits(raw).trim();
    if (!s) return NaN;
    if (typeof window.evalMathExpr === 'function') {
      return window.evalMathExpr(s);
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function isGregorianBaseDate(year, month, day) {
    if (year > 1582) return true;
    if (year < 1582) return false;
    if (month > 10) return true;
    if (month < 10) return false;
    return day >= 15;
  }

  function calendarToJDLocal(year, month, dayWithFraction, forceGregorian) {
    const useGregorian = typeof forceGregorian === 'boolean'
      ? forceGregorian
      : isGregorianBaseDate(year, month, dayWithFraction);
    let y = year;
    let m = month;
    if (m <= 2) { y -= 1; m += 12; }
    let B = 0;
    if (useGregorian) {
      const A = Math.floor(y / 100);
      B = 2 - A + Math.floor(A / 4);
    }
    return Math.floor(365.25 * (y + 4716))
      + Math.floor(30.6001 * (m + 1))
      + dayWithFraction + B - 1524.5;
  }

  function jdToCalendarPrecise(jd, secDecimals = 3) {
    const factor = Math.pow(10, secDecimals);
    const unitsPerDay = DAY_SEC * factor;
    const jdPlus = jd + 0.5;
    let adjZ = Math.floor(jdPlus);
    const F = jdPlus - adjZ;

    let units = Math.round(F * unitsPerDay);
    if (units >= unitsPerDay) {
      adjZ += Math.floor(units / unitsPerDay);
      units %= unitsPerDay;
    } else if (units < 0) {
      const borrow = Math.ceil(-units / unitsPerDay);
      adjZ -= borrow;
      units += borrow * unitsPerDay;
    }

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

    const unitsPerHour = 3600 * factor;
    const unitsPerMin = 60 * factor;
    const hour = Math.floor(units / unitsPerHour);
    const remH = units % unitsPerHour;
    const minute = Math.floor(remH / unitsPerMin);
    const second = (remH % unitsPerMin) / factor;

    return { year, month, day, hour, minute, second, isGregorian, z: adjZ };
  }

  function formatYearPart(y) {
    const trunc = Math.trunc(y);
    return trunc < 0
      ? '-' + String(Math.abs(trunc)).padStart(4, '0')
      : String(trunc).padStart(4, '0');
  }

  function formatCalTimestamp(cal, secDecimals = 3) {
    if (!cal) return '—';
    const yy = formatYearPart(cal.year);
    const mo = String(cal.month).padStart(2, '0');
    const dd = String(cal.day).padStart(2, '0');
    const hh = String(cal.hour).padStart(2, '0');
    const mi = String(cal.minute).padStart(2, '0');
    const pad = secDecimals > 0 ? (3 + secDecimals) : 2;
    const ss = cal.second.toFixed(secDecimals).padStart(pad, '0');
    return `${yy}-${mo}-${dd} ${hh}:${mi}:${ss}`;
  }

  function formatSignedUnit(val, decimals, unit) {
    if (!Number.isFinite(val)) return '—';
    const fixed = Math.abs(val).toFixed(decimals);
    if (Number(fixed) === 0) return '+' + (0).toFixed(decimals) + unit;
    return (val >= 0 ? '+' : '-') + fixed + unit;
  }

  function formatSignedSec(val, decimals = 4) {
    return formatSignedUnit(val, decimals, ' s');
  }

  function formatSigmaSec(val) {
    if (!Number.isFinite(val)) return '—';
    if (val < 0.001) return '±' + val.toFixed(5) + ' s';
    if (val < 0.1) return '±' + val.toFixed(4) + ' s';
    return '±' + val.toFixed(3) + ' s';
  }

  function formatAngleOut(deg) {
    if (!Number.isFinite(deg)) return '—';
    if (typeof window.formatAngleValue === 'function') {
      return window.formatAngleValue(deg, 3, 6);
    }
    return deg.toFixed(6) + '°';
  }

  // ================= 3. فلکیاتی و اضافیتی ٹائم اسکیل فارمولے =================
  function getActiveLeapRecords() {
    if (window.ZijIersEngine && typeof window.ZijIersEngine.getLeapTable === 'function') {
      const list = window.ZijIersEngine.getLeapTable();
      if (Array.isArray(list) && list.length > 0) return list;
    }
    return FALLBACK_LEAP_RECORDS;
  }

  // USNO Circular 179 (Kaplan 2005) — TDB - TT (دقّت ~10 مائیکرو سیکنڈ)
  function calcTdbMinusTtSeconds(jdTT) {
    const T = (jdTT - J2000_JD) / 36525.0;
    return 0.001657 * Math.sin(628.3076 * T + 6.2401)
      + 0.000022 * Math.sin(575.3385 * T + 4.2970)
      + 0.000014 * Math.sin(1256.6152 * T + 6.1969)
      + 0.000005 * Math.sin(606.9777 * T + 4.0212)
      + 0.000005 * Math.sin(52.9691 * T + 0.4444)
      + 0.000002 * Math.sin(21.3299 * T + 5.5431)
      + 0.000010 * T * Math.sin(628.3076 * T + 4.2490);
  }

  // IAU 2000 Resolution B1.9 — TCG - TT (سیکنڈز)
  function calcTcgMinusTtSeconds(jdTT) {
    return (LG / (1 - LG)) * (jdTT - T0_JD) * DAY_SEC;
  }

  // IAU 2006 Resolution B3 — TCB - TDB (سیکنڈز)
  function calcTcbMinusTdbSeconds(jdTDB) {
    return (LB * (jdTDB - T0_JD) * DAY_SEC - TDB0) / (1 - LB);
  }

  // IAU 2000 — Earth Rotation Angle (ڈگری میں، 0 تا 360)
  function calcEraDeg(jdUT1) {
    const dU = jdUT1 - J2000_JD;
    const f = dU - Math.trunc(dU);
    let turns = (0.7790572732640 + 0.00273781191135448 * dU + f) % 1;
    if (turns < 0) turns += 1;
    return turns * 360.0;
  }

  // IAU 2006 — GMST (ڈگری میں، 0 تا 360)
  function calcGmstDeg(jdUT1, jdTT) {
    const eraDeg = calcEraDeg(jdUT1);
    const T = (jdTT - J2000_JD) / 36525.0;
    const polyArcsec = 0.014506
      + T * (4612.156534
      + T * (1.3915817
      + T * (-0.00000044
      + T * (-0.000029956
      + T * (-0.0000000368)))));
    let deg = (eraDeg + polyArcsec / 3600.0) % 360.0;
    if (deg < 0) deg += 360.0;
    return deg;
  }

  // لیپ سیکنڈز (UTC تاریخ سے)
  function getLeapSecondsFromUtcJD(jdUtc) {
    if (!Number.isFinite(jdUtc) || jdUtc < UTC_ERA_START_JD) return null;
    const records = getActiveLeapRecords();
    const latest = records[records.length - 1];
    if (jdUtc >= CONTINUOUS_UTC_JD && latest.jdUtc < CONTINUOUS_UTC_JD) return latest.leap;
    for (let i = records.length - 1; i >= 0; i--) {
      if (jdUtc >= records[i].jdUtc) return records[i].leap;
    }
    return 10;
  }

  // TAI سے UTC میں عین تبدیلی (لیپ سیکنڈ 23:59:60 کی شناخت سمیت)
  function convertTaiToUtc(jdTai) {
    const records = getActiveLeapRecords();
    const minTai = UTC_ERA_START_JD + 10 / DAY_SEC;
    if (jdTai < minTai) {
      return { available: false, leapSec: null, jdUtc: NaN, isLeapSecond: false, formatted: 'غیر لاگو (قبل از 1972)' };
    }

    const latest = records[records.length - 1];
    if (jdTai >= CONTINUOUS_UTC_JD + latest.leap / DAY_SEC && latest.jdUtc < CONTINUOUS_UTC_JD) {
      const jdUtc = jdTai - latest.leap / DAY_SEC;
      return {
        available: true,
        leapSec: latest.leap,
        jdUtc: jdUtc,
        isLeapSecond: false,
        formatted: formatCalTimestamp(jdToCalendarPrecise(jdUtc, 3), 3)
      };
    }

    // عین لیپ سیکنڈ (23:59:60.xxx) کی جانچ
    for (let i = 1; i < records.length; i++) {
      const rec = records[i];
      const leapSecStartTai = rec.jdTai - (1 / DAY_SEC);
      if (jdTai >= leapSecStartTai && jdTai < rec.jdTai) {
        const fracSec = (jdTai - leapSecStartTai) * DAY_SEC;
        const prevDayCal = jdToCalendarPrecise(rec.jdUtc - 0.5, 0);
        const ss = (60 + fracSec).toFixed(3).padStart(6, '0');
        const formatted = `${formatYearPart(prevDayCal.year)}-${String(prevDayCal.month).padStart(2, '0')}-${String(prevDayCal.day).padStart(2, '0')} 23:59:${ss}`;
        return {
          available: true,
          leapSec: rec.leap - 1,
          jdUtc: rec.jdUtc - (1 - fracSec) / DAY_SEC,
          isLeapSecond: true,
          formatted: formatted + ' (لیپ)'
        };
      }
    }

    let leap = 10;
    for (let i = records.length - 1; i >= 0; i--) {
      if (jdTai >= records[i].jdTai) {
        leap = records[i].leap;
        break;
      }
    }
    const jdUtc = jdTai - leap / DAY_SEC;
    return {
      available: true,
      leapSec: leap,
      jdUtc: jdUtc,
      isLeapSecond: false,
      formatted: formatCalTimestamp(jdToCalendarPrecise(jdUtc, 3), 3)
    };
  }

  function fallbackAstronomicalDeltaT(y) {
    if (window.ZijIersEngine && typeof window.ZijIersEngine.calcAstronomicalDeltaT === 'function') {
      return window.ZijIersEngine.calcAstronomicalDeltaT(y);
    }
    if (typeof window.calcAstronomicalDeltaT === 'function') {
      return window.calcAstronomicalDeltaT(y);
    }
    const u = (y - 1820) / 100;
    return -20 + 32 * u * u;
  }

  function jdToDecimalYear(jd) {
    const cal = jdToCalendarPrecise(jd, 0);
    const startGreg = cal.year > 1582;
    const nextGreg = (cal.year + 1) > 1582;
    const jd0 = calendarToJDLocal(cal.year, 1, 1, startGreg);
    const jd1 = calendarToJDLocal(cal.year + 1, 1, 1, nextGreg);
    return cal.year + (jd - jd0) / (jd1 - jd0);
  }

  /**
   * ΔT اور EOP پیرامیٹرز کا حصول:
   * 1. 'settings' موڈ میں سیٹنگز کے دستی DeltaT / LeapSec / DUT1 (اور EOP بدستور انجن سے)
   * 2. 'auto' موڈ میں مرکزی انجن myIersEngine.js (مکمل EOP، LOD، ±σ، Hermite اندراج سمیت)
   * 3. متبادل کے طور پر ZijDeltaTData / myFields.js / NASA ماڈل
   */
  function lookupDeltaTAndEop(jdUT1) {
    const engineRec = (window.ZijIersEngine && typeof window.ZijIersEngine.getRecord === 'function')
      ? window.ZijIersEngine.getRecord(jdUT1)
      : null;

    if (deltaMode === 'settings') {
      const form = document.forms['InForm'];
      const deltaEl = (form && form.elements['delta']) || document.getElementById('in-delta');
      const leapEl = (form && form.elements['leap_sec']) || document.getElementById('in-leap_sec');
      const dut1El = (form && form.elements['dut1']) || document.getElementById('in-dut1');

      const dRaw = deltaEl ? String(deltaEl.value ?? '').trim() : '';
      if (dRaw) {
        const dVal = parseNumeric(dRaw);
        if (Number.isFinite(dVal)) {
          return Object.assign({}, engineRec || {}, {
            deltaT: dVal,
            sigma: NaN,
            source: 'settings-delta',
            label: 'سیٹنگ (دستی ΔT)',
            isDefinitive: false,
            isPrediction: false,
            isModel: false
          });
        }
      }
      const lVal = leapEl ? parseNumeric(leapEl.value) : NaN;
      const uVal = dut1El ? parseNumeric(dut1El.value) : NaN;
      if (Number.isFinite(lVal)) {
        const dut1 = Number.isFinite(uVal) ? uVal : 0;
        return Object.assign({}, engineRec || {}, {
          deltaT: lVal + TT_MINUS_TAI - dut1,
          sigma: NaN,
          source: 'settings-dut1',
          label: 'سیٹنگ (Leap/DUT1)',
          isDefinitive: false,
          isPrediction: false,
          isModel: false
        });
      }
    }

    // 1. مرکزی IERS انجن (myIersEngine.js)
    if (engineRec && Number.isFinite(engineRec.deltaT)) {
      return engineRec;
    }

    // 2. متبادل ZijDeltaTData
    if (window.ZijDeltaTData && typeof window.ZijDeltaTData.getDeltaT === 'function') {
      const rec = window.ZijDeltaTData.getDeltaT(jdUT1);
      if (rec && Number.isFinite(rec.deltaT)) {
        return rec;
      }
    }

    // 3. myFields.js کا داخلی ماڈل
    if (jdUT1 >= UTC_ERA_START_JD && typeof window.getHistoricalUtcDefaults === 'function') {
      const cal = jdToCalendarPrecise(jdUT1, 3);
      const info = window.getHistoricalUtcDefaults({ valid: true, jd: jdUT1, ut: cal });
      if (info && info.leapSec !== null && info.dut1 !== null) {
        return {
          deltaT: info.leapSec + TT_MINUS_TAI - info.dut1,
          source: info.era === 'continuous' ? 'model-future' : 'model-utc',
          label: info.era === 'continuous' ? 'تخمینی (مستقبل)' : 'تخمینی (داخلی ماڈل)',
          isDefinitive: false
        };
      }
    }

    // 4. NASA ماڈل
    const decY = jdToDecimalYear(jdUT1);
    return {
      deltaT: fallbackAstronomicalDeltaT(decY),
      source: jdUT1 < UTC_ERA_START_JD ? 'nasa-historic' : 'nasa-future',
      label: jdUT1 < UTC_ERA_START_JD ? 'NASA تاریخی ماڈل' : 'NASA مستقبلی ماڈل',
      isDefinitive: false
    };
  }

  // TT سے UT1 کا دقیق حل (دقّت < 1 نینو سیکنڈ)
  function solveUt1FromTt(jdTT) {
    let jdUT1 = jdTT;
    let info = lookupDeltaTAndEop(jdUT1);
    for (let k = 0; k < 4; k++) {
      info = lookupDeltaTAndEop(jdUT1);
      const next = jdTT - info.deltaT / DAY_SEC;
      if (Math.abs(next - jdUT1) * DAY_SEC < 1e-8) {
        jdUT1 = next;
        break;
      }
      jdUT1 = next;
    }
    info = lookupDeltaTAndEop(jdUT1);
    return { jdUT1: jdTT - info.deltaT / DAY_SEC, info: info };
  }

  function solveTtFromTdb(jdTDB) {
    let jdTT = jdTDB;
    for (let k = 0; k < 3; k++) {
      jdTT = jdTDB - calcTdbMinusTtSeconds(jdTT) / DAY_SEC;
    }
    return jdTT;
  }

  /**
   * کسی بھی ان پٹ ٹائم اسکیل کے JD کو تمام IERS/IAU پیمانوں اور EOP قدروں میں تبدیل کرتا ہے
   */
  function computeAllScales(scale, jdInput) {
    let jdTT = NaN;
    let jdUT1 = NaN;
    let dtInfo = null;
    let note = '';

    switch (scale) {
      case 'UT1': {
        jdUT1 = jdInput;
        dtInfo = lookupDeltaTAndEop(jdUT1);
        jdTT = jdUT1 + dtInfo.deltaT / DAY_SEC;
        break;
      }
      case 'UTC': {
        if (jdInput < UTC_ERA_START_JD) {
          note = '1972 سے قبل UTC رائج نہیں تھا؛ اندراج کو UT1 شمار کیا گیا۔';
          jdUT1 = jdInput;
          dtInfo = lookupDeltaTAndEop(jdUT1);
          jdTT = jdUT1 + dtInfo.deltaT / DAY_SEC;
        } else {
          const leap = getLeapSecondsFromUtcJD(jdInput);
          const jdTai = jdInput + leap / DAY_SEC;
          jdTT = jdTai + TT_MINUS_TAI / DAY_SEC;
          const solved = solveUt1FromTt(jdTT);
          jdUT1 = solved.jdUT1;
          dtInfo = solved.info;
        }
        break;
      }
      case 'TAI': {
        jdTT = jdInput + TT_MINUS_TAI / DAY_SEC;
        const solved = solveUt1FromTt(jdTT);
        jdUT1 = solved.jdUT1;
        dtInfo = solved.info;
        break;
      }
      case 'TT': {
        jdTT = jdInput;
        const solved = solveUt1FromTt(jdTT);
        jdUT1 = solved.jdUT1;
        dtInfo = solved.info;
        break;
      }
      case 'TDB': {
        jdTT = solveTtFromTdb(jdInput);
        const solved = solveUt1FromTt(jdTT);
        jdUT1 = solved.jdUT1;
        dtInfo = solved.info;
        break;
      }
      case 'TCG': {
        jdTT = T0_JD + (1 - LG) * (jdInput - T0_JD);
        const solved = solveUt1FromTt(jdTT);
        jdUT1 = solved.jdUT1;
        dtInfo = solved.info;
        break;
      }
      case 'TCB': {
        const jdTDB = T0_JD + (1 - LB) * (jdInput - T0_JD) + (TDB0 / DAY_SEC);
        jdTT = solveTtFromTdb(jdTDB);
        const solved = solveUt1FromTt(jdTT);
        jdUT1 = solved.jdUT1;
        dtInfo = solved.info;
        break;
      }
      case 'GPS': {
        if (jdInput < GPS_EPOCH_JD) {
          note = 'GPS وقت کا آغاز 6 جنوری 1980 سے ہوا؛ قبل از 1980 قدر قیاسی ہے۔';
        }
        const jdTai = jdInput + TAI_MINUS_GPS / DAY_SEC;
        jdTT = jdTai + TT_MINUS_TAI / DAY_SEC;
        const solved = solveUt1FromTt(jdTT);
        jdUT1 = solved.jdUT1;
        dtInfo = solved.info;
        break;
      }
      default:
        return null;
    }

    const deltaT = (jdTT - jdUT1) * DAY_SEC;
    const jdTAI = jdTT - TT_MINUS_TAI / DAY_SEC;
    const utcInfo = convertTaiToUtc(jdTAI);

    const tdbMinusTt = calcTdbMinusTtSeconds(jdTT);
    const jdTDB = jdTT + tdbMinusTt / DAY_SEC;

    const tcgMinusTt = calcTcgMinusTtSeconds(jdTT);
    const jdTCG = jdTT + tcgMinusTt / DAY_SEC;

    const tcbMinusTdb = calcTcbMinusTdbSeconds(jdTDB);
    const jdTCB = jdTDB + tcbMinusTdb / DAY_SEC;

    const jdGPS = jdTAI - TAI_MINUS_GPS / DAY_SEC;
    const gpsDays = jdGPS - GPS_EPOCH_JD;
    const gpsAvailable = gpsDays >= 0;
    const gpsWeek = gpsAvailable ? Math.floor(gpsDays / 7) : null;
    const gpsSow = gpsAvailable ? (gpsDays - gpsWeek * 7) * DAY_SEC : null;

    const dut1 = utcInfo.available ? (jdUT1 - utcInfo.jdUtc) * DAY_SEC : NaN;
    const ttMinusUtc = utcInfo.available ? (jdTT - utcInfo.jdUtc) * DAY_SEC : NaN;

    const ut1Cal = jdToCalendarPrecise(jdUT1, 3);
    const ttCal = jdToCalendarPrecise(jdTT, 3);
    const taiCal = jdToCalendarPrecise(jdTAI, 3);
    const tdbCal = jdToCalendarPrecise(jdTDB, 3);
    const tcgCal = jdToCalendarPrecise(jdTCG, 3);
    const tcbCal = jdToCalendarPrecise(jdTCB, 3);
    const gpsCal = gpsAvailable ? jdToCalendarPrecise(jdGPS, 3) : null;

    const startOfYearJD = calendarToJDLocal(ut1Cal.year, 1, 1, ut1Cal.year > 1582);
    const dayStartJD = calendarToJDLocal(ut1Cal.year, ut1Cal.month, ut1Cal.day, ut1Cal.isGregorian);
    const doy = Math.round(dayStartJD - startOfYearJD) + 1;
    const wdIdx = ((ut1Cal.z + 1) % 7 + 7) % 7;

    const julianEpoch = 2000.0 + (jdTT - J2000_JD) / 365.25;
    const besselianEpoch = 1900.0 + (jdTT - B1900_JD) / TROPICAL_YEAR;

    const eraDeg = calcEraDeg(jdUT1);
    const gmstDeg = calcGmstDeg(jdUT1, jdTT);

    const isDefinitive = Boolean(
      dtInfo && (dtInfo.isDefinitive || dtInfo.source === 'iers-c04' || dtInfo.source === 'iers-daily' || dtInfo.source === 'usno-historic')
    );

    return {
      inputScale: scale,
      note: note,
      sourceLabel: dtInfo ? dtInfo.label : 'تخمینی',
      sourceKey: dtInfo ? dtInfo.source : 'model',
      isDefinitive: isDefinitive,
      interpolation: dtInfo ? dtInfo.interpolation : null,

      jdUT1, jdTT, jdTAI, jdTDB, jdTCG, jdTCB, jdGPS,
      jdUTC: utcInfo.jdUtc,
      mjdUT1: jdUT1 - MJD_EPOCH,
      mjdTT: jdTT - MJD_EPOCH,

      utcText: utcInfo.formatted,
      ut1Text: formatCalTimestamp(ut1Cal, 3),
      taiText: formatCalTimestamp(taiCal, 3),
      ttText: formatCalTimestamp(ttCal, 3),
      tdbText: formatCalTimestamp(tdbCal, 3),
      tcgText: formatCalTimestamp(tcgCal, 3),
      tcbText: formatCalTimestamp(tcbCal, 3),
      gpsText: gpsAvailable ? formatCalTimestamp(gpsCal, 3) : 'غیر لاگو (قبل از 1980)',

      gpsAvailable,
      gpsWeek,
      gpsSow,

      deltaT,
      sigma: dtInfo ? dtInfo.sigma : NaN,
      leapSec: utcInfo.leapSec,
      dut1,
      ttMinusUtc,
      tdbMinusTt,
      tcgMinusTt,
      tcbMinusTdb,

      // EOP پیرامیٹرز (myIersEngine.js سے)
      lodMs: dtInfo ? dtInfo.lodMs : NaN,
      pmX: dtInfo ? dtInfo.pmX : NaN,
      pmY: dtInfo ? dtInfo.pmY : NaN,
      dXMas: dtInfo ? dtInfo.dXMas : NaN,
      dYMas: dtInfo ? dtInfo.dYMas : NaN,
      eopSource: dtInfo ? dtInfo.eopSource : null,

      doy,
      calendarLabel: ut1Cal.isGregorian ? 'گریگورین' : 'جولین',
      weekdayText: `${WEEKDAYS_UR[wdIdx]} (${WEEKDAYS_EN[wdIdx]})`,
      julianEpoch,
      besselianEpoch,
      eraDeg,
      gmstDeg
    };
  }

  // ================= 4. اسٹائلنگ، ہیلپ پاپ اپ اور یوزر انٹرفیس =================
  function injectStyles() {
    if (document.getElementById('zij-timescale-style')) return;
    const style = document.createElement('style');
    style.id = 'zij-timescale-style';
    style.textContent = `
      .ts-root {
        --ts-accent: #ea580c;
        --ts-accent-dark: #c2410c;
        --ts-tint: rgba(234, 88, 12, 0.09);
        --ts-border: rgba(234, 88, 12, 0.34);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .ts-panel {
        background: var(--bg-input);
        border: 1.2px solid var(--ts-border);
        border-radius: 13px;
        padding: 10px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .ts-top-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .ts-panel-title {
        font-size: 0.88rem;
        font-weight: 700;
        color: var(--ts-accent);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .ts-source-pill {
        font-size: 0.72rem;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--ts-tint);
        border: 1px solid var(--ts-border);
        color: var(--ts-accent);
        white-space: nowrap;
      }

      .ts-source-pill.is-definitive {
        background: rgba(16, 185, 129, 0.14);
        border-color: rgba(16, 185, 129, 0.42);
        color: #059669;
      }

      [data-theme="dark"] .ts-source-pill.is-definitive {
        color: #34d399;
      }

      .ts-controls-row {
        display: grid;
        grid-template-columns: 1.35fr 1fr;
        gap: 7px;
      }

      .ts-select {
        width: 100%;
        height: 36px;
        padding: 0 8px;
        border-radius: 9px;
        border: 1.3px solid var(--border-color);
        background: var(--bg-surface);
        color: var(--text-primary);
        font-family: var(--font-urdu);
        font-size: 0.82rem;
        font-weight: 700;
        outline: none;
        cursor: pointer;
      }

      .ts-select:focus {
        border-color: var(--ts-accent);
      }

      .ts-mode-seg {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 3px;
        padding: 2px;
        background: var(--bg-surface);
        border: 1.3px solid var(--border-color);
        border-radius: 9px;
      }

      .ts-mode-btn {
        height: 30px;
        border: none;
        border-radius: 7px;
        background: transparent;
        color: var(--text-muted);
        font-family: var(--font-urdu);
        font-size: 0.76rem;
        font-weight: 700;
        cursor: pointer;
        transition: background-color 0.14s ease, color 0.14s ease;
      }

      .ts-mode-btn.active {
        background: var(--ts-accent);
        color: #ffffff;
      }

      .ts-cal-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
        direction: ltr;
      }

      .ts-in-box {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .ts-in-box label {
        font-size: 0.72rem;
        font-weight: 700;
        color: var(--text-muted);
        text-align: center;
        margin-bottom: 2px;
      }

      .ts-in-box input {
        width: 100%;
        min-width: 0;
        height: 36px;
        padding: 0 6px;
        border-radius: 9px;
        border: 1.3px solid var(--border-color);
        background: var(--bg-surface);
        color: var(--text-primary);
        direction: ltr;
        text-align: center;
        font-family: var(--font-mono);
        font-size: 0.88rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        outline: none;
      }

      .ts-in-box input:focus {
        border-color: var(--ts-accent);
      }

      .ts-jd-wrap {
        display: none;
      }

      .ts-btn-bar {
        display: grid;
        grid-template-columns: 1.2fr 1fr 0.85fr 1fr;
        gap: 6px;
      }

      .ts-btn {
        height: 36px;
        padding: 0 6px;
        border-radius: 9px;
        border: 1px solid var(--border-color);
        background: var(--bg-surface);
        color: var(--text-primary);
        font-family: var(--font-urdu);
        font-size: 0.79rem;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        transition: filter 0.14s ease, transform 0.1s ease, border-color 0.14s ease;
      }

      .ts-btn:active { transform: scale(0.96); }
      .ts-btn:hover { border-color: var(--ts-accent); }

      .ts-btn-primary {
        background: var(--ts-accent);
        border-color: var(--ts-accent);
        color: #ffffff;
      }

      .ts-btn-primary:hover {
        background: var(--ts-accent-dark);
      }

      .ts-btn-toggle.active {
        background: var(--ts-tint);
        border-color: var(--ts-accent);
        color: var(--ts-accent);
      }

      .ts-note {
        display: none;
        font-size: 0.77rem;
        font-weight: 700;
        color: #b45309;
        background: rgba(245, 158, 11, 0.14);
        border: 1px solid rgba(245, 158, 11, 0.38);
        border-radius: 8px;
        padding: 5px 9px;
      }

      [data-theme="dark"] .ts-note {
        color: #fbbf24;
      }

      .ts-note.show { display: block; }

      .ts-section-hdr {
        font-size: 0.82rem;
        font-weight: 700;
        color: var(--text-secondary);
        padding: 2px 4px 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }

      .ts-section-sub {
        font-family: var(--font-mono);
        font-size: 0.7rem;
        font-weight: 700;
        color: var(--text-muted);
        direction: ltr;
      }

      .ts-list {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 7px;
      }

      @media (min-width: 780px) {
        .ts-list {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px 10px;
        }
      }

      .ts-pair-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 7px;
      }

      .ts-strip {
        direction: ltr;
        display: flex;
        align-items: stretch;
        background: var(--bg-surface);
        border: 1.3px solid var(--ts-border);
        border-radius: 10px;
        overflow: hidden;
        min-width: 0;
      }

      .ts-tag {
        flex: 0 0 86px;
        width: 86px;
        padding: 0 5px;
        background: var(--ts-accent);
        color: #ffffff;
        font-family: var(--font-mono);
        font-size: 0.71rem;
        font-weight: 700;
        direction: ltr;
        display: flex;
        align-items: center;
        justify-content: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
        user-select: none;
      }

      .ts-pair-grid .ts-tag {
        flex: 0 0 68px;
        width: 68px;
        font-size: 0.67rem;
      }

      .ts-tag:hover { filter: brightness(1.08); }

      .ts-out {
        flex: 1 1 auto;
        width: 100%;
        min-width: 0;
        height: 39px;
        padding: 0 8px;
        border: none;
        background: transparent;
        font-family: var(--font-mono);
        font-size: 0.86rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--text-primary);
        text-align: center;
        outline: none;
        cursor: pointer;
      }

      .ts-pair-grid .ts-out {
        padding: 0 5px;
        font-size: 0.8rem;
      }

      .ts-out:placeholder-shown {
        font-family: var(--font-urdu);
        font-size: 0.78rem;
        font-weight: 600;
        text-align: right;
        direction: rtl;
      }

      .ts-out::placeholder {
        font-family: var(--font-urdu);
        color: var(--text-muted);
        opacity: 0.8;
      }

      .ts-meta-bar {
        margin-top: 2px;
        padding: 7px 10px;
        border-radius: 10px;
        background: var(--bg-input);
        border: 1px dashed var(--border-color);
        font-size: 0.73rem;
        color: var(--text-muted);
        display: flex;
        flex-wrap: wrap;
        gap: 4px 12px;
        justify-content: space-between;
        line-height: 1.5;
      }

      .ts-meta-bar strong {
        color: var(--text-primary);
        font-family: var(--font-mono);
        direction: ltr;
        display: inline-block;
      }

      /* ہیڈر ہیلپ آئیکون اور پاپ اپ */
      .ts-help-icon-btn {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        border-radius: 8px;
        border: 1px solid rgba(234, 88, 12, 0.42);
        background: var(--bg-surface);
        color: #ea580c;
        cursor: pointer;
        padding: 0;
        transition: background-color 0.15s ease, border-color 0.15s ease;
      }

      .ts-help-icon-btn:hover {
        background: rgba(234, 88, 12, 0.12);
        border-color: #ea580c;
      }

      .ts-help-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.62);
        z-index: 260;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 14px;
      }

      .ts-help-backdrop.open {
        display: flex;
      }

      .ts-help-modal {
        width: 100%;
        max-width: 540px;
        max-height: 84vh;
        display: flex;
        flex-direction: column;
        background: var(--bg-surface, #ffffff);
        color: var(--text-primary, #0f172a);
        border: 1.5px solid rgba(234, 88, 12, 0.45);
        border-radius: 16px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
        overflow: hidden;
      }

      .ts-help-modal-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 12px 14px;
        border-bottom: 1px solid var(--border-color, #e2e8f0);
        background: rgba(234, 88, 12, 0.08);
      }

      .ts-help-modal-hdr h3 {
        margin: 0;
        font-size: 0.96rem;
        color: #ea580c;
      }

      .ts-help-close-x {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        border: 1px solid var(--border-color, #cbd5e1);
        background: var(--bg-surface, #ffffff);
        color: var(--text-primary, #0f172a);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
      }

      .ts-help-body {
        padding: 12px 14px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        font-size: 0.81rem;
        line-height: 1.72;
        color: var(--text-secondary, #334155);
      }

      .ts-help-sec {
        background: var(--bg-input, #f8fafc);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 11px;
        padding: 10px 11px;
      }

      .ts-help-sec h4 {
        margin: 0 0 6px;
        font-size: 0.86rem;
        color: #ea580c;
      }

      .ts-help-sec ul {
        margin: 0;
        padding: 0 16px 0 0;
      }

      .ts-help-sec li {
        margin-bottom: 5px;
      }

      .ts-help-sec li:last-child {
        margin-bottom: 0;
      }

      .ts-help-sec code {
        font-family: var(--font-mono, monospace);
        direction: ltr;
        display: inline-block;
        padding: 0 4px;
        border-radius: 4px;
        background: rgba(234, 88, 12, 0.1);
        color: var(--text-primary, #0f172a);
        font-size: 0.74rem;
      }

      .ts-help-footer {
        padding: 10px 14px;
        border-top: 1px solid var(--border-color, #e2e8f0);
      }

      .ts-help-close-btn {
        width: 100%;
        height: 38px;
        border-radius: 9px;
        border: 1px solid #ea580c;
        background: #ea580c;
        color: #ffffff;
        font-family: var(--font-urdu);
        font-size: 0.84rem;
        font-weight: 700;
        cursor: pointer;
      }
    `;
    document.head.appendChild(style);
  }

  function isCalcPageActive() {
    if (window.currentAppPage === 'calc') return true;
    const page = document.getElementById('page-calc');
    return Boolean(page && page.classList.contains('active'));
  }

  function closeHelpModal() {
    const b = document.getElementById('ts-help-backdrop');
    if (b) b.classList.remove('open');
  }

  function openHelpModal() {
    injectStyles();
    let backdrop = document.getElementById('ts-help-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'ts-help-backdrop';
      backdrop.className = 'ts-help-backdrop';
      backdrop.innerHTML = `
        <div class="ts-help-modal" role="dialog" aria-modal="true" aria-label="کیلکولیشن صفحہ کی رہنمائی اور مساوات">
          <div class="ts-help-modal-hdr">
            <h3>کیلکولیشن صفحہ: تمام لیبلز، مساوات اور طریقۂ کار</h3>
            <button type="button" class="ts-help-close-x" id="ts-help-close-x" aria-label="بند کریں">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          <div class="ts-help-body">
            <div class="ts-help-sec">
              <h4>1. ان پٹ کنٹرولز اور بٹنز</h4>
              <ul>
                <li><strong>ٹائم اسکیل انتخاب:</strong> آپ جس پیمانے (<code>UTC</code> تا <code>GPS</code>) میں وقت درج کریں، انجن اسے باقی تمام پیمانوں میں تبدیل کر دیتا ہے۔</li>
                <li><strong>اندازِ اندراج:</strong> تاریخ و وقت (<code>تاریخ</code>)، جولین دن (<code>JD</code>) یا معدل جولین دن (<code>MJD</code>) درج کیا جا سکتا ہے۔</li>
                <li><strong>اوپر سے لیں / ابھی:</strong> ٹاپ بار کی UT تاریخ و وقت یہاں منتقل کرنے یا موجودہ <code>UTC</code> بھرنے کے لیے۔</li>
                <li><strong>ΔT: خودکار / سیٹنگز:</strong> خودکار موڈ میں <code>IERS/USNO/NASA</code> انجن استعمال ہوتا ہے، جبکہ سیٹنگز موڈ میں آپ کا دستی <code>ΔT</code> یا <code>LeapSec/DUT1</code> لاگو ہوتا ہے۔</li>
              </ul>
            </div>

            <div class="ts-help-sec">
              <h4>2. معیاری اوقات (Time Scales)</h4>
              <ul>
                <li><code>UTC</code>: مربوط عالمی وقت (1972ء سے لیپ سیکنڈز سمیت؛ عین لیپ سیکنڈ پر <code>23:59:60</code> ظاہر ہوتا ہے)۔</li>
                <li><code>UT1</code>: زمین کی حقیقی محوری گردش پر مبنی عالمی وقت۔</li>
                <li><code>TAI</code>: بین الاقوامی ایٹمی وقت (بغیر لیپ سیکنڈ کے مسلسل یکساں وقت)۔</li>
                <li><code>TT</code>: ارضی / زیجی وقت (<code>TT = TAI + 32.184 s</code>)۔</li>
                <li><code>TDB</code>: نظامِ شمسی کے مرکزِ ثقل کا حرکی وقت (سیاروی زیجات کے لیے)۔</li>
                <li><code>TCG</code> و <code>TCB</code>: بالترتیب ارض مرکزی اور نظامِ شمسی کے اضافیتی محدداتی اوقات (IAU 2000/2006)۔</li>
                <li><code>GPS</code>: جی پی ایس سیٹلائٹ وقت (آغاز 6 جنوری 1980، بغیر لیپ سیکنڈ: <code>GPS = TAI − 19 s</code>)۔</li>
              </ul>
            </div>

            <div class="ts-help-sec">
              <h4>3. تفاوتِ اوقات (Offsets) اور بنیادی مساوات</h4>
              <ul>
                <li><code>ΔT</code>: ارضی اور گردشی وقت کا فرق: <code>ΔT = TT − UT1 = (TAI − UTC) + 32.184 − DUT1</code>۔</li>
                <li><code>DUT1</code>: گردشِ زمین کا فرق: <code>DUT1 = UT1 − UTC</code> (عموماً <code>±0.9 s</code> کے اندر)۔</li>
                <li><code>TAI-UTC</code>: 1972ء سے مجموعی لیپ سیکنڈز (موجودہ <code>+37 s</code>)۔</li>
                <li><code>TT-UTC</code>: <code>TT − UTC = (TAI − UTC) + 32.184 s</code>۔</li>
                <li><code>TDB-TT</code>: USNO Circular 179 (Kaplan 2005) کا 7 رقمی اضافیتی فارمولا، بنیادی رقم <code>+1.657 ms·sin(g)</code> (دقّت ~10 مائیکرو سیکنڈ)۔</li>
                <li><code>TCG-TT</code>: <code>(L_G / (1 − L_G)) · (JD_TT − T₀) · 86400</code> جہاں <code>L_G = 6.969290134×10⁻¹⁰</code> اور <code>T₀ = 2443144.5003725</code>۔</li>
                <li><code>TCB-TDB</code>: <code>(L_B · (JD_TDB − T₀) · 86400 − TDB₀) / (1 − L_B)</code> جہاں <code>L_B = 1.550519768×10⁻⁸</code> اور <code>TDB₀ = −6.55×10⁻⁵ s</code>۔</li>
                <li><code>TAI-GPS</code>: مستقل ثابت فرق <code>+19.000 s</code>۔</li>
              </ul>
            </div>

            <div class="ts-help-sec">
              <h4>4. زمین کی گردش و قطبی پیرامیٹرز (IERS EOP)</h4>
              <ul>
                <li><code>LOD</code>: طولِ یوم کا تفاوت (Length of Day Excess) — <code>86400 s</code> سے حقیقی شمسی دن کی لمبائی کا فرق (ملی سیکنڈز <code>ms</code> میں)۔</li>
                <li><code>±σ ΔT</code>: IERS / USNO ریکارڈ میں <code>ΔT</code> کی معیاری خطا یا بے یقینی کی حد۔</li>
                <li><code>PM-x</code> و <code>PM-y</code>: زمین کی سطح پر محوری قطب کی حرکت (Polar Motion، آرک سیکنڈ <code>"</code> میں)۔</li>
                <li><code>dX</code> و <code>dY</code>: IAU 2000/2006 ماڈل سے فلکی قطب کی مشاہداتی تصحیح (ملی آرک سیکنڈ <code>mas</code> میں)۔</li>
              </ul>
            </div>

            <div class="ts-help-sec">
              <h4>5. جولین دن، عہد اور گردشِ زمین (Epochs &amp; Rotation)</h4>
              <ul>
                <li><code>JD UT1</code> و <code>JDE TT</code>: بالترتیب <code>UT1</code> اور <code>TT</code> پر جولین دن (<code>JDE = JD_UT1 + ΔT / 86400</code>)۔</li>
                <li><code>MJD UT1</code> و <code>MJD TT</code>: معدل جولین دن: <code>MJD = JD − 2400000.5</code>۔</li>
                <li><code>J-Epoch</code>: جولین عہد: <code>2000.0 + (JD_TT − 2451545.0) / 365.25</code>۔</li>
                <li><code>B-Epoch</code>: بیسلین عہد: <code>1900.0 + (JD_TT − 2415020.31352) / 365.242198781</code>۔</li>
                <li><code>GPS Wk</code> و <code>GPS SOW</code>: <code>1980-01-06 00:00 UTC</code> سے گزرے ہوئے GPS ہفتے اور موجودہ ہفتے کے سیکنڈز۔</li>
                <li><code>DOY</code> و <code>Day</code>: سال کا دن مع کیلنڈر (گریگورین / جولین) اور <code>UT1</code> کے مطابق یوم۔</li>
                <li><code>ERA</code>: زاویۂ گردشِ زمین (IAU 2000): <code>2π(0.7790572732640 + 1.00273781191135448 · dU)</code>۔</li>
                <li><code>GMST</code>: گرینچ وسطی نجمی وقت (IAU 2006): <code>ERA</code> مع اعتدالین کی کثیر رقمی تصحیح۔</li>
              </ul>
            </div>
          </div>
          <div class="ts-help-footer">
            <button type="button" class="ts-help-close-btn" id="ts-help-close-btn">بند کریں</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);

      document.getElementById('ts-help-close-x').addEventListener('click', closeHelpModal);
      document.getElementById('ts-help-close-btn').addEventListener('click', closeHelpModal);
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeHelpModal();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('open')) {
          closeHelpModal();
        }
      });
    }
    backdrop.classList.add('open');
  }

  function injectHelpIconInHeader(pageKey) {
    const hdr = document.getElementById('fixedCardHeader');
    if (!hdr) return;

    const existing = hdr.querySelector('.ts-help-icon-btn');
    if (existing) existing.remove();

    const isCalc = pageKey ? pageKey === 'calc' : isCalcPageActive();
    if (!isCalc) return;

    const helpBtn = document.createElement('button');
    helpBtn.type = 'button';
    helpBtn.className = 'ts-help-icon-btn';
    helpBtn.title = 'کیلکولیشن صفحہ کے لیبلز اور مساوات کی وضاحت';
    helpBtn.setAttribute('aria-label', 'کیلکولیشن صفحہ کے لیبلز اور مساوات کی وضاحت');
    helpBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"></circle>
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
        <line x1="12" y1="17" x2="12.01" y2="17"></line>
      </svg>
    `;
    helpBtn.addEventListener('click', openHelpModal);

    const leftSlot = hdr.querySelector('.card-header-left');
    if (leftSlot) {
      leftSlot.appendChild(helpBtn);
    } else {
      hdr.appendChild(helpBtn);
    }
  }

  function copyValue(el) {
    if (!el || !el.value) return;
    const text = el.value;
    const done = () => notifyToast('کاپی: ' + text);
    const fallback = () => {
      try {
        el.focus();
        el.select();
        if (document.execCommand('copy')) done();
      } catch (e) {}
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else {
      fallback();
    }
  }

  function makeOutputStrip(id, sym, urduTitle) {
    const strip = document.createElement('div');
    strip.className = 'ts-strip';

    const tag = document.createElement('span');
    tag.className = 'ts-tag';
    tag.textContent = sym;
    tag.title = urduTitle;
    tag.setAttribute('role', 'button');
    tag.setAttribute('tabindex', '0');
    tag.addEventListener('click', () => notifyToast(urduTitle));

    const inp = document.createElement('input');
    inp.type = 'text';
    inp.id = id;
    inp.className = 'ts-out';
    inp.readOnly = true;
    inp.placeholder = urduTitle;
    inp.dataset.defaultValue = '';
    inp.setAttribute('aria-label', urduTitle + ' (' + sym + ')');
    inp.addEventListener('click', () => copyValue(inp));

    strip.appendChild(tag);
    strip.appendChild(inp);
    return strip;
  }

  function updateMetaBar() {
    const bar = document.getElementById('ts-meta-bar');
    if (!bar) return;

    if (window.ZijIersEngine && typeof window.ZijIersEngine.getMeta === 'function') {
      const m = window.ZijIersEngine.getMeta();
      if (m && m.bundlePresent) {
        const totalRecs = (m.counts.historic || 0) + (m.counts.dailyTotal || 0) + (m.counts.preds || 0);
        bar.innerHTML = `
          <span>حتمی رصد: <strong>${m.definitiveEndDate}</strong></span>
          <span>روزانہ حد: <strong>${m.dailyEndDate}</strong></span>
          <span>پیش گوئی: <strong>${m.predEndDate}</strong></span>
          <span>ریکارڈز: <strong>${totalRecs.toLocaleString()}</strong></span>
        `;
        return;
      }
      if (m && !m.ready) {
        bar.textContent = 'IERS خام بنڈل لوڈ ہو رہا ہے...';
        return;
      }
    }
    bar.textContent = 'خام IERS بنڈل شامل نہیں (داخلی فلکیاتی ماڈل فعال)۔';
  }

  function buildUI() {
    const page = document.getElementById('page-calc');
    if (!page) return;
    if (document.getElementById('ts-root')) {
      updateMetaBar();
      injectHelpIconInHeader();
      return;
    }

    const root = document.createElement('div');
    root.id = 'ts-root';
    root.className = 'ts-root';

    const scaleOptsHtml = SCALE_OPTIONS
      .map((o) => `<option value="${o.value}">${o.label}</option>`)
      .join('');

    root.innerHTML = `
      <div class="ts-panel">
        <div class="ts-top-row">
          <span class="ts-panel-title">ٹائم اسکیل کنورٹر (IERS معیار)</span>
          <span class="ts-source-pill" id="ts-source-pill">ماخذ: خودکار</span>
        </div>

        <div class="ts-controls-row">
          <select class="ts-select" id="ts-scale-select" aria-label="ان پٹ ٹائم اسکیل">
            ${scaleOptsHtml}
          </select>
          <div class="ts-mode-seg" role="group" aria-label="اندازِ اندراج">
            <button type="button" class="ts-mode-btn active" data-ts-mode="cal">تاریخ</button>
            <button type="button" class="ts-mode-btn" data-ts-mode="jd">JD</button>
            <button type="button" class="ts-mode-btn" data-ts-mode="mjd">MJD</button>
          </div>
        </div>

        <div class="ts-cal-grid" id="ts-cal-wrap">
          <div class="ts-in-box"><label for="ts-year">سال</label><input id="ts-year" inputmode="text" placeholder="2026"></div>
          <div class="ts-in-box"><label for="ts-month">ماہ</label><input id="ts-month" inputmode="text" placeholder="12"></div>
          <div class="ts-in-box"><label for="ts-day">تاریخ</label><input id="ts-day" inputmode="text" placeholder="19"></div>
          <div class="ts-in-box"><label for="ts-hour">گھنٹہ</label><input id="ts-hour" inputmode="text" placeholder="00"></div>
          <div class="ts-in-box"><label for="ts-minute">منٹ</label><input id="ts-minute" inputmode="text" placeholder="00"></div>
          <div class="ts-in-box"><label for="ts-second">سیکنڈ</label><input id="ts-second" inputmode="text" placeholder="00.000"></div>
        </div>

        <div class="ts-jd-wrap" id="ts-jd-wrap">
          <div class="ts-in-box">
            <label for="ts-jd-input" id="ts-jd-label">جولین دن (JD)</label>
            <input id="ts-jd-input" inputmode="decimal" placeholder="2451545.000000">
          </div>
        </div>

        <div class="ts-btn-bar">
          <button type="button" class="ts-btn ts-btn-primary" id="ts-btn-calc">حساب کریں</button>
          <button type="button" class="ts-btn" id="ts-btn-sync" title="ٹاپ بار کی UT تاریخ و وقت یہاں لائیں">اوپر سے لیں</button>
          <button type="button" class="ts-btn" id="ts-btn-now" title="موجودہ عالمی وقت (UTC)">ابھی</button>
          <button type="button" class="ts-btn ts-btn-toggle" id="ts-btn-src" title="خودکار IERS/USNO یا دستی سیٹنگز">ΔT: خودکار</button>
        </div>

        <div class="ts-note" id="ts-note"></div>
      </div>

      <div class="ts-section-hdr"><span>معیاری اوقات (Time Scales)</span></div>
      <div class="ts-list" id="ts-scales-grid"></div>

      <div class="ts-section-hdr"><span>تفاوتِ اوقات (Offsets &amp; Differences)</span></div>
      <div class="ts-pair-grid" id="ts-offsets-grid"></div>

      <div class="ts-section-hdr">
        <span>زمین کی گردش و قطبی پیرامیٹرز (IERS EOP)</span>
        <span class="ts-section-sub" id="ts-eop-src">—</span>
      </div>
      <div class="ts-pair-grid" id="ts-eop-grid"></div>

      <div class="ts-section-hdr"><span>جولین دن، عہد اور گردشِ زمین (Epochs &amp; Rotation)</span></div>
      <div class="ts-pair-grid" id="ts-epochs-grid"></div>

      <div class="ts-meta-bar" id="ts-meta-bar"></div>
    `;

    page.innerHTML = '';
    page.appendChild(root);

    // 1. معیاری اوقات کی فہرست
    const scalesGrid = document.getElementById('ts-scales-grid');
    [
      ['ts-out-utc', 'UTC', 'معیاری عالمی وقت (UTC)'],
      ['ts-out-ut1', 'UT1', 'عالمی گردشی وقت (UT1)'],
      ['ts-out-tai', 'TAI', 'بین الاقوامی ایٹمی وقت (TAI)'],
      ['ts-out-tt',  'TT',  'ارضی / زیجی وقت (TT / TDT)'],
      ['ts-out-tdb', 'TDB', 'مرکزِ ثقل حرکی وقت (TDB)'],
      ['ts-out-tcg', 'TCG', 'ارض مرکزی محدداتی وقت (TCG)'],
      ['ts-out-tcb', 'TCB', 'نظامِ شمسی محدداتی وقت (TCB)'],
      ['ts-out-gps', 'GPS', 'جی پی ایس وقت (GPS)']
    ].forEach(([id, sym, title]) => scalesGrid.appendChild(makeOutputStrip(id, sym, title)));

    // 2. تفاوتِ اوقات
    const offsetsGrid = document.getElementById('ts-offsets-grid');
    [
      ['ts-out-dt',      'ΔT',      'ارضی و عالمی وقت کا فرق (TT − UT1)'],
      ['ts-out-dut1',    'DUT1',    'فرقِ گردشِ زمین (UT1 − UTC)'],
      ['ts-out-leap',    'TAI-UTC', 'مجموعی لیپ سیکنڈز (TAI − UTC)'],
      ['ts-out-ttutc',   'TT-UTC',  'ارضی و معیاری وقت کا فرق (TT − UTC)'],
      ['ts-out-tdbtt',   'TDB-TT',  'مرکزِ ثقل اضافیتی فرق (TDB − TT)'],
      ['ts-out-tcgtt',   'TCG-TT',  'ارض مرکزی اضافیتی فرق (TCG − TT)'],
      ['ts-out-tcbtdb',  'TCB-TDB', 'نظامِ شمسی اضافیتی فرق (TCB − TDB)'],
      ['ts-out-taigps',  'TAI-GPS', 'ایٹمی و جی پی ایس فرق (ثابت 19s)']
    ].forEach(([id, sym, title]) => offsetsGrid.appendChild(makeOutputStrip(id, sym, title)));

    // 3. IERS EOP پیرامیٹرز (طولِ یوم، خطا، قطبی حرکت، فلکی قطب)
    const eopGrid = document.getElementById('ts-eop-grid');
    [
      ['ts-out-lod',   'LOD',   'طولِ یوم کا تفاوت (Length of Day Excess)'],
      ['ts-out-sigma', '±σ ΔT', 'معیاری خطا / بے یقینی کی حد (Uncertainty)'],
      ['ts-out-pmx',   'PM-x',  'قطبی حرکت X (Polar Motion x)'],
      ['ts-out-pmy',   'PM-y',  'قطبی حرکت Y (Polar Motion y)'],
      ['ts-out-dx',    'dX',    'فلکی قطب تصحیح dX (Celestial Pole Offset)'],
      ['ts-out-dy',    'dY',    'فلکی قطب تصحیح dY (Celestial Pole Offset)']
    ].forEach(([id, sym, title]) => eopGrid.appendChild(makeOutputStrip(id, sym, title)));

    // 4. جولین دن، عہد اور گردشِ زمین
    const epochsGrid = document.getElementById('ts-epochs-grid');
    [
      ['ts-out-jd',      'JD UT1',  'جولین دن (UT1)'],
      ['ts-out-jde',     'JDE TT',  'زیجی جولین دن (TT)'],
      ['ts-out-mjd',     'MJD UT1', 'معدل جولین دن (UT1)'],
      ['ts-out-mjdtt',   'MJD TT',  'معدل جولین دن (TT)'],
      ['ts-out-jepoch',  'J-Epoch', 'جولین عہد (Julian Epoch)'],
      ['ts-out-bepoch',  'B-Epoch', 'بیسلین عہد (Besselian Epoch)'],
      ['ts-out-gpswk',   'GPS Wk',  'جی پی ایس ہفتہ (GPS Week)'],
      ['ts-out-gpssow',  'GPS SOW', 'ہفتے کے سیکنڈز (Seconds of Week)'],
      ['ts-out-doy',     'DOY',     'سال کا دن اور کیلنڈر'],
      ['ts-out-wday',    'Day',     'یوم (UT1 کے مطابق)'],
      ['ts-out-era',     'ERA',     'زاویۂ گردشِ زمین (Earth Rotation Angle)'],
      ['ts-out-gmst',    'GMST',    'وسطی نجمی وقت گرینچ (IAU 2006)']
    ].forEach(([id, sym, title]) => epochsGrid.appendChild(makeOutputStrip(id, sym, title)));

    bindEvents();
    updateMetaBar();
    injectHelpIconInHeader();
    syncFromTopBar(false);
  }

  function setInputMode(mode) {
    inputMode = (mode === 'jd' || mode === 'mjd') ? mode : 'cal';
    document.querySelectorAll('.ts-mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tsMode === inputMode);
    });
    const calWrap = document.getElementById('ts-cal-wrap');
    const jdWrap = document.getElementById('ts-jd-wrap');
    const jdLabel = document.getElementById('ts-jd-label');
    const jdInput = document.getElementById('ts-jd-input');

    if (calWrap) calWrap.style.display = inputMode === 'cal' ? 'grid' : 'none';
    if (jdWrap) jdWrap.style.display = inputMode === 'cal' ? 'none' : 'block';

    if (jdLabel) {
      jdLabel.textContent = inputMode === 'mjd' ? 'معدل جولین دن (MJD)' : 'جولین دن (JD)';
    }
    if (jdInput && lastResult) {
      const scale = document.getElementById('ts-scale-select').value;
      const jdForScale = getScaleJdFromResult(lastResult, scale);
      if (Number.isFinite(jdForScale)) {
        jdInput.value = (inputMode === 'mjd' ? jdForScale - MJD_EPOCH : jdForScale).toFixed(6);
      }
    }
  }

  function getScaleJdFromResult(res, scale) {
    if (!res) return NaN;
    switch (scale) {
      case 'UTC': return Number.isFinite(res.jdUTC) ? res.jdUTC : res.jdUT1;
      case 'UT1': return res.jdUT1;
      case 'TAI': return res.jdTAI;
      case 'TT':  return res.jdTT;
      case 'TDB': return res.jdTDB;
      case 'TCG': return res.jdTCG;
      case 'TCB': return res.jdTCB;
      case 'GPS': return res.jdGPS;
      default:    return res.jdUT1;
    }
  }

  function readInputJD() {
    if (inputMode === 'jd' || inputMode === 'mjd') {
      const raw = document.getElementById('ts-jd-input').value.trim();
      const val = parseNumeric(raw);
      if (!raw || !Number.isFinite(val)) {
        return { valid: false, error: inputMode === 'mjd' ? 'درست MJD عدد درج کریں۔' : 'درست JD عدد درج کریں۔' };
      }
      return { valid: true, jd: inputMode === 'mjd' ? val + MJD_EPOCH : val };
    }

    const y = parseNumeric(document.getElementById('ts-year').value);
    const m = parseNumeric(document.getElementById('ts-month').value);
    const d = parseNumeric(document.getElementById('ts-day').value);
    const hRaw = document.getElementById('ts-hour').value.trim();
    const miRaw = document.getElementById('ts-minute').value.trim();
    const sRaw = document.getElementById('ts-second').value.trim();

    const h = hRaw ? parseNumeric(hRaw) : 0;
    const mi = miRaw ? parseNumeric(miRaw) : 0;
    const s = sRaw ? parseNumeric(sRaw) : 0;

    if (!Number.isFinite(y) || !Number.isInteger(Math.round(y)) || Math.abs(y - Math.round(y)) > 1e-9) {
      return { valid: false, error: 'سال کا درست صحیح عدد درج کریں۔' };
    }
    if (!Number.isFinite(m) || Math.abs(m - Math.round(m)) > 1e-9) {
      return { valid: false, error: 'ماہ کا درست صحیح عدد درج کریں۔' };
    }
    if (!Number.isFinite(d)) {
      return { valid: false, error: 'تاریخ کا درست عدد درج کریں۔' };
    }
    if (!Number.isFinite(h) || !Number.isFinite(mi) || !Number.isFinite(s)) {
      return { valid: false, error: 'گھنٹہ، منٹ اور سیکنڈ کے درست اعداد درج کریں۔' };
    }

    const yInt = Math.round(y);
    const mInt = Math.round(m);
    const totalMonths = yInt * 12 + (mInt - 1);
    const normY = Math.floor(totalMonths / 12);
    const normM = ((totalMonths % 12) + 12) % 12 + 1;

    const dayFrac = d + (h + mi / 60 + s / 3600) / 24;
    const jd = calendarToJDLocal(normY, normM, dayFrac, isGregorianBaseDate(normY, normM, d));
    return { valid: true, jd: jd };
  }

  function renderResult(res) {
    lastResult = res;
    const setVal = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.value = text;
    };

    const pill = document.getElementById('ts-source-pill');
    if (pill) {
      pill.textContent = 'ماخذ: ' + res.sourceLabel;
      pill.classList.toggle('is-definitive', Boolean(res.isDefinitive));
    }

    const noteEl = document.getElementById('ts-note');
    if (noteEl) {
      if (res.note) {
        noteEl.textContent = res.note;
        noteEl.classList.add('show');
      } else {
        noteEl.textContent = '';
        noteEl.classList.remove('show');
      }
    }

    // 1. معیاری اوقات
    setVal('ts-out-utc', res.utcText);
    setVal('ts-out-ut1', res.ut1Text);
    setVal('ts-out-tai', res.taiText);
    setVal('ts-out-tt',  res.ttText);
    setVal('ts-out-tdb', res.tdbText);
    setVal('ts-out-tcg', res.tcgText);
    setVal('ts-out-tcb', res.tcbText);
    setVal('ts-out-gps', res.gpsText);

    // 2. تفاوت
    setVal('ts-out-dt',     formatSignedSec(res.deltaT, 4));
    setVal('ts-out-dut1',   Number.isFinite(res.dut1) ? formatSignedSec(res.dut1, 4) : 'غیر لاگو');
    setVal('ts-out-leap',   res.leapSec !== null ? `+${res.leapSec} s` : 'غیر لاگو');
    setVal('ts-out-ttutc',  Number.isFinite(res.ttMinusUtc) ? formatSignedSec(res.ttMinusUtc, 3) : 'غیر لاگو');
    setVal('ts-out-tdbtt',  formatSignedSec(res.tdbMinusTt, 6));
    setVal('ts-out-tcgtt',  formatSignedSec(res.tcgMinusTt, 6));
    setVal('ts-out-tcbtdb', formatSignedSec(res.tcbMinusTdb, 6));
    setVal('ts-out-taigps', '+19.000 s');

    // 3. IERS EOP پیرامیٹرز
    const eopSrcEl = document.getElementById('ts-eop-src');
    if (eopSrcEl) eopSrcEl.textContent = res.eopSource || 'غیر دستیاب';
    setVal('ts-out-lod',   formatSignedUnit(res.lodMs, 3, ' ms'));
    setVal('ts-out-sigma', formatSigmaSec(res.sigma));
    setVal('ts-out-pmx',   formatSignedUnit(res.pmX, 5, '"'));
    setVal('ts-out-pmy',   formatSignedUnit(res.pmY, 5, '"'));
    setVal('ts-out-dx',    formatSignedUnit(res.dXMas, 3, ' mas'));
    setVal('ts-out-dy',    formatSignedUnit(res.dYMas, 3, ' mas'));

    // 4. جولین دن، عہد اور گردش
    setVal('ts-out-jd',     res.jdUT1.toFixed(6));
    setVal('ts-out-jde',    res.jdTT.toFixed(6));
    setVal('ts-out-mjd',    res.mjdUT1.toFixed(6));
    setVal('ts-out-mjdtt',  res.mjdTT.toFixed(6));
    setVal('ts-out-jepoch', 'J' + res.julianEpoch.toFixed(6));
    setVal('ts-out-bepoch', 'B' + res.besselianEpoch.toFixed(6));
    setVal('ts-out-gpswk',  res.gpsAvailable ? String(res.gpsWeek) : 'غیر لاگو');
    setVal('ts-out-gpssow', res.gpsAvailable ? res.gpsSow.toFixed(3) + ' s' : 'غیر لاگو');
    setVal('ts-out-doy',    `${res.doy} (${res.calendarLabel})`);
    setVal('ts-out-wday',   res.weekdayText);
    setVal('ts-out-era',    formatAngleOut(res.eraDeg));
    setVal('ts-out-gmst',   formatAngleOut(res.gmstDeg));
  }

  function refreshAngleFieldsOnly() {
    if (!lastResult) return;
    const eraEl = document.getElementById('ts-out-era');
    const gmstEl = document.getElementById('ts-out-gmst');
    if (eraEl) eraEl.value = formatAngleOut(lastResult.eraDeg);
    if (gmstEl) gmstEl.value = formatAngleOut(lastResult.gmstDeg);
  }

  function calculate(notify = false) {
    const scaleEl = document.getElementById('ts-scale-select');
    if (!scaleEl) return false;
    const parsed = readInputJD();
    if (!parsed.valid) {
      showError(parsed.error);
      return false;
    }
    const res = computeAllScales(scaleEl.value, parsed.jd);
    if (!res) return false;
    renderResult(res);
    if (notify) {
      notifyToast(`ٹائم اسکیل مکمل (ΔT = ${res.deltaT.toFixed(4)} s)`);
    }
    return true;
  }

  function fillCalendarInputs(cal) {
    if (!cal) return;
    document.getElementById('ts-year').value = String(cal.year);
    document.getElementById('ts-month').value = String(cal.month).padStart(2, '0');
    document.getElementById('ts-day').value = String(cal.day).padStart(2, '0');
    document.getElementById('ts-hour').value = String(cal.hour).padStart(2, '0');
    document.getElementById('ts-minute').value = String(cal.minute).padStart(2, '0');
    document.getElementById('ts-second').value = cal.second.toFixed(3).padStart(6, '0');
  }

  function syncFromTopBar(notify = true) {
    if (!document.getElementById('ts-root')) return;
    const scaleEl = document.getElementById('ts-scale-select');
    let cal = null;
    let jd = NaN;

    if (typeof window.resolveDateTime === 'function') {
      const dt = window.resolveDateTime();
      if (dt && dt.valid && dt.ut) {
        cal = dt.ut;
        jd = dt.jd;
      }
    }
    if (!cal) {
      const now = new Date();
      cal = {
        year: now.getUTCFullYear(),
        month: now.getUTCMonth() + 1,
        day: now.getUTCDate(),
        hour: now.getUTCHours(),
        minute: now.getUTCMinutes(),
        second: now.getUTCSeconds() + now.getUTCMilliseconds() / 1000
      };
      jd = calendarToJDLocal(cal.year, cal.month, cal.day + (cal.hour + cal.minute / 60 + cal.second / 3600) / 24, true);
    }

    if (scaleEl) {
      scaleEl.value = jd >= UTC_ERA_START_JD ? 'UTC' : 'UT1';
    }
    fillCalendarInputs(cal);
    const jdIn = document.getElementById('ts-jd-input');
    if (jdIn && Number.isFinite(jd)) {
      jdIn.value = (inputMode === 'mjd' ? jd - MJD_EPOCH : jd).toFixed(6);
    }
    calculate(false);
    if (notify) notifyToast('اوپر کی تاریخ و وقت منتقل ہو گئے');
  }

  function fillNowUtc() {
    const now = new Date();
    const cal = {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate(),
      hour: now.getUTCHours(),
      minute: now.getUTCMinutes(),
      second: now.getUTCSeconds() + now.getUTCMilliseconds() / 1000
    };
    const scaleEl = document.getElementById('ts-scale-select');
    if (scaleEl) scaleEl.value = 'UTC';
    fillCalendarInputs(cal);
    const jd = calendarToJDLocal(cal.year, cal.month, cal.day + (cal.hour + cal.minute / 60 + cal.second / 3600) / 24, true);
    const jdIn = document.getElementById('ts-jd-input');
    if (jdIn) jdIn.value = (inputMode === 'mjd' ? jd - MJD_EPOCH : jd).toFixed(6);
    calculate(false);
    notifyToast('موجودہ UTC وقت درج');
  }

  function toggleDeltaSource() {
    deltaMode = deltaMode === 'auto' ? 'settings' : 'auto';
    const btn = document.getElementById('ts-btn-src');
    if (btn) {
      btn.textContent = deltaMode === 'auto' ? 'ΔT: خودکار' : 'ΔT: سیٹنگز';
      btn.classList.toggle('active', deltaMode === 'settings');
    }
    calculate(false);
    notifyToast(deltaMode === 'auto' ? 'ΔT ماخذ: خودکار (IERS/USNO)' : 'ΔT ماخذ: دستی سیٹنگز');
  }

  function bindEvents() {
    document.querySelectorAll('.ts-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setInputMode(btn.dataset.tsMode));
    });

    const scaleEl = document.getElementById('ts-scale-select');
    if (scaleEl) scaleEl.addEventListener('change', () => calculate(false));

    const btnCalc = document.getElementById('ts-btn-calc');
    if (btnCalc) btnCalc.addEventListener('click', () => calculate(true));

    const btnSync = document.getElementById('ts-btn-sync');
    if (btnSync) btnSync.addEventListener('click', () => syncFromTopBar(true));

    const btnNow = document.getElementById('ts-btn-now');
    if (btnNow) btnNow.addEventListener('click', fillNowUtc);

    const btnSrc = document.getElementById('ts-btn-src');
    if (btnSrc) btnSrc.addEventListener('click', toggleDeltaSource);

    ['ts-year', 'ts-month', 'ts-day', 'ts-hour', 'ts-minute', 'ts-second', 'ts-jd-input'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            calculate(true);
          }
        });
      }
    });
  }

  // ================= 5. مرکزی ایپ اور انجن سے محفوظ ربط =================
  function bindEngineReady() {
    if (engineListenerBound) return;
    engineListenerBound = true;

    const onEngineReady = () => {
      updateMetaBar();
      if (document.getElementById('ts-root')) {
        calculate(false);
      }
    };

    window.addEventListener('zij-iers-ready', onEngineReady);
    if (window.ZijIersEngine && typeof window.ZijIersEngine.whenReady === 'function') {
      window.ZijIersEngine.whenReady(onEngineReady);
    }
  }

  function hookAppEvents() {
    if (window.ZijFields && typeof window.ZijFields.render === 'function' && !window.ZijFields.render._tsWrapped) {
      const origRender = window.ZijFields.render;
      const wrapped = function () {
        const res = origRender.apply(this, arguments);
        buildUI();
        return res;
      };
      wrapped._tsWrapped = true;
      window.ZijFields.render = wrapped;
    }

    if (typeof window.updateCardHeader === 'function' && !window.updateCardHeader._tsWrapped) {
      const origHdr = window.updateCardHeader;
      const wrappedHdr = function (pageKey) {
        const res = origHdr.apply(this, arguments);
        injectHelpIconInHeader(pageKey);
        if (pageKey === 'calc') {
          buildUI();
        }
        return res;
      };
      wrappedHdr._tsWrapped = true;
      window.updateCardHeader = wrappedHdr;
    }

    ['setAngleMode', 'onCustomSymbolInput', 'saveAngleSettings'].forEach((fnName) => {
      if (typeof window[fnName] === 'function' && !window[fnName]._tsWrapped) {
        const orig = window[fnName];
        const wrapped = function () {
          const res = orig.apply(this, arguments);
          refreshAngleFieldsOnly();
          return res;
        };
        wrapped._tsWrapped = true;
        window[fnName] = wrapped;
      }
    });
  }

  function init() {
    injectStyles();
    hookAppEvents();
    bindEngineReady();
    buildUI();
    setTimeout(() => {
      hookAppEvents();
      buildUI();
      injectHelpIconInHeader();
    }, 0);
  }

  window.ZijTimeScale = {
    computeAllScales: computeAllScales,
    calculate: calculate,
    syncFromTopBar: syncFromTopBar,
    fillNowUtc: fillNowUtc,
    openHelp: openHelpModal,
    closeHelp: closeHelpModal,
    getLastResult: function () { return lastResult; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  window.addEventListener('load', () => {
    hookAppEvents();
    buildUI();
    injectHelpIconInHeader();
  });
})();
