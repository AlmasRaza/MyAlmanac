/**
 * myIersEngine.js
 * myIersRawData.js (IERS/USNO خام بنڈل) اور IndexedDB (امپورٹ شدہ فائلوں) کے لیے مرکزی تدقیقی پارسر اور ٹائم/EOP انجن
 * Plain JS، Lossless GZIP اور ZijIersStorage (IndexedDB) کے ساتھ مکمل ہم آہنگ
 */
(function () {
  'use strict';

  const DAY_SEC = 86400;
  const MJD_EPOCH = 2400000.5;
  const LEAP_TO_TT = 32.184;
  const UTC_ERA_START_MJD = 41317;      // 1972-01-01 00:00:00 UT
  const UTC_ERA_START_JD = 2441317.5;
  const CONTINUOUS_UTC_JD = 2461545.5;  // 2027-05-20 00:00:00 UT (37s فکس)
  const CONTINUOUS_START_YEAR = 2027 + (139 / 365);

  const IDB_NAME = 'ZijIersBundleDB';
  const IDB_STORE = 'raw_files';

  // IERS Bulletin C — 1972 تا 2017 سرکاری لیپ سیکنڈز [YYYY, M, D, TAI-UTC]
  const BASE_LEAP_RECORDS = [
    [1972, 1, 1, 10], [1972, 7, 1, 11], [1973, 1, 1, 12], [1974, 1, 1, 13],
    [1975, 1, 1, 14], [1976, 1, 1, 15], [1977, 1, 1, 16], [1978, 1, 1, 17],
    [1979, 1, 1, 18], [1980, 1, 1, 19], [1981, 7, 1, 20], [1982, 7, 1, 21],
    [1983, 7, 1, 22], [1985, 7, 1, 23], [1988, 1, 1, 24], [1990, 1, 1, 25],
    [1991, 1, 1, 26], [1992, 7, 1, 27], [1993, 7, 1, 28], [1994, 7, 1, 29],
    [1996, 1, 1, 30], [1997, 7, 1, 31], [1999, 1, 1, 32], [2006, 1, 1, 33],
    [2009, 1, 1, 34], [2012, 7, 1, 35], [2015, 7, 1, 36], [2017, 1, 1, 37]
  ];

  // ================= 1. کیلنڈر اور بنیادی مددگار فنکشنز =================
  function isGregorianDate(y, m, d) {
    if (y > 1582) return true;
    if (y < 1582) return false;
    if (m > 10) return true;
    if (m < 10) return false;
    return d >= 15;
  }

  function calendarToJD(year, month, dayWithFrac, forceGregorian) {
    const useGreg = typeof forceGregorian === 'boolean'
      ? forceGregorian
      : isGregorianDate(year, month, dayWithFrac);
    let y = year;
    let m = month;
    if (m <= 2) { y -= 1; m += 12; }
    let B = 0;
    if (useGreg) {
      const A = Math.floor(y / 100);
      B = 2 - A + Math.floor(A / 4);
    }
    return Math.floor(365.25 * (y + 4716))
      + Math.floor(30.6001 * (m + 1))
      + dayWithFrac + B - 1524.5;
  }

  function gregorianToMjd(y, m, d) {
    return Math.round(calendarToJD(y, m, d, true) - MJD_EPOCH);
  }

  function mjdToGregorian(mjd) {
    const Z = Math.floor(mjd) + 2400001;
    const alpha = Math.floor((Z - 1867216.25) / 36524.25);
    const A = Z + 1 + alpha - Math.floor(alpha / 4);
    const B = A + 1524;
    const C = Math.floor((B - 122.1) / 365.25);
    const D = Math.floor(365.25 * C);
    const E = Math.floor((B - D) / 30.6001);
    const day = B - D - Math.floor(30.6001 * E);
    const month = E < 14 ? E - 1 : E - 13;
    const year = month > 2 ? C - 4716 : C - 4715;
    return { year, month, day };
  }

  function mjdToDateStr(mjd) {
    if (!Number.isFinite(mjd)) return '—';
    const g = mjdToGregorian(mjd);
    return `${g.year}-${String(g.month).padStart(2, '0')}-${String(g.day).padStart(2, '0')}`;
  }

  function decYearToMjd(decYear) {
    const y = Math.floor(decYear);
    const frac = decYear - y;
    const m0 = gregorianToMjd(y, 1, 1);
    const m1 = gregorianToMjd(y + 1, 1, 1);
    return m0 + frac * (m1 - m0);
  }

  function jdToDecimalYear(jd) {
    const Z = Math.floor(jd + 0.5);
    let calcZ = Z;
    let shiftCycles = 0;
    if (calcZ < 0) {
      shiftCycles = Math.ceil(-calcZ / 1461);
      calcZ += shiftCycles * 1461;
    }
    let A = calcZ;
    if (Z >= 2299161) {
      const alpha = Math.floor((calcZ - 1867216.25) / 36524.25);
      A = calcZ + 1 + alpha - Math.floor(alpha / 4);
    }
    const B = A + 1524;
    const C = Math.floor((B - 122.1) / 365.25);
    const D = Math.floor(365.25 * C);
    const E = Math.floor((B - D) / 30.6001);
    const month = E < 14 ? E - 1 : E - 13;
    const year = (month > 2 ? C - 4716 : C - 4715) - (shiftCycles * 4);

    const jd0 = calendarToJD(year, 1, 1, year > 1582);
    const jd1 = calendarToJD(year + 1, 1, 1, (year + 1) > 1582);
    return year + (jd - jd0) / (jd1 - jd0);
  }

  function parseOptionalNum(raw) {
    if (raw === null || raw === undefined) return NaN;
    const s = String(raw).trim();
    if (!s) return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function createBaseLeapRecords() {
    return BASE_LEAP_RECORDS.map(([y, m, d, leap]) => {
      const mjd = gregorianToMjd(y, m, d);
      const jdUtc = mjd + MJD_EPOCH;
      return { y, m, d, leap, mjd, jdUtc, jdTai: jdUtc + leap / DAY_SEC, detected: false };
    });
  }

  // NASA (Fred Espenak & Jean Meeus) — 1657 سے قبل اور مستقبلِ بعید کے لیے معیاری ماڈل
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

  // ================= 2. چاروں خام فائلوں کے پارسرز =================

  // (1) historic_deltat.data: 1657 تا 1971.5
  function parseHistoric(text) {
    if (!text) return [];
    const seen = new Map();
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i].trim();
      if (!s || s.startsWith('#')) continue;
      const parts = s.split(/\s+/);
      if (parts.length < 2) continue;
      const year = parseOptionalNum(parts[0]);
      const dt = parseOptionalNum(parts[1]);
      if (!Number.isFinite(year) || !Number.isFinite(dt)) continue;
      if (year < 1600 || year >= 1972 || Math.abs(dt) > 500) continue;
      const sigma = parts.length >= 3 ? parseOptionalNum(parts[2]) : NaN;
      seen.set(year, { year, deltaT: dt, sigma });
    }
    return Array.from(seen.values()).sort((a, b) => a.year - b.year);
  }

  // (2) EOP_20_C04 (اور EOP_14_C04): 1962 تا حالیہ ماہ
  function parseEopC04(text) {
    const map = new Map();
    if (!text) return map;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i].trim();
      if (!s || s.startsWith('#')) continue;
      const parts = s.split(/\s+/);
      if (parts.length < 10) continue;

      const y = parseOptionalNum(parts[0]);
      const m = parseOptionalNum(parts[1]);
      const d = parseOptionalNum(parts[2]);
      if (!Number.isInteger(y) || y < 1962 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) continue;

      const expectedMjd = gregorianToMjd(y, m, d);
      const col4 = parseOptionalNum(parts[4]);
      const col3 = parseOptionalNum(parts[3]);

      let rec = null;
      if (parts.length >= 18 && Math.round(col4) === expectedMjd) {
        // EOP 20 C04: Y M D Hour MJD x(") y(") UT1-UTC(s) dX(") dY(") x_rt y_rt LOD(s) dX_rt dY_rt x_e y_e ut1_e dX_e dY_e x_rt_e y_rt_e lod_e
        const dXArc = parseOptionalNum(parts[8]);
        const dYArc = parseOptionalNum(parts[9]);
        const dXErrArc = parseOptionalNum(parts[18]);
        const dYErrArc = parseOptionalNum(parts[19]);
        rec = {
          mjd: expectedMjd,
          pmX: parseOptionalNum(parts[5]),
          pmY: parseOptionalNum(parts[6]),
          ut1utc: parseOptionalNum(parts[7]),
          dXMas: Number.isFinite(dXArc) ? dXArc * 1000 : NaN,
          dYMas: Number.isFinite(dYArc) ? dYArc * 1000 : NaN,
          lodSec: parseOptionalNum(parts[12]),
          pmXSigma: parseOptionalNum(parts[15]),
          pmYSigma: parseOptionalNum(parts[16]),
          ut1Sigma: parseOptionalNum(parts[17]),
          dXSigmaMas: Number.isFinite(dXErrArc) ? dXErrArc * 1000 : NaN,
          dYSigmaMas: Number.isFinite(dYErrArc) ? dYErrArc * 1000 : NaN,
          lodSigmaSec: parts.length >= 23 ? parseOptionalNum(parts[22]) : NaN,
          flag: 'C',
          source: 'eop-c04'
        };
      } else if (parts.length >= 13 && Math.round(col3) === expectedMjd) {
        // EOP 14 C04: Y M D MJD x(") y(") UT1-UTC(s) LOD(s) dX(") dY(") x_e y_e ut1_e lod_e dX_e dY_e
        const dXArc = parseOptionalNum(parts[8]);
        const dYArc = parseOptionalNum(parts[9]);
        const dXErrArc = parts.length >= 15 ? parseOptionalNum(parts[14]) : NaN;
        const dYErrArc = parts.length >= 16 ? parseOptionalNum(parts[15]) : NaN;
        rec = {
          mjd: expectedMjd,
          pmX: parseOptionalNum(parts[4]),
          pmY: parseOptionalNum(parts[5]),
          ut1utc: parseOptionalNum(parts[6]),
          lodSec: parseOptionalNum(parts[7]),
          dXMas: Number.isFinite(dXArc) ? dXArc * 1000 : NaN,
          dYMas: Number.isFinite(dYArc) ? dYArc * 1000 : NaN,
          pmXSigma: parseOptionalNum(parts[10]),
          pmYSigma: parseOptionalNum(parts[11]),
          ut1Sigma: parseOptionalNum(parts[12]),
          lodSigmaSec: parts.length >= 14 ? parseOptionalNum(parts[13]) : NaN,
          dXSigmaMas: Number.isFinite(dXErrArc) ? dXErrArc * 1000 : NaN,
          dYSigmaMas: Number.isFinite(dYErrArc) ? dYErrArc * 1000 : NaN,
          flag: 'C',
          source: 'eop-c04'
        };
      }

      if (rec && Number.isFinite(rec.ut1utc) && Math.abs(rec.ut1utc) < 1000) {
        map.set(expectedMjd, rec);
      }
    }
    return map;
  }

  // (3) finals2000A.all: 1973 تا آج + آئندہ 1 سال
  function parseFinals(text) {
    const map = new Map();
    if (!text) return map;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length < 68) continue;
      const mjdRaw = parseOptionalNum(line.slice(7, 15));
      const utFlag = line.charAt(57);
      const ut1utc = parseOptionalNum(line.slice(58, 68));
      if (!Number.isFinite(mjdRaw) || !Number.isFinite(ut1utc)) continue;
      if (utFlag !== 'I' && utFlag !== 'P') continue;

      const mjd = Math.round(mjdRaw);
      if (mjd < UTC_ERA_START_MJD) continue;

      const lodMs = line.length >= 86 ? parseOptionalNum(line.slice(79, 86)) : NaN;
      const lodErrMs = line.length >= 93 ? parseOptionalNum(line.slice(86, 93)) : NaN;

      map.set(mjd, {
        mjd: mjd,
        pmX: parseOptionalNum(line.slice(18, 27)),
        pmXSigma: parseOptionalNum(line.slice(27, 36)),
        pmY: parseOptionalNum(line.slice(37, 46)),
        pmYSigma: parseOptionalNum(line.slice(46, 55)),
        ut1utc: ut1utc,
        ut1Sigma: line.length >= 78 ? parseOptionalNum(line.slice(68, 78)) : NaN,
        lodSec: Number.isFinite(lodMs) ? lodMs / 1000 : NaN,
        lodSigmaSec: Number.isFinite(lodErrMs) ? lodErrMs / 1000 : NaN,
        dXMas: line.length >= 106 ? parseOptionalNum(line.slice(97, 106)) : NaN,
        dXSigmaMas: line.length >= 115 ? parseOptionalNum(line.slice(106, 115)) : NaN,
        dYMas: line.length >= 125 ? parseOptionalNum(line.slice(116, 125)) : NaN,
        dYSigmaMas: line.length >= 134 ? parseOptionalNum(line.slice(125, 134)) : NaN,
        flag: utFlag,
        source: utFlag === 'I' ? 'finals-obs' : 'finals-pred'
      });
    }
    return map;
  }

  // (4) deltat.preds: آئندہ چند سالوں کی USNO پیش گوئی مع خطا
  function parsePreds(text, afterMjd) {
    if (!text) return [];
    const seen = new Map();
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i].trim();
      if (!s || s.startsWith('#')) continue;
      const parts = s.split(/\s+/);
      if (parts.length < 2) continue;

      const n0 = parseOptionalNum(parts[0]);
      const n1 = parseOptionalNum(parts[1]);
      const n2 = parts.length >= 3 ? parseOptionalNum(parts[2]) : NaN;
      const n3 = parts.length >= 4 ? parseOptionalNum(parts[3]) : NaN;

      let mjd = NaN;
      let dt = NaN;
      let sigma = NaN;

      if (parts.length >= 3 && n0 >= 40000 && n0 <= 90000 && n1 >= 1970 && n1 <= 2200 && Number.isFinite(n2)) {
        mjd = n0;
        dt = n2;
        sigma = Number.isFinite(n3) ? n3 : NaN;
      } else if (n0 >= 1970 && n0 <= 2200 && Number.isFinite(n1) && Math.abs(n1) < 500) {
        mjd = decYearToMjd(n0);
        dt = n1;
        sigma = Number.isFinite(n2) ? n2 : NaN;
      }

      if (Number.isFinite(mjd) && Number.isFinite(dt) && mjd > afterMjd) {
        seen.set(mjd, { mjd, deltaT: dt, sigma });
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.mjd - b.mjd);
  }

  // ================= 3. مرکزی انجن اسٹیٹ اور ڈیٹا اسٹور =================
  const state = {
    ready: false,
    hasRawBundle: false,
    error: null,
    leapRecords: createBaseLeapRecords(),
    historic: [],
    preds: [],

    // EOP روزانہ ٹیبل (1962 تا finals اختتام)
    eopStartMJD: NaN,
    eopEndMJD: NaN,
    eopPmX: null,
    eopPmY: null,
    eopPmXSig: null,
    eopPmYSig: null,
    eopLod: null,
    eopLodSig: null,
    eopDX: null,
    eopDY: null,
    eopDXSig: null,
    eopDYSig: null,
    eopSrcCode: null, // 0=none, 1=C04, 2=finals-I, 3=finals-P

    // روزانہ ΔT ٹیبل (1972-01-01 تا finals اختتام)
    dailyStartMJD: NaN,
    dailyEndMJD: NaN,
    definitiveEndMJD: NaN,
    c04EndMJD: NaN,
    predEndMJD: NaN,
    dailyDt: null,
    dailySig: null,
    dailySrcCode: null, // 1=C04, 2=finals-I, 3=finals-P, 4=gap-interp

    meta: {
      ready: false,
      bundlePresent: false,
      importedCount: 0,
      bundleCreatedAt: null,
      bundleMode: null,
      histStartYear: null,
      histEndYear: null,
      eopStartMJD: null,
      dailyStartMJD: null,
      c04EndMJD: null,
      definitiveEndMJD: null,
      dailyEndMJD: null,
      predEndMJD: null,
      definitiveEndDate: '—',
      dailyEndDate: '—',
      predEndDate: '—',
      counts: { historic: 0, c04: 0, finals: 0, dailyTotal: 0, preds: 0, extraLeaps: 0 }
    }
  };

  function resetParsedTables() {
    state.leapRecords = createBaseLeapRecords();
    state.historic = [];
    state.preds = [];
    state.eopStartMJD = NaN;
    state.eopEndMJD = NaN;
    state.eopPmX = null;
    state.eopPmY = null;
    state.eopPmXSig = null;
    state.eopPmYSig = null;
    state.eopLod = null;
    state.eopLodSig = null;
    state.eopDX = null;
    state.eopDY = null;
    state.eopDXSig = null;
    state.eopDYSig = null;
    state.eopSrcCode = null;
    state.dailyStartMJD = NaN;
    state.dailyEndMJD = NaN;
    state.definitiveEndMJD = NaN;
    state.c04EndMJD = NaN;
    state.predEndMJD = NaN;
    state.dailyDt = null;
    state.dailySig = null;
    state.dailySrcCode = null;
  }

  function getBaseLeapAtMjd(mjd) {
    for (let i = state.leapRecords.length - 1; i >= 0; i--) {
      if (mjd >= state.leapRecords[i].mjd) return state.leapRecords[i].leap;
    }
    return 10;
  }

  function buildFromRawTexts(texts, rawMeta, importedCount) {
    resetParsedTables();

    const histRows = parseHistoric(texts.historic || '');
    const c04Map = parseEopC04(texts.c04 || '');
    const finalsMap = parseFinals(texts.finals || '');

    state.historic = histRows;

    let eopMin = Infinity;
    let eopMax = -Infinity;
    let dailyMin = Infinity;
    let dailyMax = -Infinity;
    let c04Max = -Infinity;
    let finalsObsMax = -Infinity;

    c04Map.forEach((_, mjd) => {
      if (mjd < eopMin) eopMin = mjd;
      if (mjd > eopMax) eopMax = mjd;
      if (mjd > c04Max) c04Max = mjd;
      if (mjd >= UTC_ERA_START_MJD) {
        if (mjd < dailyMin) dailyMin = mjd;
        if (mjd > dailyMax) dailyMax = mjd;
      }
    });

    finalsMap.forEach((rec, mjd) => {
      if (mjd < eopMin) eopMin = mjd;
      if (mjd > eopMax) eopMax = mjd;
      if (mjd >= UTC_ERA_START_MJD) {
        if (mjd < dailyMin) dailyMin = mjd;
        if (mjd > dailyMax) dailyMax = mjd;
        if (rec.flag === 'I' && mjd > finalsObsMax) finalsObsMax = mjd;
      }
    });

    // 1. EOP روزانہ ارے (1962 تا اختتام) — ترجیح: C04 > finals
    if (Number.isFinite(eopMin) && Number.isFinite(eopMax) && eopMax >= eopMin) {
      const len = eopMax - eopMin + 1;
      state.eopStartMJD = eopMin;
      state.eopEndMJD = eopMax;
      state.eopPmX = new Float64Array(len).fill(NaN);
      state.eopPmY = new Float64Array(len).fill(NaN);
      state.eopPmXSig = new Float64Array(len).fill(NaN);
      state.eopPmYSig = new Float64Array(len).fill(NaN);
      state.eopLod = new Float64Array(len).fill(NaN);
      state.eopLodSig = new Float64Array(len).fill(NaN);
      state.eopDX = new Float64Array(len).fill(NaN);
      state.eopDY = new Float64Array(len).fill(NaN);
      state.eopDXSig = new Float64Array(len).fill(NaN);
      state.eopDYSig = new Float64Array(len).fill(NaN);
      state.eopSrcCode = new Uint8Array(len);

      for (let i = 0; i < len; i++) {
        const mjd = eopMin + i;
        const c = c04Map.get(mjd);
        const f = finalsMap.get(mjd);
        const rec = c || f;
        if (!rec) continue;
        state.eopPmX[i] = rec.pmX;
        state.eopPmY[i] = rec.pmY;
        state.eopPmXSig[i] = rec.pmXSigma;
        state.eopPmYSig[i] = rec.pmYSigma;
        state.eopLod[i] = Number.isFinite(rec.lodSec) ? rec.lodSec : (f && Number.isFinite(f.lodSec) ? f.lodSec : NaN);
        state.eopLodSig[i] = Number.isFinite(rec.lodSigmaSec) ? rec.lodSigmaSec : (f && Number.isFinite(f.lodSigmaSec) ? f.lodSigmaSec : NaN);
        state.eopDX[i] = Number.isFinite(rec.dXMas) ? rec.dXMas : (f && Number.isFinite(f.dXMas) ? f.dXMas : NaN);
        state.eopDY[i] = Number.isFinite(rec.dYMas) ? rec.dYMas : (f && Number.isFinite(f.dYMas) ? f.dYMas : NaN);
        state.eopDXSig[i] = Number.isFinite(rec.dXSigmaMas) ? rec.dXSigmaMas : (f && Number.isFinite(f.dXSigmaMas) ? f.dXSigmaMas : NaN);
        state.eopDYSig[i] = Number.isFinite(rec.dYSigmaMas) ? rec.dYSigmaMas : (f && Number.isFinite(f.dYSigmaMas) ? f.dYSigmaMas : NaN);
        state.eopSrcCode[i] = c ? 1 : (rec.flag === 'I' ? 2 : 3);
      }
    }

    // 2. روزانہ ΔT ارے (1972-01-01 onwards) + نئے لیپ سیکنڈز کی خودکار شناخت
    let extraLeaps = 0;
    if (Number.isFinite(dailyMin) && Number.isFinite(dailyMax) && dailyMax >= dailyMin) {
      const len = dailyMax - dailyMin + 1;
      state.dailyStartMJD = dailyMin;
      state.dailyEndMJD = dailyMax;
      state.c04EndMJD = Number.isFinite(c04Max) ? c04Max : NaN;
      state.definitiveEndMJD = Math.max(
        Number.isFinite(c04Max) ? c04Max : -Infinity,
        Number.isFinite(finalsObsMax) ? finalsObsMax : -Infinity
      );

      state.dailyDt = new Float64Array(len).fill(NaN);
      state.dailySig = new Float64Array(len).fill(NaN);
      state.dailySrcCode = new Uint8Array(len);

      let prevUt1Utc = null;
      let extraShift = 0;
      const lastKnownLeapMjd = state.leapRecords[state.leapRecords.length - 1].mjd;

      for (let i = 0; i < len; i++) {
        const mjd = dailyMin + i;
        const c = c04Map.get(mjd);
        const f = finalsMap.get(mjd);
        const rec = c || f;
        if (!rec || !Number.isFinite(rec.ut1utc)) continue;

        if (mjd > lastKnownLeapMjd && prevUt1Utc !== null) {
          const jump = rec.ut1utc - prevUt1Utc;
          if (Math.abs(jump) > 0.5) {
            const deltaLeap = Math.round(jump);
            extraShift += deltaLeap;
            extraLeaps++;
            const g = mjdToGregorian(mjd);
            const newLeap = 37 + extraShift;
            const jdUtc = mjd + MJD_EPOCH;
            state.leapRecords.push({
              y: g.year, m: g.month, d: g.day,
              leap: newLeap, mjd, jdUtc,
              jdTai: jdUtc + newLeap / DAY_SEC,
              detected: true
            });
          }
        }
        prevUt1Utc = rec.ut1utc;

        const leapAtDay = getBaseLeapAtMjd(mjd);
        state.dailyDt[i] = leapAtDay + LEAP_TO_TT - rec.ut1utc;
        state.dailySig[i] = rec.ut1Sigma;
        state.dailySrcCode[i] = c ? 1 : (rec.flag === 'I' ? 2 : 3);
      }

      for (let i = 0; i < len; i++) {
        if (!Number.isFinite(state.dailyDt[i])) {
          let l = i - 1;
          while (l >= 0 && !Number.isFinite(state.dailyDt[l])) l--;
          let r = i + 1;
          while (r < len && !Number.isFinite(state.dailyDt[r])) r++;
          if (l >= 0 && r < len) {
            const t = (i - l) / (r - l);
            state.dailyDt[i] = state.dailyDt[l] + t * (state.dailyDt[r] - state.dailyDt[l]);
            state.dailySrcCode[i] = 4;
          } else if (l >= 0) {
            state.dailyDt[i] = state.dailyDt[l];
            state.dailySrcCode[i] = 4;
          } else if (r < len) {
            state.dailyDt[i] = state.dailyDt[r];
            state.dailySrcCode[i] = 4;
          }
        }
      }
    }

    // 3. deltat.preds (روزانہ ریکارڈ کے بعد کا مستقبل)
    const predAfter = Number.isFinite(state.dailyEndMJD) ? state.dailyEndMJD : UTC_ERA_START_MJD;
    state.preds = parsePreds(texts.preds || '', predAfter);
    state.predEndMJD = state.preds.length > 0
      ? state.preds[state.preds.length - 1].mjd
      : state.dailyEndMJD;

    const hasAnyData = histRows.length > 0 || c04Map.size > 0 || finalsMap.size > 0 || state.preds.length > 0;
    state.hasRawBundle = hasAnyData;
    state.ready = true;

    state.meta = {
      ready: true,
      bundlePresent: hasAnyData,
      importedCount: importedCount || 0,
      bundleCreatedAt: (rawMeta && rawMeta.createdAt) || null,
      bundleMode: importedCount > 0 ? 'imported' : ((rawMeta && rawMeta.mode) || 'plain'),
      histStartYear: histRows.length ? histRows[0].year : null,
      histEndYear: histRows.length ? histRows[histRows.length - 1].year : null,
      eopStartMJD: Number.isFinite(state.eopStartMJD) ? state.eopStartMJD : null,
      dailyStartMJD: Number.isFinite(state.dailyStartMJD) ? state.dailyStartMJD : null,
      c04EndMJD: Number.isFinite(state.c04EndMJD) ? state.c04EndMJD : null,
      definitiveEndMJD: Number.isFinite(state.definitiveEndMJD) ? state.definitiveEndMJD : null,
      dailyEndMJD: Number.isFinite(state.dailyEndMJD) ? state.dailyEndMJD : null,
      predEndMJD: Number.isFinite(state.predEndMJD) ? state.predEndMJD : null,
      definitiveEndDate: mjdToDateStr(state.definitiveEndMJD),
      dailyEndDate: mjdToDateStr(state.dailyEndMJD),
      predEndDate: mjdToDateStr(state.predEndMJD),
      counts: {
        historic: histRows.length,
        c04: c04Map.size,
        finals: finalsMap.size,
        dailyTotal: state.dailyDt ? state.dailyDt.length : 0,
        preds: state.preds.length,
        extraLeaps: extraLeaps
      }
    };
  }

  // ================= 4. مکعبی ہرمِٹ و خطی اندراج (Interpolation) =================
  function hermiteStep(y0, y1, m0, m1, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    return h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1;
  }

  function lerpFinite(a, b, t) {
    if (Number.isFinite(a) && Number.isFinite(b)) return a + t * (b - a);
    if (Number.isFinite(a)) return a;
    if (Number.isFinite(b)) return b;
    return NaN;
  }

  function interpObjectArray(arr, keyProp, x) {
    const n = arr.length;
    if (n === 0) return null;
    if (x < arr[0][keyProp] || x > arr[n - 1][keyProp]) return null;
    let lo = 0, hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const xm = arr[mid][keyProp];
      if (xm === x) return { deltaT: arr[mid].deltaT, sigma: arr[mid].sigma };
      if (xm < x) lo = mid + 1;
      else hi = mid - 1;
    }
    const a = arr[lo - 1];
    const b = arr[lo];
    const t = (x - a[keyProp]) / (b[keyProp] - a[keyProp]);
    return {
      deltaT: a.deltaT + t * (b.deltaT - a.deltaT),
      sigma: lerpFinite(a.sigma, b.sigma, t)
    };
  }

  function sampleEopAtMjd(mjd) {
    if (!state.eopPmX || !Number.isFinite(state.eopStartMJD) || mjd < state.eopStartMJD || mjd > state.eopEndMJD) {
      return null;
    }
    const offset = mjd - state.eopStartMJD;
    const i0 = Math.floor(offset);
    const t = offset - i0;
    const i1 = Math.min(i0 + 1, state.eopPmX.length - 1);
    const code = state.eopSrcCode[i0] || state.eopSrcCode[i1];
    if (!code) return null;

    const lodSec = lerpFinite(state.eopLod[i0], state.eopLod[i1], t);
    const lodSigmaSec = lerpFinite(state.eopLodSig[i0], state.eopLodSig[i1], t);

    return {
      pmX: lerpFinite(state.eopPmX[i0], state.eopPmX[i1], t),
      pmY: lerpFinite(state.eopPmY[i0], state.eopPmY[i1], t),
      pmXSigma: lerpFinite(state.eopPmXSig[i0], state.eopPmXSig[i1], t),
      pmYSigma: lerpFinite(state.eopPmYSig[i0], state.eopPmYSig[i1], t),
      lodSec: lodSec,
      lodMs: Number.isFinite(lodSec) ? lodSec * 1000 : NaN,
      lodSigmaSec: lodSigmaSec,
      lodSigmaMs: Number.isFinite(lodSigmaSec) ? lodSigmaSec * 1000 : NaN,
      dXMas: lerpFinite(state.eopDX[i0], state.eopDX[i1], t),
      dYMas: lerpFinite(state.eopDY[i0], state.eopDY[i1], t),
      dXSigmaMas: lerpFinite(state.eopDXSig[i0], state.eopDXSig[i1], t),
      dYSigmaMas: lerpFinite(state.eopDYSig[i0], state.eopDYSig[i1], t),
      eopSource: code === 1 ? 'EOP 20 C04' : (code === 2 ? 'Bulletin A (I)' : 'Bulletin A (P)')
    };
  }

  function getLeapSecondsAtUtcJD(jdUtc) {
    if (!Number.isFinite(jdUtc) || jdUtc < UTC_ERA_START_JD) return null;
    const latest = state.leapRecords[state.leapRecords.length - 1];
    if (jdUtc >= CONTINUOUS_UTC_JD && latest.jdUtc < CONTINUOUS_UTC_JD) {
      return latest.leap; // 37
    }
    for (let i = state.leapRecords.length - 1; i >= 0; i--) {
      if (jdUtc >= state.leapRecords[i].jdUtc) return state.leapRecords[i].leap;
    }
    return 10;
  }

  /**
   * کسی بھی JD (UT1) کے لیے مکمل تدقیقی ریکارڈ نکالتا ہے
   * ترجیح: EOP C04 > finals2000A (I) > finals2000A (P) > deltat.preds > historic_deltat > NASA ماڈل
   */
  function getRecord(jdUT1) {
    if (!Number.isFinite(jdUT1)) return null;
    const mjd = jdUT1 - MJD_EPOCH;
    const eop = sampleEopAtMjd(mjd);

    let deltaT = NaN;
    let sigma = NaN;
    let source = 'nasa-model';
    let label = 'NASA ماڈل';
    let isDefinitive = false;
    let isPrediction = false;
    let isModel = false;
    let interpolation = 'model';

    // 1. روزانہ IERS ریکارڈ (1972-01-01 تا finals2000A اختتام)
    if (state.dailyDt && Number.isFinite(state.dailyStartMJD) && mjd >= state.dailyStartMJD && mjd <= state.dailyEndMJD) {
      const offset = mjd - state.dailyStartMJD;
      const i0 = Math.floor(offset);
      const t = offset - i0;
      const i1 = Math.min(i0 + 1, state.dailyDt.length - 1);

      const dt0 = state.dailyDt[i0];
      const dt1 = state.dailyDt[i1];

      let usedHermite = false;
      if (t > 0 && i1 > i0 && state.eopLod && Number.isFinite(state.eopStartMJD)) {
        const e0 = (state.dailyStartMJD + i0) - state.eopStartMJD;
        const e1 = (state.dailyStartMJD + i1) - state.eopStartMJD;
        if (e0 >= 0 && e1 < state.eopLod.length) {
          const m0 = state.eopLod[e0];
          const m1 = state.eopLod[e1];
          if (Number.isFinite(m0) && Number.isFinite(m1) && Math.abs(m0) < 0.05 && Math.abs(m1) < 0.05) {
            deltaT = hermiteStep(dt0, dt1, m0, m1, t);
            usedHermite = true;
          }
        }
      }
      if (!usedHermite) {
        deltaT = dt0 + t * (dt1 - dt0);
      }

      sigma = lerpFinite(state.dailySig[i0], state.dailySig[i1], t);
      interpolation = t === 0 ? 'exact' : (usedHermite ? 'hermite' : 'linear');

      const c0 = state.dailySrcCode[i0];
      const c1 = state.dailySrcCode[i1];
      if (c0 === 1 && (t === 0 || c1 === 1)) {
        source = 'iers-c04';
        label = 'IERS قطعی (C04)';
        isDefinitive = true;
      } else if (mjd <= state.definitiveEndMJD) {
        source = 'iers-daily';
        label = 'IERS قطعی (Bull. A)';
        isDefinitive = true;
      } else {
        source = 'iers-pred';
        label = 'IERS پیش گوئی (Bull. A)';
        isPrediction = true;
      }
    }

    // 2. تاریخی مشاہداتی USNO جدول (1657.0 تا 1971.5 + 1972-01-01 سے ہموار ربط)
    if (!Number.isFinite(deltaT) && state.historic.length >= 2 && mjd < UTC_ERA_START_MJD) {
      const decY = jdToDecimalYear(jdUT1);
      const firstH = state.historic[0];
      const lastH = state.historic[state.historic.length - 1];
      if (decY >= firstH.year && decY <= lastH.year) {
        const hit = interpObjectArray(state.historic, 'year', decY);
        if (hit) {
          deltaT = hit.deltaT;
          sigma = hit.sigma;
          source = 'usno-historic';
          label = 'USNO تاریخی مشاہداتی';
          isDefinitive = true;
          interpolation = 'linear';
        }
      } else if (decY > lastH.year && state.dailyDt && state.dailyDt.length > 0) {
        const t = (decY - lastH.year) / (1972.0 - lastH.year);
        deltaT = lastH.deltaT + t * (state.dailyDt[0] - lastH.deltaT);
        sigma = lerpFinite(lastH.sigma, state.dailySig[0], t);
        source = 'usno-historic';
        label = 'USNO تاریخی مشاہداتی';
        isDefinitive = true;
        interpolation = 'linear';
      }
    }

    // 3. قریبی مستقبلی USNO پیش گوئی (deltat.preds)
    if (!Number.isFinite(deltaT) && state.preds.length >= 1 && Number.isFinite(state.dailyEndMJD) && mjd > state.dailyEndMJD && mjd <= state.predEndMJD) {
      const firstP = state.preds[0];
      if (mjd < firstP.mjd && state.dailyDt && state.dailyDt.length > 0) {
        const t = (mjd - state.dailyEndMJD) / (firstP.mjd - state.dailyEndMJD);
        const lastDaily = state.dailyDt[state.dailyDt.length - 1];
        const lastSig = state.dailySig[state.dailySig.length - 1];
        deltaT = lastDaily + t * (firstP.deltaT - lastDaily);
        sigma = lerpFinite(lastSig, firstP.sigma, t);
      } else {
        const hit = interpObjectArray(state.preds, 'mjd', mjd);
        if (hit) {
          deltaT = hit.deltaT;
          sigma = hit.sigma;
        }
      }
      if (Number.isFinite(deltaT)) {
        source = 'usno-pred';
        label = 'USNO پیش گوئی';
        isPrediction = true;
        interpolation = 'linear';
      }
    }

    // 4. ماضی بعید (قبل از 1657) یا مستقبلِ بعید (preds کے بعد): NASA ماڈل مع ہموار ربط
    if (!Number.isFinite(deltaT)) {
      const decY = jdToDecimalYear(jdUT1);
      deltaT = calcAstronomicalDeltaT(decY);
      isModel = true;

      if (jdUT1 < UTC_ERA_START_JD) {
        source = 'nasa-historic';
        label = 'NASA تاریخی ماڈل';
      } else {
        const anchorMjd = Number.isFinite(state.predEndMJD) ? state.predEndMJD : NaN;
        if (Number.isFinite(anchorMjd) && decY < 2050) {
          const anchorYear = jdToDecimalYear(anchorMjd + MJD_EPOCH);
          const anchorDt = state.preds.length > 0
            ? state.preds[state.preds.length - 1].deltaT
            : (state.dailyDt ? state.dailyDt[state.dailyDt.length - 1] : NaN);
          if (Number.isFinite(anchorDt) && decY > anchorYear && anchorYear < 2050) {
            const gap = calcAstronomicalDeltaT(anchorYear) - anchorDt;
            const blend = Math.max(0, Math.min(1, (2050 - decY) / (2050 - anchorYear)));
            deltaT -= gap * blend;
          }
        } else if (!Number.isFinite(anchorMjd) && decY >= CONTINUOUS_START_YEAR && decY < 2050) {
          const gap = calcAstronomicalDeltaT(CONTINUOUS_START_YEAR) - (37 + LEAP_TO_TT);
          const blend = Math.max(0, Math.min(1, (2050 - decY) / (2050 - CONTINUOUS_START_YEAR)));
          deltaT -= gap * blend;
        }
        source = 'nasa-future';
        label = 'NASA مستقبلی ماڈل';
      }
    }

    // 1972 کے بعد LeapSec اور DUT1 کا قطعی تعلق
    let leapSec = null;
    let dut1 = NaN;
    if (jdUT1 >= UTC_ERA_START_JD) {
      const jdTT = jdUT1 + deltaT / DAY_SEC;
      const jdTAI = jdTT - LEAP_TO_TT / DAY_SEC;
      let leap = 10;
      for (let i = state.leapRecords.length - 1; i >= 0; i--) {
        if (jdTAI >= state.leapRecords[i].jdTai) {
          leap = state.leapRecords[i].leap;
          break;
        }
      }
      leapSec = leap;
      dut1 = leapSec + LEAP_TO_TT - deltaT;
    }

    return {
      deltaT: deltaT,
      dut1: dut1,
      leapSec: leapSec,
      sigma: sigma,
      lodSec: eop ? eop.lodSec : NaN,
      lodMs: eop ? eop.lodMs : NaN,
      lodSigmaSec: eop ? eop.lodSigmaSec : NaN,
      lodSigmaMs: eop ? eop.lodSigmaMs : NaN,
      pmX: eop ? eop.pmX : NaN,
      pmY: eop ? eop.pmY : NaN,
      pmXSigma: eop ? eop.pmXSigma : NaN,
      pmYSigma: eop ? eop.pmYSigma : NaN,
      dXMas: eop ? eop.dXMas : NaN,
      dYMas: eop ? eop.dYMas : NaN,
      dXSigmaMas: eop ? eop.dXSigmaMas : NaN,
      dYSigmaMas: eop ? eop.dYSigmaMas : NaN,
      eopSource: eop ? eop.eopSource : null,
      source: source,
      label: label,
      isDefinitive: isDefinitive,
      isPrediction: isPrediction,
      isModel: isModel,
      interpolation: interpolation
    };
  }

  // ================= 5. IndexedDB ریڈر اور خودکار آغاز / ری لوڈ =================
  function readImportedFromIndexedDB() {
    if (window.ZijIersStorage && typeof window.ZijIersStorage.loadAllImportedFiles === 'function') {
      return window.ZijIersStorage.loadAllImportedFiles().catch(() => ({}));
    }
    if (typeof indexedDB === 'undefined') return Promise.resolve({});
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            resolve({});
            return;
          }
          const tx = db.transaction(IDB_STORE, 'readonly');
          const store = tx.objectStore(IDB_STORE);
          const out = {};
          const cursorReq = store.openCursor();
          cursorReq.onsuccess = () => {
            const cur = cursorReq.result;
            if (cur) {
              if (cur.value && typeof cur.value.text === 'string') {
                out[cur.key] = cur.value.text;
              }
              cur.continue();
            } else {
              resolve(out);
            }
          };
          cursorReq.onerror = () => resolve({});
        };
        req.onerror = () => resolve({});
      } catch (e) {
        resolve({});
      }
    });
  }

  function loadBundleBaseTexts() {
    const raw = window.ZijRawIersData;
    if (!raw) return Promise.resolve({ texts: {}, meta: null });
    if (!raw.isCompressed && raw.files) {
      return Promise.resolve({ texts: raw.files, meta: raw.meta || null });
    }
    if (typeof raw.loadAll === 'function') {
      return raw.loadAll()
        .then((filesMap) => ({ texts: filesMap || {}, meta: raw.meta || null }))
        .catch(() => ({ texts: {}, meta: raw.meta || null }));
    }
    return Promise.resolve({ texts: {}, meta: raw.meta || null });
  }

  const readyCallbacks = [];
  let readyPromise = null;

  function fireReady() {
    while (readyCallbacks.length > 0) {
      const cb = readyCallbacks.shift();
      try { cb(state.meta); } catch (e) {}
    }
    try {
      window.dispatchEvent(new CustomEvent('zij-iers-ready', { detail: state.meta }));
    } catch (e) {}
  }

  function loadMergedData() {
    readyPromise = Promise.all([loadBundleBaseTexts(), readImportedFromIndexedDB()])
      .then(([base, imported]) => {
        const merged = Object.assign({}, base.texts || {});
        let importedCount = 0;
        if (imported && typeof imported === 'object') {
          ['historic', 'c04', 'finals', 'preds'].forEach((k) => {
            if (typeof imported[k] === 'string' && imported[k].length > 0) {
              merged[k] = imported[k];
              importedCount++;
            }
          });
        }

        try {
          buildFromRawTexts(merged, base.meta, importedCount);
        } catch (err) {
          state.error = err;
          state.ready = true;
        }
        fireReady();
        return state.meta;
      })
      .catch((err) => {
        state.error = err;
        state.ready = true;
        fireReady();
        return state.meta;
      });
    return readyPromise;
  }

  function initializeEngine() {
    // اگر Plain JS بنڈل موجود ہو تو فوری ہم وقت آغاز، پھر پسِ پردہ IndexedDB سے مرج
    const raw = window.ZijRawIersData;
    if (raw && !raw.isCompressed && raw.files) {
      try {
        buildFromRawTexts(raw.files, raw.meta, 0);
      } catch (err) {
        state.error = err;
        state.ready = true;
      }
      fireReady();
    }

    loadMergedData();

    window.addEventListener('zij-iers-imported', () => {
      loadMergedData();
    });

    // فیکٹری ری سیٹ پر اگر ZijIersStorage موجود ہو تو وہ خود صفائی مکمل ہونے پر 'zij-iers-imported' جاری کرے گا
    if (typeof window.confirmFactoryReset === 'function' && !window.confirmFactoryReset._iersEngWrapped) {
      const origReset = window.confirmFactoryReset;
      const wrapped = function () {
        const res = origReset.apply(this, arguments);
        if (!window.ZijIersStorage) {
          setTimeout(() => loadMergedData(), 80);
        }
        return res;
      };
      wrapped._iersEngWrapped = true;
      window.confirmFactoryReset = wrapped;
    }
  }

  function whenReady(cb) {
    if (typeof cb === 'function') {
      if (state.ready) {
        try { cb(state.meta); } catch (e) {}
      } else {
        readyCallbacks.push(cb);
      }
    }
    return readyPromise || Promise.resolve(state.meta);
  }

  const compatBridge = {
    get meta() { return state.meta; },
    getDeltaT: function (jd) {
      if (!state.hasRawBundle) return null;
      const rec = getRecord(jd);
      if (!rec || rec.isModel) return null;
      return {
        deltaT: rec.deltaT,
        sigma: rec.sigma,
        source: rec.source === 'iers-c04' ? 'iers-daily' : rec.source,
        label: rec.label
      };
    }
  };

  window.ZijIersEngine = {
    isReady: function () { return state.ready; },
    hasBundle: function () { return state.hasRawBundle; },
    getError: function () { return state.error; },
    getMeta: function () { return state.meta; },
    getLeapTable: function () { return state.leapRecords.slice(); },
    getLeapSecondsAtUtcJD: getLeapSecondsAtUtcJD,
    getRecord: getRecord,
    calcAstronomicalDeltaT: calcAstronomicalDeltaT,
    whenReady: whenReady,
    reload: loadMergedData
  };

  if (!window.ZijDeltaTData) {
    window.ZijDeltaTData = compatBridge;
  }

  initializeEngine();
})();
