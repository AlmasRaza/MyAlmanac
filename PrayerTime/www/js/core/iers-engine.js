/**
 * js/core/iers-engine.js
 * IERS / USNO ڈیٹا پارسر اور ΔT / DUT1 / LeapSec انجن
 * - پانچ سرکاری فائلوں (historic_deltat.data, eopc04.1962-now, finals2000A.all, deltat.preds, Leap_Second.dat) کا مکمل پارسر
 * - بغیر کسی ہارڈکوڈڈ مشاہداتی یا لیپ سیکنڈ جدول کے
 * - لیپ سیکنڈ چھلانگ (Unwrap) کے ساتھ Cubic Hermite / Linear اندراج
 * - 1657ء سے قبل اور مستقبلِ بعید کے لیے NASA (Espenak & Meeus) کثیر رقمی فارمولا
 */
(function () {
  'use strict';

  const LEAP_TO_TT_OFFSET = 32.184;
  const MJD_UTC_START = 41317; // 1972-01-01 00:00 UTC (لیپ سیکنڈ نظام کا آغاز)

  const state = {
    loaded: false,
    historic: [], // [{ year, dt }]
    c04: [],      // [{ mjd, dut1, lod }]
    finals: [],   // [{ mjd, dut1, lod, flag }]
    preds: [],    // [{ mjd, year, dt }]
    leap: []      // [{ mjd, leapSec }]
  };

  // ================= تاریخ اور MJD کی تبدیلی =================
  function dateToJd(year, month, day, utHours = 0) {
    let y = Math.trunc(Number(year));
    let m = Math.trunc(Number(month));
    const d = Number(day) + (Number(utHours) || 0) / 24;

    if (m <= 2) {
      y -= 1;
      m += 12;
    }

    // 15 اکتوبر 1582ء سے قبل جولین کیلنڈر، اس کے بعد گریگورین
    const isGregorian = (year > 1582) || (year === 1582 && (month > 10 || (month === 10 && day >= 15)));
    let b = 0;
    if (isGregorian) {
      const a = Math.floor(y / 100);
      b = 2 - a + Math.floor(a / 4);
    }

    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + b - 1524.5;
  }

  function dateToMjd(year, month, day, utHours = 0) {
    return dateToJd(year, month, day, utHours) - 2400000.5;
  }

  function mjdToDecimalYear(mjd) {
    // J2000.0 = MJD 51544.5 -> 2000.00137
    return 2000.0 + (mjd - 51544.0) / 365.2425;
  }

  // ================= بائنری سرچ =================
  function findBracket(arr, key, target) {
    const n = arr.length;
    if (n === 0) return null;
    if (target < arr[0][key] || target > arr[n - 1][key]) return null;

    let lo = 0;
    let hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const val = arr[mid][key];
      if (val === target) return { i0: mid, i1: mid };
      if (val < target) lo = mid + 1;
      else hi = mid - 1;
    }
    return { i0: Math.max(0, hi), i1: Math.min(n - 1, lo) };
  }

  // ================= NASA (Espenak & Meeus) معیاری فارمولا =================
  function calcAstronomicalDeltaT(y) {
    const yr = Number(y);
    if (!Number.isFinite(yr)) return NaN;

    if (yr < -500) {
      const u = (yr - 1820) / 100;
      return -20 + 32 * u * u;
    }
    if (yr < 500) {
      const u = yr / 100;
      return 10583.6 + u * (-1014.41 + u * (33.78311 + u * (-5.952053 + u * (-0.1798452 + u * (0.022174192 + u * 0.0090316521)))));
    }
    if (yr < 1600) {
      const u = (yr - 1000) / 100;
      return 1574.2 + u * (-556.01 + u * (71.23472 + u * (0.319781 + u * (-0.8503463 + u * (-0.005050998 + u * 0.0083572073)))));
    }
    if (yr < 1700) {
      const t = yr - 1600;
      return 120 - 0.9808 * t - 0.01532 * t * t + (t * t * t) / 7129;
    }
    if (yr < 1800) {
      const t = yr - 1700;
      return 8.83 + 0.1603 * t - 0.0059285 * t * t + 0.00013336 * t * t * t - (t * t * t * t) / 1174000;
    }
    if (yr < 1860) {
      const t = yr - 1800;
      return 13.72 + t * (-0.332447 + t * (0.0068612 + t * (0.0041116 + t * (-0.00037436 + t * (0.0000121272 + t * (-0.0000001699 + t * 0.000000000875))))));
    }
    if (yr < 1900) {
      const t = yr - 1860;
      return 7.62 + 0.5737 * t - 0.251754 * t * t + 0.01680668 * t * t * t - 0.0004473624 * t * t * t * t + (t * t * t * t * t) / 233174;
    }
    if (yr < 1920) {
      const t = yr - 1900;
      return -2.79 + 1.494119 * t - 0.0598939 * t * t + 0.0061966 * t * t * t - 0.000197 * t * t * t * t;
    }
    if (yr < 1941) {
      const t = yr - 1920;
      return 21.20 + 0.84493 * t - 0.076100 * t * t + 0.0020936 * t * t * t;
    }
    if (yr < 1961) {
      const t = yr - 1950;
      return 29.07 + 0.407 * t - (t * t) / 233 + (t * t * t) / 2547;
    }
    if (yr < 1986) {
      const t = yr - 1975;
      return 45.45 + 1.067 * t - (t * t) / 260 - (t * t * t) / 718;
    }
    if (yr < 2005) {
      const t = yr - 2000;
      return 63.86 + t * (0.3345 + t * (-0.060374 + t * (0.0017275 + t * (0.000651814 + t * 0.00002373599))));
    }
    if (yr < 2050) {
      const t = yr - 2000;
      return 62.92 + 0.32217 * t + 0.005589 * t * t;
    }
    if (yr < 2150) {
      const u = (yr - 1820) / 100;
      return -20 + 32 * u * u - 0.5628 * (2150 - yr);
    }
    const u = (yr - 1820) / 100;
    return -20 + 32 * u * u;
  }

  // ================= پانچوں فائلوں کے پارسر =================

  // 1. Leap_Second.dat (IERS Bulletin C)
  // سطر کا نمونہ: 41317.0    1  1 1972       10
  function parseLeapSecondDat(text) {
    if (!text) return [];
    const out = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#')) continue;
      const p = line.split(/\s+/);
      if (p.length < 5) continue;
      const mjd = parseFloat(p[0]);
      const leapSec = parseInt(p[4], 10);
      if (Number.isFinite(mjd) && Number.isFinite(leapSec)) {
        out.push({ mjd, leapSec });
      }
    }
    out.sort((a, b) => a.mjd - b.mjd);
    return out;
  }

  // 2. historic_deltat.data (USNO)
  // سطر کا نمونہ: 1657.0   44.0   ...
  function parseHistoricDeltaT(text) {
    if (!text) return [];
    const out = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || !/^-?\d/.test(line)) continue;
      const p = line.split(/\s+/);
      if (p.length < 2) continue;
      const year = parseFloat(p[0]);
      const dt = parseFloat(p[1]);
      if (Number.isFinite(year) && Number.isFinite(dt)) {
        out.push({ year, dt });
      }
    }
    out.sort((a, b) => a.year - b.year);
    return out;
  }

  // 3. eopc04.1962-now (IERS EOP 20 C04 اور EOP 14 C04 دونوں کے لیے ہم آہنگ)
  function parseEopC04(text) {
    if (!text) return [];
    const out = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || line.startsWith('#') || !/^\d{4}\s/.test(line)) continue;
      const p = line.split(/\s+/);
      if (p.length < 8) continue;

      const c3 = parseFloat(p[3]);
      const c4 = parseFloat(p[4]);
      let mjd = NaN;
      let dut1 = NaN;
      let lod = NaN;

      if (Number.isFinite(c3) && c3 >= 30000) {
        // EOP 14 C04: Year Month Day MJD x y UT1-UTC LOD ...
        mjd = c3;
        dut1 = parseFloat(p[6]);
        const lodCand = parseFloat(p[7]);
        if (Number.isFinite(lodCand) && Math.abs(lodCand) < 0.05) lod = lodCand;
      } else if (Number.isFinite(c4) && c4 >= 30000) {
        // EOP 20 C04: Year Month Day Hour MJD x y UT1-UTC dX dY ...
        mjd = c4;
        dut1 = parseFloat(p[7]);
        // EOP 20 C04 میں LOD عموماً الگ کالم میں نہیں ہوتا؛ اگر ہو بھی تو صرف محفوظ حد میں لیں
      }

      if (Number.isFinite(mjd) && Number.isFinite(dut1)) {
        out.push({ mjd, dut1, lod });
      }
    }
    out.sort((a, b) => a.mjd - b.mjd);
    return out;
  }

  // 4. finals2000A.all (USNO Bulletin A — مقررہ چوڑائی کے کالم)
  function parseFinals2000A(text) {
    if (!text) return [];
    const out = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length < 68) continue;

      const mjd = parseFloat(line.slice(7, 15));
      const flag = line.slice(57, 58).trim();
      const dut1 = parseFloat(line.slice(58, 68));
      if (!Number.isFinite(mjd) || !Number.isFinite(dut1)) continue;

      let lod = NaN;
      if (line.length >= 86) {
        const lodMs = parseFloat(line.slice(79, 86));
        if (Number.isFinite(lodMs) && Math.abs(lodMs) < 50) {
          lod = lodMs / 1000; // ملی سیکنڈ سے سیکنڈ
        }
      }

      out.push({ mjd, dut1, lod, flag: flag || 'P' });
    }
    out.sort((a, b) => a.mjd - b.mjd);
    return out;
  }

  // 5. deltat.preds (USNO)
  // سطر کا نمونہ: 60676.00   2025.00   69.18   0.05
  function parseDeltaTPreds(text) {
    if (!text) return [];
    const out = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || !/^\d/.test(line)) continue;
      const p = line.split(/\s+/);
      if (p.length < 3) continue;
      const mjd = parseFloat(p[0]);
      const year = parseFloat(p[1]);
      const dt = parseFloat(p[2]);
      if (Number.isFinite(mjd) && Number.isFinite(year) && Number.isFinite(dt)) {
        out.push({ mjd, year, dt });
      }
    }
    out.sort((a, b) => a.mjd - b.mjd);
    return out;
  }

  // ================= انٹرپولیشن (مع لیپ سیکنڈ Unwrap) =================
  function interpolateDailyEop(arr, mjd) {
    const br = findBracket(arr, 'mjd', mjd);
    if (!br) return null;

    const r0 = arr[br.i0];
    const r1 = arr[br.i1];
    if (br.i0 === br.i1 || r1.mjd === r0.mjd) {
      return {
        dut1: r0.dut1,
        lod: Number.isFinite(r0.lod) ? r0.lod : null,
        flag: r0.flag || null
      };
    }

    const dtDays = r1.mjd - r0.mjd;
    const t = (mjd - r0.mjd) / dtDays;

    // لیپ سیکنڈ کی رات UT1-UTC میں +1.0s کی چھلانگ کو ہموار (unwrap) کریں
    let y0 = r0.dut1;
    let y1 = r1.dut1;
    const diff = y1 - y0;
    if (diff > 0.5) y1 -= 1.0;
    else if (diff < -0.5) y1 += 1.0;

    let dut1;
    if (Number.isFinite(r0.lod) && Number.isFinite(r1.lod)) {
      // Cubic Hermite: d(UT1-UTC)/dt = -LOD (سیکنڈ فی دن)
      const m0 = -r0.lod * dtDays;
      const m1 = -r1.lod * dtDays;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      dut1 = h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1;
    } else {
      dut1 = y0 + (y1 - y0) * t;
    }

    const lod = (Number.isFinite(r0.lod) && Number.isFinite(r1.lod))
      ? r0.lod + (r1.lod - r0.lod) * t
      : (Number.isFinite(r0.lod) ? r0.lod : null);

    return {
      dut1,
      lod,
      flag: r0.flag || r1.flag || null
    };
  }

  function interpolateLinear(arr, xKey, yKey, target) {
    const br = findBracket(arr, xKey, target);
    if (!br) return null;
    const r0 = arr[br.i0];
    const r1 = arr[br.i1];
    if (br.i0 === br.i1 || r1[xKey] === r0[xKey]) return r0[yKey];
    const t = (target - r0[xKey]) / (r1[xKey] - r0[xKey]);
    return r0[yKey] + (r1[yKey] - r0[yKey]) * t;
  }

  // ================= لیپ سیکنڈ کا حصول =================
  function getLeapSecond(mjd) {
    if (mjd < MJD_UTC_START) return null;

    // 1. اگر Leap_Second.dat امپورٹ کی گئی ہو
    if (state.leap.length > 0) {
      let lo = 0;
      let hi = state.leap.length - 1;
      let ans = null;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (state.leap[mid].mjd <= mjd) {
          ans = state.leap[mid].leapSec;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (ans !== null) return ans;
    }

    // 2. اگر Leap_Second.dat امپورٹ نہ ہو تو سیٹنگز کے خانے سے دستی قدر لیں
    const inp = document.getElementById('in-leap_sec');
    if (inp) {
      const manualLeap = parseFloat(inp.value);
      if (Number.isFinite(manualLeap)) return manualLeap;
    }

    return null;
  }

  // ================= مرکزی استفسار (MJD یا تاریخ کے ذریعے) =================
  function getRecordByMjd(mjd) {
    if (!Number.isFinite(mjd)) return null;
    const decYear = mjdToDecimalYear(mjd);
    const leapSec = getLeapSecond(mjd);

    // 1972-01-01 سے قبل: تاریخی ΔT (historic_deltat.data) کو ترجیح دیں
    if (mjd < MJD_UTC_START) {
      const histDt = interpolateLinear(state.historic, 'year', 'dt', decYear);
      const c04Rec = interpolateDailyEop(state.c04, mjd);
      if (histDt !== null) {
        return {
          mjd,
          deltaT: histDt,
          dut1: c04Rec ? c04Rec.dut1 : null,
          lod: c04Rec ? c04Rec.lod : null,
          leapSec: null,
          source: 'historic',
          label: 'USNO Historic'
        };
      }
      return {
        mjd,
        deltaT: calcAstronomicalDeltaT(decYear),
        dut1: c04Rec ? c04Rec.dut1 : null,
        lod: c04Rec ? c04Rec.lod : null,
        leapSec: null,
        source: 'nasa',
        label: 'NASA/Meeus فارمولا'
      };
    }

    // 1972ء کے بعد — 1: IERS EOP C04
    const c04Rec = interpolateDailyEop(state.c04, mjd);
    if (c04Rec && leapSec !== null) {
      return {
        mjd,
        deltaT: leapSec + LEAP_TO_TT_OFFSET - c04Rec.dut1,
        dut1: c04Rec.dut1,
        lod: c04Rec.lod,
        leapSec,
        source: 'c04',
        label: 'IERS EOP C04'
      };
    }

    // 2: USNO finals2000A.all
    const finRec = interpolateDailyEop(state.finals, mjd);
    if (finRec && leapSec !== null) {
      return {
        mjd,
        deltaT: leapSec + LEAP_TO_TT_OFFSET - finRec.dut1,
        dut1: finRec.dut1,
        lod: finRec.lod,
        leapSec,
        source: 'finals',
        label: finRec.flag === 'I' ? 'USNO Finals (I)' : 'USNO Finals (P)'
      };
    }

    // 3: USNO deltat.preds
    const predDt = interpolateLinear(state.preds, 'mjd', 'dt', mjd);
    if (predDt !== null) {
      const estDut1 = leapSec !== null ? (leapSec + LEAP_TO_TT_OFFSET - predDt) : null;
      return {
        mjd,
        deltaT: predDt,
        dut1: estDut1,
        lod: null,
        leapSec,
        source: 'preds',
        label: 'USNO Preds'
      };
    }

    // 4: بیک اپ — NASA (Espenak & Meeus) معیاری فارمولا
    const nasaDt = calcAstronomicalDeltaT(decYear);
    return {
      mjd,
      deltaT: nasaDt,
      dut1: null,
      lod: null,
      leapSec,
      source: 'nasa',
      label: 'NASA/Meeus فارمولا'
    };
  }

  function getRecordByDate(year, month, day, utHours = 0) {
    const mjd = dateToMjd(year, month, day, utHours);
    return getRecordByMjd(mjd);
  }

  // ================= بنڈل لوڈ اور اسٹیٹس =================
  function loadBundle(rawFiles) {
    const files = rawFiles && typeof rawFiles === 'object' ? rawFiles : {};
    state.historic = parseHistoricDeltaT(files.historic || '');
    state.c04      = parseEopC04(files.c04 || '');
    state.finals   = parseFinals2000A(files.finals || '');
    state.preds    = parseDeltaTPreds(files.preds || '');
    state.leap     = parseLeapSecondDat(files.leap || '');
    state.loaded   = hasBundle();

    window.dispatchEvent(new CustomEvent('almanac:iers-ready', { detail: getStats() }));
    return getStats();
  }

  function hasBundle() {
    return (
      state.historic.length > 0 ||
      state.c04.length > 0 ||
      state.finals.length > 0 ||
      state.preds.length > 0 ||
      state.leap.length > 0
    );
  }

  function getStats() {
    return {
      loaded: state.loaded,
      historic: state.historic.length,
      c04: state.c04.length,
      finals: state.finals.length,
      preds: state.preds.length,
      leap: state.leap.length
    };
  }

  async function reloadFromStorage() {
    const storage = window.AlmanacIersStorage || window.ZijIersStorage;
    if (!storage || typeof storage.loadAllImportedFiles !== 'function') {
      return loadBundle({});
    }
    try {
      const files = await storage.loadAllImportedFiles();
      return loadBundle(files);
    } catch (e) {
      return loadBundle({});
    }
  }

  function init() {
    reloadFromStorage();
    window.addEventListener('almanac:iers-imported', reloadFromStorage);
    window.addEventListener('zij-iers-imported', reloadFromStorage);
  }

  const engineApi = {
    reloadFromStorage,
    loadBundle,
    hasBundle,
    getStats,
    getRecordByMjd,
    getRecordByDate,
    getLeapSecond,
    calcAstronomicalDeltaT,
    dateToJd,
    dateToMjd
  };

  window.AlmanacIersEngine = engineApi;
  window.ZijIersEngine = engineApi;
  window.calcAstronomicalDeltaT = calcAstronomicalDeltaT;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
