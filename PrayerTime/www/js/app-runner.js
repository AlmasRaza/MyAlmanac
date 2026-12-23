/**
 * js/app-runner.js
 * خالص فلکیاتی کیلکولیشن کنٹرولر (UI شیل سے مکمل آزاد)
 * - فقط دو موڈز: آٹو (1) اور مینول (2)
 * - AlmanacParsers (js/core/parsers.js) کے ساتھ مکمل منسلک: اعشاری، ستینی، N/S/E/W اور حسابی عبارات
 * - حل (almanac:solve)، ریفریش (almanac:refresh)، صاف (clearpage/clearall)، IERS-ready اور لائیو اپڈیٹ چلاتا ہے
 */
(function () {
  'use strict';

  let APP_CFG = {};
  let LIVE_TIMER = null;
  let CACHED_NEW_MOON = '';
  let LAST_LIVE_STATE = null;
  let LAST_DAILY_ANGLES = null;

  /* ============================================================================
     1. HELPERS & PARSER BRIDGE
     ============================================================================ */
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));

  function readDec(el, fallback = 0, opts = {}) {
    if (!el) return fallback;
    if (String(el.value == null ? '' : el.value).trim() === '') return fallback;
    if (window.AlmanacParsers && typeof window.AlmanacParsers.readFieldDecimal === 'function') {
      return window.AlmanacParsers.readFieldDecimal(el, fallback, opts);
    }
    const n = parseFloat(el.value);
    return Number.isFinite(n) ? n : fallback;
  }

  function formatDateUr(y, m, d) {
    if (y >= 100 && y <= 9999) {
      return new Date(y, m - 1, d).toLocaleDateString('ur-US');
    }
    if (window.AlmanacIersEngine && typeof window.AlmanacIersEngine.dateToJd === 'function' && typeof window.jdToDate === 'function') {
      const [ay, am, ad] = window.jdToDate(window.AlmanacIersEngine.dateToJd(y, m, d, 12));
      return `${pad2(ad)}/${pad2(am)}/${ay}`;
    }
    return `${pad2(d)}/${pad2(m)}/${y}`;
  }

  function zodiacNameOnly(lon) {
    const names = window.ZODIAC_NAMES || [];
    const idx = Math.floor(window.norm360(lon) / 30) % 12;
    return (names[idx] || '').replace(/^،\s*/, '');
  }

  function trendLabel(curr, prev) {
    const diff = curr - prev;
    if (diff < 0 && curr < 0) return ' ناقص متناقص';
    if (diff < 0 && curr >= 0) return ' زائد متناقص';
    if (diff >= 0 && curr < 0) return ' ناقص متزائد';
    if (diff >= 0 && curr >= 0) return ' زائد متزائد';
    return '';
  }

  function speedLabel(prev, curr) {
    const diff = Math.round(Math.abs(prev - curr));
    if (curr > prev) return `(+${diff} km/h)`;
    if (curr < prev) return `(-${diff} km/h)`;
    return `(${diff} km/h)`;
  }

  function setOutVal(name, value) {
    const o = document.OutForm;
    if (o && o[name]) o[name].value = value;
  }

  function fmtAng(val, padDeg = 2, naText = 'نہ ممکن') {
    if (!Number.isFinite(val)) return naText;
    return typeof window.formatAngle === 'function'
      ? window.formatAngle(val, 3, { padDeg })
      : String(val);
  }

  function fmtTm(val, naText = 'نہ ممکن') {
    if (!Number.isFinite(val)) return naText;
    return typeof window.formatEventTime === 'function'
      ? window.formatEventTime(val)
      : (typeof window.formatTime === 'function' ? window.formatTime(val, 3) : String(val));
  }

  function stopLiveTimer() {
    if (LIVE_TIMER) {
      clearTimeout(LIVE_TIMER);
      LIVE_TIMER = null;
    }
  }

  function isAutoMode() {
    if (window.currentAppMode === 'manual') return false;
    if (window.currentAppMode === 'auto') return true;
    const am1 = document.getElementById('in-am1') || document.InForm?.am1;
    return !am1 || String(am1.value) === '1';
  }

  function getDeltaTForDate(y, m, d) {
    const stMod = window.AlmanacPages && window.AlmanacPages.settings;
    if (stMod && typeof stMod.getEffectiveDeltaT === 'function') {
      const dt = stMod.getEffectiveDeltaT(y, m, d);
      if (Number.isFinite(dt)) return dt;
    }
    const el = document.getElementById('in-delta') || document.InForm?.delta;
    return readDec(el, 69.184);
  }

  // ٹاپ بار میں ایڈجسٹ شدہ تاریخ و وقت دکھانا (خانوں کی اصل تحریر کو چھیڑے بغیر)
  function syncAdjustedTopReadout() {
    const dateEl = document.getElementById('displayDate');
    const timeEl = document.getElementById('displayTime');
    if (!dateEl && !timeEl) return;

    if (window.AlmanacParsers && typeof window.AlmanacParsers.resolveNormalizedDateTime === 'function') {
      const norm = window.AlmanacParsers.resolveNormalizedDateTime();
      if (norm.valid) {
        if (dateEl) dateEl.textContent = norm.hasDate ? norm.dateStr : '----/--/--';
        if (timeEl) timeEl.textContent = (norm.hasTime || norm.hasDate) ? norm.timeStr : '--:--:--.---';
        return;
      }
      const f = document.InForm || {};
      if (dateEl) {
        dateEl.textContent = !norm.hasDate
          ? '----/--/--'
          : `${f.year?.value.trim() || '----'}-${f.month?.value.trim() || '--'}-${f.day?.value.trim() || '--'}`;
      }
      if (timeEl) {
        timeEl.textContent = !norm.hasTime
          ? '--:--:--.---'
          : `${f.hour?.value.trim() || '00'}:${f.minute?.value.trim() || '00'}:${f.second?.value.trim() || '00.000'}`;
      }
    }
  }

  /* ============================================================================
     2. READ INPUTS (AlmanacParsers کے ساتھ مکمل منسلک اور ممانعت سمیت)
     ============================================================================ */
  function readInputs(opts = {}) {
    const f = document.InForm || {};
    const o = document.OutForm || {};
    const now = new Date();
    const auto = isAutoMode();
    const am1 = auto ? 1 : 2;
    const reject = Boolean(opts.rejectOnInvalid);

    let year, month, day, hIn, mIn, sIn;
    let wasAdjusted = false;

    if (auto) {
      year  = now.getFullYear();
      month = now.getMonth() + 1;
      day   = now.getDate();
      hIn   = now.getHours();
      mIn   = now.getMinutes();
      sIn   = now.getSeconds() + now.getMilliseconds() / 1000;
    } else if (window.AlmanacParsers && typeof window.AlmanacParsers.resolveNormalizedDateTime === 'function') {
      const norm = window.AlmanacParsers.resolveNormalizedDateTime({
        notifyOnAdjust: Boolean(opts.notifyOnAdjust),
        rejectOnInvalid: reject
      });
      if (!norm.valid) return null;
      wasAdjusted = Boolean(norm.wasAdjusted);
      year  = norm.year;
      month = norm.month;
      day   = norm.day;
      hIn   = norm.hour;
      mIn   = norm.minute;
      sIn   = norm.second;
    } else {
      year  = readDec(f.year, now.getFullYear());
      month = readDec(f.month, now.getMonth() + 1);
      day   = readDec(f.day, now.getDate());
      hIn   = readDec(f.hour, 0);
      mIn   = readDec(f.minute, 0);
      sIn   = readDec(f.second, 0);
    }

    const lat     = readDec(f.arzb,  30.18607,        { kind: 'lat',   rejectOnInvalid: reject, label: 'عرض بلد' });
    const lon     = readDec(f.toolb, 71.45647,        { kind: 'lon',   rejectOnInvalid: reject, label: 'طول بلد' });
    const st      = readDec(f.st1,   5,               { kind: 'time',  rejectOnInvalid: reject, label: 'معیاری وقت' });
    const elev    = readDec(f.arzh,  0,               {                rejectOnInvalid: reject, label: 'بلندی' });
    const mbar    = readDec(f.mbar,  1010,            {                rejectOnInvalid: reject, label: 'پریشر' });
    const tempC   = readDec(f.tempc, 12.714,          {                rejectOnInvalid: reject, label: 'ٹمپریچر' });
    const arzm    = readDec(f.arzm,  31.775818,       { kind: 'lat',   rejectOnInvalid: reject, label: 'عرض مطلوب' });
    const toolm   = readDec(f.toolm, 35.235761,       { kind: 'lon',   rejectOnInvalid: reject, label: 'طول مطلوب' });
    const ddir    = readDec(f.ddir,  92,              { kind: 'angle', rejectOnInvalid: reject, label: 'سمت مطلوب' });
    const starDec = readDec(o.arzs,  -16.713055555556,{ kind: 'angle', rejectOnInvalid: reject, label: 'میلِ ستارہ' });
    const starRA  = readDec(o.tools, 6.7525,          { kind: 'time',  rejectOnInvalid: reject, label: 'مطلعِ ستارہ' });

    if (reject && ![lat, lon, st, elev, mbar, tempC, arzm, toolm, ddir, starDec, starRA].every(Number.isFinite)) {
      return null;
    }

    const dayFraction2 = hIn - st + mIn / 60 + sIn / 3600;
    const baseHourUT = 12 - lon / 15;

    const arzh1Val = document.getElementById('in-arzh1')?.value || '1';
    const dip = arzh1Val === '1'
      ? (58.3 / 3600) * Math.sqrt(Math.max(0, elev))
      : (1 / 60 + 45.6 / 3600) * Math.sqrt(Math.max(0, elev));

    const deltaT = getDeltaTForDate(year, month, day);
    const tolSec = Math.max(0.0001, readDec(f.amsec, 0.000999));

    return {
      am1, year, month, day, lat, lon, st,
      dayFraction2, baseHourUT, elev, dip, mbar, tempC, deltaT, tolSec,
      ref90: window.refractionApp(tempC, mbar, 90),
      arzm, toolm, ddir, starDec, starRA,
      _wasAdjusted: wasAdjusted
    };
  }

  /* ============================================================================
     3. DAILY CALCULATIONS (Prayers, Crescent, Qibla, Star, Report)
     ============================================================================ */
  function runDailyCalculations(cfg) {
    const baseEp = window.computeEphemeris(cfg.year, cfg.month, cfg.day, cfg.baseHourUT, 0, 0, cfg.deltaT, cfg.starRA);

    // 1. Zawal & Midnights
    const zawalInit = 12 - cfg.lon / 15 + baseEp.EOTs;
    const zawalRes = window.iterateEvent(cfg, cfg.baseHourUT, zawalInit, 12, 1, 'transit', 0);
    const epZ = zawalRes.ephem || baseEp;
    const zawalUT = zawalRes.hrUT;

    const mid1Res = window.iterateEvent(cfg, zawalUT, zawalUT - 12, 0, 1, 'transit', 0);
    const epM1 = mid1Res.ephem || baseEp;
    const mid2Res = window.iterateEvent(cfg, zawalUT, zawalUT + 12, 24, 1, 'transit', 0);
    const epM2 = mid2Res.ephem || baseEp;

    function solveSolarPrayer(zen, side, evType, fallbackEp, fallbackUT, fallbackResult) {
      let init = window.prayerHourAngle(zen, epZ.EOTs, epZ.DECsun, side, cfg.lat, cfg.lon);
      let refUT = zawalUT;
      if (!Number.isFinite(init)) {
        init = window.prayerHourAngle(zen, fallbackEp.EOTs, fallbackEp.DECsun, side, cfg.lat, cfg.lon);
        refUT = fallbackUT;
      }
      if (Number.isFinite(init)) return window.iterateEvent(cfg, refUT, init, 12, 1, evType, 0);
      return { hrST: fallbackResult, ephem: epZ };
    }

    const fajrRes  = solveSolarPrayer(108, -1, 'fajr', epM1, mid1Res.hrUT, mid1Res.hrST);
    const ishaSRes = solveSolarPrayer(102, 1, 'isha_s', epM2, mid2Res.hrUT, NaN);
    const ishaHRes = Number.isFinite(ishaSRes.hrST)
      ? solveSolarPrayer(108, 1, 'isha_h', epM2, mid2Res.hrUT, NaN)
      : { hrST: NaN };

    const zenZ = 90 + cfg.ref90 + epZ.SDsun / 3600 - epZ.HPsun / 3600 + cfg.dip;
    const sriseRes = solveSolarPrayer(zenZ, -1, 'rise', epM1, mid1Res.hrUT, NaN);
    const ssetRes  = solveSolarPrayer(zenZ, 1, 'set', epM2, mid2Res.hrUT, NaN);

    // 2. Crescent at Sunset
    const epSS = ssetRes.ephem || epZ;
    const emoons = window.altitudeOf(epSS.DECmoon, epSS.GHAmoon, cfg.lat, cfg.lon, -1);
    const esuns  = window.altitudeOf(epSS.DECsun, epSS.GHAsun, cfg.lat, cfg.lon, -1);
    const dirs   = window.azimuthBetween(epSS.DECsun, epSS.GHAsun, cfg.lat, cfg.lon, -1);
    const dirm   = window.azimuthBetween(epSS.DECmoon, epSS.GHAmoon, cfg.lat, cfg.lon, -1);
    const posDiff = window.angleDiff(dirs, dirm);
    const posStr  = (posDiff > 0 ? '(R ' : (posDiff < 0 ? '(L ' : '( ')) + (Math.round(Math.abs(posDiff) * 10) / 10) + '°) ';
    const mppas   = window.azimuthBetween(esuns, dirs, emoons, dirm, 1);
    const millum  = epSS.quarter + epSS.illumPct + '%';

    // 3. Asr (Shafi'i & Hanafi — Research + Approx)
    const sdZ = epZ.SDsun / 3600;
    const zrz = Math.abs(cfg.lat - epZ.DECsun);
    let zaz = 0;
    if (zrz >= sdZ && zrz !== 0) {
      const zaz0 = zrz - sdZ;
      zaz = zaz0 - window.refractionTrue(cfg.tempC, cfg.mbar, zaz0);
    }
    const asrS_z = Math.atan(window.tand(zaz) + 1) * window.RTD;
    const asrS_init = window.prayerHourAngle(window.refractionApp(cfg.tempC, cfg.mbar, asrS_z) + asrS_z + sdZ, epZ.EOTs, epZ.DECsun, 1, cfg.lat, cfg.lon);
    const asrSRes = Number.isFinite(asrS_init) ? window.iterateEvent(cfg, zawalUT, asrS_init, asrS_z, 1, 'asr', 0) : { hrST: NaN, ephem: epZ };
    const asrSApprox = window.computeApproxAsr(cfg, asrSRes.ephem || epZ, 1);

    const asrH_z = Math.atan(window.tand(zaz) + 2) * window.RTD;
    const asrH_init = window.prayerHourAngle(window.refractionApp(cfg.tempC, cfg.mbar, asrH_z) + asrH_z + sdZ, epZ.EOTs, epZ.DECsun, 1, cfg.lat, cfg.lon);
    const asrHRes = Number.isFinite(asrH_init) ? window.iterateEvent(cfg, zawalUT, asrH_init, asrH_z, 1, 'asr', 0) : { hrST: NaN, ephem: epZ };
    const asrHApprox = window.computeApproxAsr(cfg, asrHRes.ephem || epZ, 2);

    // 4. Tomorrow & Yesterday
    const epTom = window.computeEphemeris(cfg.year, cfg.month, cfg.day + 1, cfg.baseHourUT, 0, 0, cfg.deltaT, cfg.starRA);
    const zawal2Res = window.iterateEvent(cfg, cfg.baseHourUT, 12 - cfg.lon / 15 + epTom.EOTs, 12, 1, 'transit', 1);
    const epZ2 = zawal2Res.ephem || epTom;
    const fajr2Init = window.prayerHourAngle(108, epZ2.EOTs, epZ2.DECsun, -1, cfg.lat, cfg.lon);
    const fajr2Res = Number.isFinite(fajr2Init) ? window.iterateEvent(cfg, zawal2Res.hrUT, fajr2Init, 12, 1, 'fajr', 1) : { hrST: mid2Res.hrST };

    const epYest = window.computeEphemeris(cfg.year, cfg.month, cfg.day - 1, cfg.baseHourUT, 0, 0, cfg.deltaT, cfg.starRA);
    const zawal0Res = window.iterateEvent(cfg, cfg.baseHourUT, 12 - cfg.lon / 15 + epYest.EOTs, 12, 1, 'transit', -1);
    const epZ0 = zawal0Res.ephem || epYest;
    const zenZ0 = 90 + cfg.ref90 + epZ0.SDsun / 3600 - epZ0.HPsun / 3600 + cfg.dip;
    const sset0Init = window.prayerHourAngle(zenZ0, epZ0.EOTs, epZ0.DECsun, 1, cfg.lat, cfg.lon);
    const sset0Res = Number.isFinite(sset0Init) ? window.iterateEvent(cfg, zawal0Res.hrUT, sset0Init, 12, 1, 'set', -1) : { hrST: NaN };

    const dahq = ((fajrRes.hrST + ssetRes.hrST) / 2 > sriseRes.hrST) ? (fajrRes.hrST + ssetRes.hrST) / 2 : sriseRes.hrST;
    const sehriToday = fajrRes.hrST - (24 - sset0Res.hrST + fajrRes.hrST) / 6;
    const sehriTom   = fajr2Res.hrST - (24 - ssetRes.hrST + fajr2Res.hrST) / 6;

    // 5. Moon Transits, Rise & Set
    const mUpperInit = 12 - cfg.lon / 15 + baseEp.EOTm3;
    const mUpperRes = window.iterateEvent(cfg, cfg.baseHourUT, mUpperInit, 12, 2, 'transit', 0, true);
    const epMU = mUpperRes.ephem || baseEp;
    const mmg1 = `قمر غائیت ارتفاع\nDate:${cfg.day}/${cfg.month}/${cfg.year}\n${mUpperRes.log}`;

    const mLower1Res = window.iterateEvent(cfg, mUpperRes.hrUT, 0 - cfg.lon / 15 + epMU.EOTm3, 0, 2, 'transit', 0, true);
    const mmg2 = `\nقمر غائیت انحطاط\nDate:${cfg.day}/${cfg.month}/${cfg.year}\n${mLower1Res.log}`;

    const mLower2Res = window.iterateEvent(cfg, mUpperRes.hrUT, 24 - cfg.lon / 15 + epMU.EOTm3, 24, 2, 'transit', 0, true);
    const epML2 = mLower2Res.ephem || epMU;
    const mmg3 = `\nقمر غائیت انحطاط اگلی\nDate:${cfg.day}/${cfg.month}/${cfg.year}\n${mLower2Res.log}`;

    function solveMoonHorizon(evType, title) {
      let refEp = epMU;
      let refUT = mUpperRes.hrUT;
      let zen = 90 + cfg.ref90 + refEp.SDmoon / 3600 - refEp.HPmoon / 3600;
      let log = `${title}\nDate:${cfg.day}/${cfg.month}/${cfg.year} Time:${window.formatLogDMS(refUT + cfg.st)}\nZ=${window.formatLogDMS(zen)}\n`;

      if (Math.abs(cfg.lat - refEp.DECmoon) > zen) {
        return { hrST: NaN, ephem: refEp, log: log + 'Continuous Moon Set\n' };
      }
      if (Math.abs(cfg.lat + refEp.DECmoon) > 180 - zen) {
        refEp = epML2;
        refUT = mLower2Res.hrUT;
        zen = 90 + cfg.ref90 + refEp.SDmoon / 3600 - refEp.HPmoon / 3600;
        if (Math.abs(cfg.lat + refEp.DECmoon) > 180 - zen) {
          return { hrST: NaN, ephem: refEp, log: log + 'Continuous Moon Rise\n' };
        }
      }
      const side = evType === 'rise' ? -1 : 1;
      const init = window.prayerHourAngle(zen, refEp.EOTm3, refEp.DECmoon, side, cfg.lat, cfg.lon);
      if (!Number.isFinite(init)) return { hrST: NaN, ephem: refEp, log: log + 'not possible\n' };
      const res = window.iterateEvent(cfg, refUT, init, 12, 2, evType, 0, true);
      return { hrST: res.hrST, ephem: res.ephem || refEp, log: log + res.log };
    }

    const msetRes  = solveMoonHorizon('set', 'غروبِ قمر');
    const mriseRes = solveMoonHorizon('rise', 'طلوعِ قمر');
    const dirm2 = (Number.isFinite(mriseRes.hrST) && mriseRes.ephem)
      ? window.azimuthBetween(mriseRes.ephem.DECmoon, mriseRes.ephem.GHAmoon, cfg.lat, cfg.lon, -1)
      : NaN;
    const dirmSet = (Number.isFinite(msetRes.hrST) && msetRes.ephem)
      ? window.azimuthBetween(msetRes.ephem.DECmoon, msetRes.ephem.GHAmoon, cfg.lat, cfg.lon, -1)
      : NaN;
    const fset = msetRes.hrST - ssetRes.hrST;

    // 6. Qibla & Landmarks
    const allPlaces = [...(window.FIXED_PLACES || []), { key: 'p', lat: cfg.arzm, lon: cfg.toolm }];
    const qiblaDirs = {};
    for (const pl of allPlaces) {
      const dir = window.azimuthBetween(pl.lat, pl.lon, cfg.lat, cfg.lon, 1);
      const dst = window.distanceBetween(pl.lat, pl.lon, cfg.lat, cfg.lon, 1);
      qiblaDirs[pl.key] = dir;
      setOutVal(pl.key + 'ds', dst);
      setOutVal(pl.key + 'dir1s', fmtTm(window.solveDirectionTime(cfg, dir, 1, 1)));
      setOutVal(pl.key + 'dir2s', fmtTm(window.solveDirectionTime(cfg, dir, -1, 1)));
      setOutVal(pl.key + 'dir3s', fmtTm(window.solveDirectionTime(cfg, dir - 90, 1, 1)));
      setOutVal(pl.key + 'dir4s', fmtTm(window.solveDirectionTime(cfg, dir - 90, -1, 1)));
      setOutVal(pl.key + 'dir1m', fmtTm(window.solveDirectionTime(cfg, dir, 1, 2)));
      setOutVal(pl.key + 'dir2m', fmtTm(window.solveDirectionTime(cfg, dir, -1, 2)));
      setOutVal(pl.key + 'dir3m', fmtTm(window.solveDirectionTime(cfg, dir - 90, 1, 2)));
      setOutVal(pl.key + 'dir4m', fmtTm(window.solveDirectionTime(cfg, dir - 90, -1, 2)));
    }
    qiblaDirs.d = cfg.ddir;
    setOutVal('ddir1s', fmtTm(window.solveDirectionTime(cfg, cfg.ddir, 1, 1)));
    setOutVal('ddir2s', fmtTm(window.solveDirectionTime(cfg, cfg.ddir, -1, 1)));
    setOutVal('ddir3s', fmtTm(window.solveDirectionTime(cfg, cfg.ddir - 90, 1, 1)));
    setOutVal('ddir4s', fmtTm(window.solveDirectionTime(cfg, cfg.ddir - 90, -1, 1)));
    setOutVal('ddir1m', fmtTm(window.solveDirectionTime(cfg, cfg.ddir, 1, 2)));
    setOutVal('ddir2m', fmtTm(window.solveDirectionTime(cfg, cfg.ddir, -1, 2)));
    setOutVal('ddir3m', fmtTm(window.solveDirectionTime(cfg, cfg.ddir - 90, 1, 2)));
    setOutVal('ddir4m', fmtTm(window.solveDirectionTime(cfg, cfg.ddir - 90, -1, 2)));

    // 7. Star
    const stUpRes = window.iterateEvent(cfg, cfg.baseHourUT, 12 - cfg.lon / 15 + baseEp.seot, 12, 3, 'transit', 0);
    const epSt = stUpRes.ephem || baseEp;
    const zenSt = 90 + cfg.ref90;
    const stRiseInit = window.prayerHourAngle(zenSt, epSt.seot, cfg.starDec, -1, cfg.lat, cfg.lon);
    const stRiseRes  = Number.isFinite(stRiseInit) ? window.iterateEvent(cfg, stUpRes.hrUT, stRiseInit, 12, 3, 'rise', 0) : { hrST: NaN };
    const stSetInit  = window.prayerHourAngle(zenSt, epSt.seot, cfg.starDec, 1, cfg.lat, cfg.lon);
    const stSetRes   = Number.isFinite(stSetInit) ? window.iterateEvent(cfg, stUpRes.hrUT, stSetInit, 12, 3, 'set_star', 0) : { hrST: NaN };
    const stLow1Res  = window.iterateEvent(cfg, cfg.baseHourUT, 0 - cfg.lon / 15 + baseEp.seot, 0, 3, 'transit', 0);
    const stLow2Res  = window.iterateEvent(cfg, cfg.baseHourUT, 24 - cfg.lon / 15 + baseEp.seot, 24, 3, 'transit', 0);
    const dtst = Math.abs(stLow2Res.hrST - stLow1Res.hrST);

    // 8. Next New Moon & Solar Zodiac Ingresses
    const nmInfo = window.computeNextNewMoon(cfg);
    CACHED_NEW_MOON = nmInfo.text;
    let nextDeg1 = Math.ceil(nmInfo.startSunLon / 30) * 30;
    if (nextDeg1 >= 360) nextDeg1 = 0;
    const nextDeg2 = (nextDeg1 + 30) % 360;
    const ingressLog = window.computeSolarIngress(cfg, nextDeg1) + '\n' + window.computeSolarIngress(cfg, nextDeg2);

    // 9. Populate Prayers, Crescent & Star Fields
    const ymd0 = formatDateUr(cfg.year, cfg.month, cfg.day - 1) + ' گزشتہ دن';
    const ymd  = formatDateUr(cfg.year, cfg.month, cfg.day);
    const ymd1 = formatDateUr(cfg.year, cfg.month, cfg.day + 1) + ' اگلا دن';

    const mriseText   = fmtTm(mriseRes.hrST, 'طلوعِ قمر ناممکن');
    const msetText    = fmtTm(msetRes.hrST,  'غروبِ قمر ناممکن');
    const dirmSetText = Number.isFinite(dirmSet) ? window.formatLogDMS(dirmSet) : 'غروبِ قمر ناممکن';
    const fsetText    = Number.isFinite(fset) ? window.formatLogDMS(fset) : 'نہ ممکن';

    setOutVal('ymd0', ymd0);
    setOutVal('zawal0', fmtTm(zawal0Res.hrST));
    setOutVal('sset0', fmtTm(sset0Res.hrST));
    setOutVal('ymd', ymd);
    setOutVal('ymd2', ymd);
    setOutVal('midn', fmtTm(mid1Res.hrST));
    setOutVal('shari', fmtTm(sehriToday));
    setOutVal('fajar', fmtTm(fajrRes.hrST));
    setOutVal('srise', fmtTm(sriseRes.hrST));
    setOutVal('midd', fmtTm(dahq));
    setOutVal('zawal', fmtTm(zawalRes.hrST));
    setOutVal('asrs', fmtTm(asrSRes.hrST));
    setOutVal('asrs1', fmtTm(asrSApprox));
    setOutVal('asrh', fmtTm(asrHRes.hrST));
    setOutVal('asrh1', fmtTm(asrHApprox));
    setOutVal('sset', fmtTm(ssetRes.hrST));
    setOutVal('ishas', fmtTm(ishaSRes.hrST));
    setOutVal('ishah', fmtTm(ishaHRes.hrST));
    setOutVal('ymd1', ymd1);
    setOutVal('midn2', fmtTm(mid2Res.hrST));
    setOutVal('shari1', fmtTm(sehriTom));
    setOutVal('fajar2', fmtTm(fajr2Res.hrST));
    setOutVal('zawal2', fmtTm(zawal2Res.hrST));

    setOutVal('ymdm', `${ymd}; Lat:${cfg.lat}; Lon:${cfg.lon}; ST:${cfg.st}`);
    setOutVal('tmoon', fmtTm(mLower1Res.hrST));
    setOutVal('mrise', mriseText);
    setOutVal('fmoon', fmtTm(mUpperRes.hrST));
    setOutVal('mset', msetText);
    setOutVal('ssetm', fmtTm(ssetRes.hrST));
    setOutVal('millum', millum);

    setOutVal('fst', fmtTm(stUpRes.hrST));
    setOutVal('tst', fmtTm(stLow1Res.hrST));
    setOutVal('rises', fmtTm(stRiseRes.hrST));
    setOutVal('sets', fmtTm(stSetRes.hrST));

    LAST_DAILY_ANGLES = {
      dirs, dirm, posStr, mppas, fset, emoons, LDists: epSS.LDist, dirm2, dtst, qiblaDirs
    };
    applyDailyAngleFormats();

    const msgEl = document.getElementById('message');
    if (msgEl) {
      msgEl.value =
        `${ingressLog}\n\n` +
        `${ymd}; Lat:${cfg.lat}; Lon:${cfg.lon}; ST:${cfg.st}\n` +
        `مغرب: ${fmtTm(ssetRes.hrST)} | طلوعِ قمر: ${mriseText} | غروبِ قمر: ${msetText}\n` +
        `بہ وقتِ غروب شمس:\n` +
        `سمت شمس: ${window.formatLogDMS(dirs)} | سمت قمر: ${window.formatLogDMS(dirm)} | فرق سمت: ${posStr}\n` +
        `فصل غروبین: ${fsetText} | حقیقی ارتفاع قمر: ${window.formatLogDMS(emoons)} | فصل نیرین: ${window.formatLogDMS(epSS.LDist)}\n` +
        `چمک: ${millum} | زاویہ ہلال قمر: ${window.formatLogDMS(mppas)} | سمتِ غروب قمر: ${dirmSetText}\n` +
        `چاند دورانیہ: ${window.formatLogDMS(Math.abs(mLower1Res.hrST - mLower2Res.hrST))}\n` +
        `${CACHED_NEW_MOON}\n\n` +
        `${mmg1}${mmg2}${mmg3}\n${mriseRes.log}\n${msetRes.log}`;
    }
  }

  function applyDailyAngleFormats() {
    if (!LAST_DAILY_ANGLES) return;
    const a = LAST_DAILY_ANGLES;
    setOutVal('dirs', fmtAng(a.dirs));
    setOutVal('dirm', fmtAng(a.dirm));
    setOutVal('dirp', a.posStr + fmtAng(a.mppas));
    setOutVal('fset', fmtTm(a.fset));
    setOutVal('emoons', fmtAng(a.emoons));
    setOutVal('LDists', fmtAng(a.LDists));
    setOutVal('dirm2', fmtAng(a.dirm2, 2, 'طلوعِ قمر ناممکن'));
    setOutVal('dtst', fmtTm(a.dtst));
    Object.keys(a.qiblaDirs).forEach((k) => {
      setOutVal(k + 'dir', fmtAng(a.qiblaDirs[k]));
    });
    if (typeof window.renderQiblaMirrorCard === 'function') {
      window.renderQiblaMirrorCard();
    } else if (window.AlmanacPages?.qibla?.refresh) {
      window.AlmanacPages.qibla.refresh();
    }
  }

  /* ============================================================================
     4. LIVE EPHEMERIS OUTPUT (Sun, Moon, Aries, Polaris, Misc, EOT Log)
     ============================================================================ */
  function updateLiveOutput() {
    stopLiveTimer();

    const cfg = APP_CFG;
    const f = document.InForm;
    const auto = isAutoMode();
    const modalOpen = document.getElementById('dateModal')?.classList.contains('open') ||
                      document.getElementById('timeModal')?.classList.contains('open');

    const now = new Date();
    let y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
    let hrUT = (now.getHours() - cfg.st) + now.getMinutes() / 60 + (now.getSeconds() + now.getMilliseconds() / 1000) / 3600;

    if (auto) {
      if (!modalOpen && f) {
        if (f.year) f.year.value = y;
        if (f.month) f.month.value = pad2(m);
        if (f.day) f.day.value = pad2(d);
        if (f.hour) f.hour.value = pad2(now.getHours());
        if (f.minute) f.minute.value = pad2(now.getMinutes());
        if (f.second) f.second.value = (now.getSeconds() + now.getMilliseconds() / 1000).toFixed(3).padStart(6, '0');
        syncAdjustedTopReadout();
      }
    } else {
      y = cfg.year; m = cfg.month; d = cfg.day;
      hrUT = cfg.dayFraction2;
      syncAdjustedTopReadout();
    }

    const ep = window.computeEphemeris(y, m, d, hrUT, 0, 0, cfg.deltaT, cfg.starRA);
    const epPrev = window.computeEphemeris(y, m, d, hrUT - 1, 0, 0, cfg.deltaT, cfg.starRA);

    LAST_LIVE_STATE = {
      y, m, d, hrUT, st: cfg.st, starRA: cfg.starRA, ep, epPrev,
      dirsun:  window.azimuthBetween(ep.DECsun, ep.GHAsun, cfg.lat, cfg.lon, -1),
      dirmoon: window.azimuthBetween(ep.DECmoon, ep.GHAmoon, cfg.lat, cfg.lon, -1),
      dirst:   window.azimuthBetween(cfg.starDec, ep.sGHA, cfg.lat, cfg.lon, -1),
      esun:    window.altitudeOf(ep.DECsun, ep.GHAsun, cfg.lat, cfg.lon, -1),
      emoon:   window.altitudeOf(ep.DECmoon, ep.GHAmoon, cfg.lat, cfg.lon, -1),
      estar:   window.altitudeOf(cfg.starDec, ep.sGHA, cfg.lat, cfg.lon, -1),
      tdists:  window.distanceBetween(ep.DECsun, ep.GHAsun, cfg.lat, cfg.lon, -1),
      tdistm:  window.distanceBetween(ep.DECmoon, ep.GHAmoon, cfg.lat, cfg.lon, -1)
    };
    LAST_LIVE_STATE.mppa = window.azimuthBetween(
      LAST_LIVE_STATE.esun, LAST_LIVE_STATE.dirsun, LAST_LIVE_STATE.emoon, LAST_LIVE_STATE.dirmoon, 1
    );

    renderLiveFields();

    if (auto) {
      LIVE_TIMER = setTimeout(updateLiveOutput, 250);
    }
  }

  function renderLiveFields() {
    if (!LAST_LIVE_STATE) return;
    const { y, m, d, hrUT, st, starRA, ep, epPrev, dirsun, dirmoon, dirst, esun, emoon, estar, mppa, tdists, tdistm } = LAST_LIVE_STATE;

    const sdis  = Math.round(ep.R * window.AU_KM * 1000) / 1000;
    const sdis1 = Math.round(epPrev.R * window.AU_KM * 1000) / 1000;

    const eSign = ep.EOTmin < 0 ? '+' : '-';
    const eAbs = Math.abs(ep.EOTmin);
    const eMin = Math.floor(eAbs);
    const eSec = Math.round(60000 * (eAbs - eMin)) / 1000;
    const eSecStr = (eSec - Math.floor(eSec) === 0) ? eSec + '.0' : String(eSec);
    const eotStr = eMin === 0 ? `${eSign} ${eSecStr}s` : `${eSign}0°${eMin}’${eSecStr}”`;

    const tmdt = `${formatDateUr(y, m, d)} ${fmtTm(hrUT + st)}`;
    setOutVal('tmdt', tmdt);

    // Sun
    setOutVal('SunGHA', fmtAng(ep.GHAsun, 3));
    setOutVal('SunSHA', fmtAng(ep.SHAsun, 3));
    setOutVal('SunDEC', fmtAng(ep.DECsun, 2));
    setOutVal('EOT', eotStr);
    setOutVal('EOTc', fmtTm(ep.EOTs) + trendLabel(ep.EOTs, epPrev.EOTs));
    setOutVal('Ls', fmtAng(ep.lambdaSun, 3));
    if (typeof window.setBurjBadge === 'function') window.setBurjBadge('burj-Ls', zodiacNameOnly(ep.lambdaSun));
    setOutVal('SunSD', fmtAng(ep.SDsun / 3600));
    setOutVal('SunHP', fmtAng(ep.HPsun / 3600));
    setOutVal('dirsun', fmtAng(dirsun, 3));
    setOutVal('esun', fmtAng(esun));
    setOutVal('ars', fmtTm(ep.ars));
    setOutVal('sea', fmtAng(ep.eps));
    setOutVal('R', `${sdis} km ${speedLabel(sdis1, sdis)}`);
    setOutVal('tdists', tdists);

    // Moon
    setOutVal('nm', CACHED_NEW_MOON);
    setOutVal('MoonGHA', fmtAng(ep.GHAmoon, 3));
    setOutVal('MoonSHA', fmtAng(ep.SHAmoon, 3));
    setOutVal('MoonDEC', fmtAng(ep.DECmoon, 2));
    setOutVal('Moonillum', ep.quarter + ep.illumPct + '%');
    setOutVal('Lm', fmtAng(ep.lambdaMapp, 3));
    if (typeof window.setBurjBadge === 'function') window.setBurjBadge('burj-Lm', zodiacNameOnly(ep.lambdaMapp));
    setOutVal('MoonSD', fmtAng(ep.SDmoon / 3600));
    setOutVal('MoonHP', fmtAng(ep.HPmoon / 3600));
    setOutVal('dirmoon', fmtAng(dirmoon, 3));
    setOutVal('emoon', fmtAng(emoon));
    setOutVal('arm', fmtTm(ep.arm));
    setOutVal('mtqwm', fmtAng(ep.RAmoon, 3));
    setOutVal('mea', fmtAng(ep.betaM));
    setOutVal('dEM', `${Math.round(ep.dEM * 1000) / 1000} km ${speedLabel(epPrev.dEM, ep.dEM)}`);
    setOutVal('EOTm3', fmtTm(ep.EOTm3) + trendLabel(ep.EOTm3, epPrev.EOTm3));
    setOutVal('EOTm4', fmtTm(ep.EOTm4));
    setOutVal('tdistm', tdistm);
    setOutVal('mppa', fmtAng(mppa, 3));

    // Aries & Star
    setOutVal('Aries', fmtAng(ep.GHAAtrue, 3));
    setOutVal('tqwm', fmtAng(ep.RAsun, 3));
    setOutVal('teot', fmtTm(ep.teot) + trendLabel(ep.teot, epPrev.teot));
    setOutVal('sGHA', fmtAng(ep.sGHA, 3));
    setOutVal('seot', fmtTm(ep.seot) + trendLabel(ep.seot, epPrev.seot));
    setOutVal('dirst', fmtAng(dirst, 3));
    setOutVal('estar', fmtAng(estar));

    // Polaris
    setOutVal('PolarisGHA', fmtAng(ep.GHApol, 3));
    setOutVal('PolarisSHA', fmtAng(ep.SHApol, 3));
    setOutVal('PolarisDEC', fmtAng(ep.DECpol, 2));

    // Misc
    setOutVal('SidTapp', ep.SidTa);
    setOutVal('SidTmean', ep.SidTm);
    setOutVal('EoEquin', ep.EoEout.trim());
    setOutVal('dpsi', `${Math.round(3600000 * ep.delta_psi) / 1000}″`);
    setOutVal('deps', `${Math.round(3600000 * ep.delta_eps) / 1000}″`);
    setOutVal('obliq', fmtAng(ep.eps0, 2));
    setOutVal('trueobliq', fmtAng(ep.eps, 2));
    setOutVal('JulianDay', String(Math.round(1e6 * ep.JD) / 1e6));
    setOutVal('JulianEphemDay', String(Math.round(1e6 * ep.JDE) / 1e6));
    setOutVal('LunarDist', fmtAng(ep.LDist, 3));
    setOutVal('DayOfWeek', ep.DoW.trim());

    // EOT Log
    const eotdEl = document.getElementById('eotd');
    if (eotdEl) {
      const hDay = ep.dayFraction * 24;
      eotdEl.value =
        `${tmdt}\n\nEOT SUN\n${window.formatEotStep(hDay, ep.GHAsun, st)}\n\n` +
        `EOT MOON\n${window.formatEotStep(hDay, ep.GHAmoon, st)}\n\n` +
        `EOT Aries\n${window.formatEotStep(hDay, ep.GHAAtrue, st)}\n\n` +
        `EOT Star (RA: ${fmtTm(starRA)})\n${window.formatEotStep(hDay, ep.sGHA, st)}`;
    }
  }

  /* ============================================================================
     5. ANNUAL TABLES, MAIN & SOLVE BUTTON HANDLER
     ============================================================================ */
  function stepYear(delta) {
    const el = document.getElementById('year41');
    if (!el) return;
    el.value = Math.trunc(readDec(el, new Date().getFullYear())) + delta;
    gen();
  }

  function gen() {
    if (typeof window.generateAnnualTables !== 'function') return;
    const yrEl = document.getElementById('year41');
    const yr = Math.trunc(readDec(yrEl, new Date().getFullYear()));
    const st = readDec(document.InForm?.st1, 5, { kind: 'time' });
    const deltaT = getDeltaTForDate(yr, 7, 1);

    const out = window.generateAnnualTables(yr, st, deltaT);
    const tzEl = document.getElementById('annualTzNote');
    const phEl = document.getElementById('annualPhases');
    const rsEl = document.getElementById('annualResults');
    if (tzEl) tzEl.textContent = out.tzNote;
    if (phEl) phEl.value = out.phasesText;
    if (rsEl) rsEl.value = out.resultsText;
  }

  function Main(opts = {}) {
    if (typeof window.computeEphemeris !== 'function') {
      return opts.returnDetail ? { ok: false, wasAdjusted: false } : false;
    }
    const cfg = readInputs(opts);
    if (!cfg) {
      return opts.returnDetail ? { ok: false, wasAdjusted: false } : false;
    }
    APP_CFG = cfg;
    runDailyCalculations(APP_CFG);
    updateLiveOutput();
    return opts.returnDetail ? { ok: true, wasAdjusted: Boolean(cfg._wasAdjusted) } : true;
  }

  function runSolveFromButton() {
    stopLiveTimer();

    // مینول موڈ میں اگر تاریخ، وقت یا ΔT خالی ہو تو خودکار بھر دیں
    if (!isAutoMode()) {
      const f = document.InForm || {};
      const dateEmpty = !(f.year?.value.trim() || f.month?.value.trim() || f.day?.value.trim());
      const timeEmpty = !(f.hour?.value.trim() || f.minute?.value.trim() || f.second?.value.trim());

      if (dateEmpty && typeof window.fillTodayOnly === 'function') {
        window.fillTodayOnly();
      }
      if (timeEmpty && typeof window.fillNowTimeOnly === 'function') {
        window.fillNowTimeOnly();
      }
      const stMod = window.AlmanacPages && window.AlmanacPages.settings;
      if (stMod && typeof stMod.fillEmptyDeltaOnSolve === 'function') {
        stMod.fillEmptyDeltaOnSolve();
      }
    }

    const res = Main({ notifyOnAdjust: true, rejectOnInvalid: true, returnDetail: true });
    if (!res || !res.ok) return;
    syncAdjustedTopReadout();
    if (window.currentAppPage === 'annual') gen();
    if (!res.wasAdjusted && typeof window.showYellowToast === 'function') {
      window.showYellowToast('حساب مکمل ہو گیا');
    }
  }

  /* ============================================================================
     6. EVENT LISTENERS & BOOTSTRAP
     ============================================================================ */
  window.addEventListener('almanac:solve', runSolveFromButton);

  window.addEventListener('almanac:refresh', () => {
    stopLiveTimer();
    Main();
    if (window.currentAppPage === 'annual') gen();
  });

  window.addEventListener('almanac:modechange', () => {
    stopLiveTimer();
    Main();
  });

  window.addEventListener('almanac:datetimechange', () => {
    stopLiveTimer();
    syncAdjustedTopReadout();
    Main({ notifyOnAdjust: false, rejectOnInvalid: true });
  });

  window.addEventListener('almanac:formatchange', () => {
    applyDailyAngleFormats();
    renderLiveFields();
  });

  window.addEventListener('almanac:iers-ready', () => {
    Main();
    gen();
  });

  window.addEventListener('almanac:clearpage', (e) => {
    if (isAutoMode()) return; // آٹو موڈ میں صفحہ صاف نہیں ہوگا
    const pageKey = (e.detail && e.detail.page) || window.currentAppPage;
    if (!pageKey || pageKey === 'settings' || pageKey === 'info') return;
    if (['sun', 'moon', 'aries', 'polaris', 'misc', 'eot'].includes(pageKey)) {
      stopLiveTimer();
    }
    const container = document.getElementById('page-' + pageKey);
    if (container && typeof window.clearContainerInputs === 'function') {
      window.clearContainerInputs(container);
    }
    if (pageKey === 'qibla') {
      if (typeof window.renderQiblaMirrorCard === 'function') window.renderQiblaMirrorCard();
      else if (window.AlmanacPages?.qibla?.refresh) window.AlmanacPages.qibla.refresh();
    }
  });

  window.addEventListener('almanac:clearall', () => {
    if (isAutoMode()) return; // آٹو موڈ میں صفحات صاف نہیں ہوں گے
    stopLiveTimer();
    document.querySelectorAll('.celestial-page:not(#page-settings):not(#page-info)').forEach((el) => {
      if (typeof window.clearContainerInputs === 'function') window.clearContainerInputs(el);
    });
    if (typeof window.renderQiblaMirrorCard === 'function') window.renderQiblaMirrorCard();
    else if (window.AlmanacPages?.qibla?.refresh) window.AlmanacPages.qibla.refresh();
  });

  window.syncTopReadout = syncAdjustedTopReadout;
  window.Main = Main;
  window.gen = gen;
  window.stepYear = stepYear;
  window.applyDailyAngleFormats = applyDailyAngleFormats;
  window.renderLiveFields = renderLiveFields;
  window.stopLiveTimer = stopLiveTimer;

  function bootRunner() {
    setTimeout(() => {
      syncAdjustedTopReadout();
      Main();
      gen();
    }, 30);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootRunner);
  } else {
    bootRunner();
  }
})();
