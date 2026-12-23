/**
 * js/core/solvers.js
 * تکراری فلکیاتی سالورز (Iterative Solvers)
 * - اوقاتِ نماز، طلوع و غروب (شمس، قمر، ستارہ)، عصرِ تحقیقی و تقریبی
 * - سمتِ قبلہ و دیگر مقامات کے اوقاتِ شمس و قمر
 * - اگلا نیا چاند (دو مرحلہ نیوٹن سالور مع تازہ ΔT)، تحویلِ بروج اور سالانہ جدول
 * - constants.js اور ephemeris.js کے بعد لوڈ ہونا ضروری ہے
 */
(function () {
  'use strict';

  const C = window.AlmanacConstants || window;
  const E = window.AlmanacEphemeris || window;

  const { RTD, MONTHS_EN } = C;
  const {
    sind, cosd, tand, wrapSigned360, angleDiff, wrap24,
    refractionTrue, refractionApp, prayerHourAngle,
    computeEphemeris, jdToDate, jdToHMS,
    calcMoonApsis, calcTruePhase, nearestPhaseTag
  } = E;

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function pad3(n) {
    return n < 10 ? "00" + n : (n < 100 ? "0" + n : String(n));
  }

  // لاگ کے لیے معیاری DMS فارمیٹ (اصل فائل کے عین مطابق)
  function formatLogDMS(x, padDeg = 2, sepMin = "’", sepSec = "”") {
    if (!Number.isFinite(x)) return "نہ ممکن";
    const sign = x < 0 ? "-" : "";
    const val = Math.abs(x);
    let deg = Math.floor(val);
    let min = Math.floor(60 * (val - deg));
    let sec = Math.round(3600000 * (val - deg - min / 60)) / 1000;
    if (sec >= 60) { sec = 0; min += 1; }
    if (min >= 60) { min = 0; deg += 1; }
    const dStr = padDeg === 3 ? pad3(deg) : pad2(deg);
    const sStr = sec < 10 ? "0" + sec : String(sec);
    return `${sign}${dStr}°${pad2(min)}${sepMin}${sStr}${sepSec}`;
  }

  // اوقاتِ نماز و واقعات کے لیے وقت کی فارمیٹنگ (T = اگلا دن، Y = گزشتہ دن)
  function formatEventTime(x) {
    if (!Number.isFinite(x)) return "نہ ممکن";
    let prefix = "";
    let val = x;
    if (val >= 24) { val -= 24; prefix = "T "; }
    else if (val < 0) { val += 24; prefix = "Y "; }
    val = Math.abs(val);

    if (typeof window.formatTime === 'function') {
      return prefix + window.formatTime(val, 3);
    }

    let h = Math.floor(val);
    let m = Math.floor(60 * (val - h));
    let s = Math.round(3600000 * (val - h - m / 60)) / 1000;
    if (s >= 60) { s = 0; m += 1; }
    if (m >= 60) { m = 0; h += 1; }
    const sStr = s < 10 ? "0" + s.toFixed(3) : s.toFixed(3);
    return `${prefix}${pad2(h)}:${pad2(m)}:${sStr}`;
  }

  // جولین ڈے سے محفوظ تاریخ فارمیٹ (تاریخی و قبلِ مسیح سالوں میں بھی درست)
  function formatDateFromJD(jdLocal) {
    const [y, m, d] = jdToDate(jdLocal);
    if (y >= 100 && y <= 9999) {
      return new Date(y, m - 1, d).toLocaleDateString("ur-US");
    }
    return `${pad2(d)}/${pad2(m)}/${y}`;
  }

  // آدھی رات (23:59:59.9996) کی راؤنڈنگ پر تاریخ اور وقت کو محفوظ طریقے سے الگ کرنا
  function splitLocalDaysForDisplay(jd0h, localDays) {
    let wholeDays = Math.floor(localDays);
    let fracHrs = (localDays - wholeDays) * 24;
    if (Math.round(fracHrs * 3600000) >= 86400000) {
      wholeDays += 1;
      fracHrs = 0;
    }
    return {
      dateStr: formatDateFromJD(jd0h + wholeDays + 0.5),
      timeStr: formatEventTime(fracHrs)
    };
  }

  /* ============================================================================
     1. EOT STEP FORMATTER & GENERIC ITERATIVE EVENT SOLVER
     ============================================================================ */
  function formatEotStep(hUT, gha, st) {
    const vs = wrapSigned360(hUT * 15);
    const diffRaw = vs - gha;
    let expr = `(${formatLogDMS(vs)}-${formatLogDMS(gha)})/15`;
    if (diffRaw < -180) expr = `VS-GHA<-180 so, (360+${formatLogDMS(vs)}-${formatLogDMS(gha)})/15`;
    else if (diffRaw > 180) expr = `VS-GHA>180 so, (${formatLogDMS(vs)}-${formatLogDMS(gha)}-360)/15`;
    const e = angleDiff(gha, vs) / 15;
    const c = e < 0 ? e + 12 : e - 12;
    const note = e < 0 ? " Result<0 so, +12" : " Result>=0 so, -12";
    const signStr = e < 0 ? "+12 =" : "-12 =";
    return `ST:${formatLogDMS(st + hUT)} GMT:${formatLogDMS(hUT)} GHA:${formatLogDMS(gha)} VS:${formatLogDMS(vs)}\n` +
           `${expr} =${formatLogDMS(e)}${note}\nEOT: ${formatLogDMS(e)}${signStr}${formatLogDMS(c)}`;
  }

  // Generic iterative solver for rise/set/transit/prayer times
  function iterateEvent(cfg, prevH, initH, targetVal, bodyType, eventType, dayOffset, logSteps = false) {
    const tolHrs = cfg.tolSec / 3600;
    let a = prevH;
    let b = initH;
    let log = "";
    let ephem = null;
    let iter = 0;

    while (Math.abs(a - b) > tolHrs && iter < 90 && Number.isFinite(b)) {
      ephem = computeEphemeris(cfg.year, cfg.month, cfg.day + dayOffset, b, 0, 0, cfg.deltaT, cfg.starRA);
      let sd = 0, hp = 0, dec = 0, eot = 0, hfac = 0, ghaLog = ephem.GHAmoon;

      if (bodyType === 1) { // Sun
        sd = ephem.SDsun; hp = ephem.HPsun; dec = ephem.DECsun; eot = ephem.EOTs; hfac = 1; ghaLog = ephem.GHAsun;
      } else if (bodyType === 2) { // Moon
        sd = ephem.SDmoon; hp = ephem.HPmoon; dec = ephem.DECmoon; eot = ephem.EOTm3; hfac = 0; ghaLog = ephem.GHAmoon;
      } else { // Star
        dec = cfg.starDec; eot = ephem.seot; ghaLog = ephem.sGHA;
      }

      a = b;
      if (eventType === "fajr") {
        b = prayerHourAngle(108, eot, dec, -1, cfg.lat, cfg.lon);
      } else if (eventType === "isha_s") {
        b = prayerHourAngle(102, eot, dec, 1, cfg.lat, cfg.lon);
      } else if (eventType === "isha_h") {
        b = prayerHourAngle(108, eot, dec, 1, cfg.lat, cfg.lon);
      } else if (eventType === "rise") {
        const zen = 90 + cfg.ref90 + sd / 3600 - hp / 3600 + hfac * cfg.dip;
        b = prayerHourAngle(zen, eot, dec, -1, cfg.lat, cfg.lon);
        if (logSteps) {
          log += `\n${formatEotStep(a, ghaLog, cfg.st)}\nRise: ${formatLogDMS(b + cfg.st)} (ΔT:${formatLogDMS(Math.abs(a - b))})\n`;
        }
      } else if (eventType === "set") {
        const zen = 90 + cfg.ref90 + sd / 3600 - hp / 3600 + hfac * cfg.dip;
        b = prayerHourAngle(zen, eot, dec, 1, cfg.lat, cfg.lon);
        if (logSteps) {
          log += `\n${formatEotStep(a, ghaLog, cfg.st)}\nSet: ${formatLogDMS(b + cfg.st)} (ΔT:${formatLogDMS(Math.abs(a - b))})\n`;
        }
      } else if (eventType === "set_star") {
        const zen = 90 + cfg.ref90;
        b = prayerHourAngle(zen, eot, dec, 1, cfg.lat, cfg.lon);
      } else if (eventType === "transit") {
        b = targetVal - cfg.lon / 15 + eot;
        if (logSteps) {
          log += `\n${formatEotStep(a, ghaLog, cfg.st)}\nTransit(${targetVal}): ${formatLogDMS(b + cfg.st)} (ΔT:${formatLogDMS(Math.abs(a - b))})\n`;
        }
      } else if (eventType === "asr") {
        const refA = refractionApp(cfg.tempC, cfg.mbar, targetVal);
        const zAsr = refA + targetVal + sd / 3600;
        b = prayerHourAngle(zAsr, eot, dec, 1, cfg.lat, cfg.lon);
      }
      iter++;
    }

    if (logSteps) {
      log += `${formatEventTime(b + cfg.st)}\nچونکہ وقت کا فرق ${cfg.tolSec} سیکنڈز سے زیادہ نہیں، اس لئے مزید حل کرنے کی ضرورت نہیں\n`;
    }
    return { hrUT: b, hrST: b + cfg.st, ephem, log };
  }

  /* ============================================================================
     2. APPROXIMATE ASR & DIRECTION TIME SOLVERS
     ============================================================================ */
  function computeApproxAsr(cfg, initEphem, factor) {
    let ep = initEphem;
    let hr = cfg.baseHourUT;
    for (let i = 0; i < 3; i++) {
      const sd = ep.SDsun / 3600;
      const foq = Math.abs(cfg.lat - ep.DECsun);
      const sdUsed = foq < sd ? 0 : sd;
      const foqH = foq - sdUsed;
      const foqM = foqH - refractionTrue(cfg.tempC, cfg.mbar, foqH);
      const asrZ1 = Math.atan(tand(foqM) + factor) * RTD;
      const asrZ2 = refractionApp(cfg.tempC, cfg.mbar, asrZ1) + asrZ1 + sd;
      hr = prayerHourAngle(asrZ2, ep.EOTs, ep.DECsun, 1, cfg.lat, cfg.lon);
      if (i < 2 && Number.isFinite(hr)) {
        ep = computeEphemeris(cfg.year, cfg.month, cfg.day, hr, 0, 0, cfg.deltaT, cfg.starRA);
      }
    }
    return hr + cfg.st;
  }

  function solveDirectionTime(cfg, dirDeg, rootSign, bodyType) {
    const d = dirDeg <= 180 ? dirDeg - 90 : dirDeg - 270;
    const tol = 0.999 / 3600;
    let prev = cfg.baseHourUT + cfg.st;
    let curr = prev;
    let hrUT = cfg.baseHourUT;

    for (let i = 0; i < 6; i++) {
      const ep = computeEphemeris(cfg.year, cfg.month, cfg.day, hrUT, 0, 0, cfg.deltaT, cfg.starRA);
      const dec = bodyType === 1 ? ep.DECsun : ep.DECmoon;
      const eot = bodyType === 1 ? ep.EOTs : ep.EOTm3;
      const disc = Math.pow(tand(d), 2) + Math.pow(sind(cfg.lat), 2) - Math.pow(cosd(cfg.lat), 2) * Math.pow(tand(dec), 2);
      if (disc < 0) return NaN;
      curr = 12 + eot + cfg.st - cfg.lon / 15
           + 2 * Math.atan((cosd(dec) * (tand(d) + rootSign * Math.sqrt(disc))) / sind(cfg.lat + dec)) * RTD / 15;
      curr = wrap24(curr);
      if (Math.abs(curr - prev) <= tol) break;
      if (i === 5 && Math.abs(curr - prev) > 19) return NaN;
      prev = curr;
      hrUT = curr - cfg.st;
    }
    return curr;
  }

  /* ============================================================================
     3. NEXT NEW MOON & SOLAR ZODIAC INGRESS SOLVERS (دو مرحلہ نیوٹن سالور مع تازہ ΔT)
     ============================================================================ */
  function getDeltaTForJD(cfg, jdTarget) {
    const [ty, tm, td] = jdToDate(jdTarget);
    if (typeof cfg.getDeltaT === 'function') {
      const dt = cfg.getDeltaT(ty, tm, td);
      if (Number.isFinite(dt)) return dt;
    }
    const stMod = window.AlmanacPages && window.AlmanacPages.settings;
    if (stMod && typeof stMod.getEffectiveDeltaT === 'function') {
      const dt = stMod.getEffectiveDeltaT(ty, tm, td);
      if (Number.isFinite(dt)) return dt;
    }
    return cfg.deltaT;
  }

  function computeNextNewMoon(cfg) {
    const startEp = computeEphemeris(cfg.year, cfg.month, cfg.day, -cfg.st, 0, 0, cfg.deltaT, cfg.starRA);
    const jd0h = startEp.JD + cfg.st / 24;
    const tolDays = cfg.tolSec / 86400;

    // کسی بھی دن offset (UT 0h سے) پر signed فصلِ نیرین: (Moon - Sun) in (-180, +180]
    function evalElong(dayOffset) {
      const dtVal = getDeltaTForJD(cfg, jd0h + dayOffset);
      const ep = computeEphemeris(cfg.year, cfg.month, cfg.day + dayOffset, 0, 0, 0, dtVal, cfg.starRA);
      return angleDiff(ep.lambdaSun, ep.lambdaMapp);
    }

    function solveFromSeed(seedDays) {
      let t = seedDays;

      // مرحلہ 1: اوسط رفتار سے 1 گھنٹے (≈ 0.5°) کے اندر لانا
      for (let i = 0; i < 12; i++) {
        const f = evalElong(t);
        if (Math.abs(f) <= 0.5) break;
        const step = -f / 12.19;
        t += Math.max(-2, Math.min(2, step));
      }

      // مرحلہ 2: چند لمحے (±1 منٹ) قبل و بعد کی حقیقی رفتار سے آہستہ آہستہ تدقیق
      const h = 1 / 1440; // 1 منٹ (دن میں)
      for (let i = 0; i < 15; i++) {
        const f = evalElong(t);
        const fPlus  = evalElong(t + h);
        const fMinus = evalElong(t - h);
        let rate = (fPlus - fMinus) / (2 * h); // حقیقی رفتار (ڈگری فی دن)

        if (!Number.isFinite(rate) || rate < 8 || rate > 18) rate = 12.19;

        let step = -f / rate;
        // زیادہ سے زیادہ ±6 گھنٹے کی حد تاکہ چھلانگ کا کوئی امکان نہ رہے
        step = Math.max(-0.25, Math.min(0.25, step));
        t += step;

        if (Math.abs(step) <= tolDays) break;
      }

      return t;
    }

    // ابتدائی فصلِ نیرین سے اگلے نیو مون کا تخمینہ
    const initDiff = angleDiff(startEp.lambdaSun, startEp.lambdaMapp);
    const rem = initDiff < 0 ? -initDiff : (initDiff === 0 ? 0 : 360 - initDiff);
    let b = solveFromSeed(-cfg.st / 24 + rem / 12.19);

    // اگر عین آدھی رات کے قریب ΔT کے فرق سے وقت معمولی منفی نکل آئے تو اگلے ماہ پر منتقل کریں
    if (b + cfg.st / 24 < 0) {
      b = solveFromSeed(b + 29.530588);
    }

    const { dateStr, timeStr } = splitLocalDaysForDisplay(jd0h, b + cfg.st / 24);
    return {
      text: `${dateStr} ${timeStr} نیا چاند`,
      startSunLon: startEp.lambdaSun
    };
  }

  function computeSolarIngress(cfg, targetDeg) {
    const startEp = computeEphemeris(cfg.year, cfg.month, cfg.day, -cfg.st, 0, 0, cfg.deltaT, cfg.starRA);
    const jd0h = startEp.JD + cfg.st / 24;

    let ep = startEp;
    let diff = angleDiff(targetDeg, ep.lambdaSun);
    let rem = diff < 0 ? -diff : (diff === 0 ? 0 : 360 - diff);
    let a = -cfg.st / 24 + rem * 365.25 / 360;

    const dtA = getDeltaTForJD(cfg, jd0h + a);
    ep = computeEphemeris(cfg.year, cfg.month, cfg.day + a, 0, 0, 0, dtA, cfg.starRA);
    let b = a + angleDiff(ep.lambdaSun, targetDeg) * 365.25 / 360;

    let iter = 1;
    while (Math.abs(a - b) > cfg.tolSec / 86400 && iter < 40) {
      const dtB = getDeltaTForJD(cfg, jd0h + b);
      ep = computeEphemeris(cfg.year, cfg.month, cfg.day + b, 0, 0, 0, dtB, cfg.starRA);
      a = b;
      b = b + angleDiff(ep.lambdaSun, targetDeg) * 365.25 / 360;
      iter++;
    }

    const { dateStr, timeStr } = splitLocalDaysForDisplay(jd0h, b + cfg.st / 24);
    return `${dateStr} ${timeStr} ${formatLogDMS(ep.lambdaSun)} (try=${iter})`;
  }

  /* ============================================================================
     4. ANNUAL TABLES GENERATOR (New/Full Moons & Perigee/Apogee)
     ============================================================================ */
  function formatTableDate(jdLocal) {
    const j = jdLocal + 30 / 86400; // Round to nearest minute
    const [, m, d] = jdToDate(j);
    const [hh, mm] = jdToHMS(j);
    return `${MONTHS_EN[m - 1]} ${String(d).padStart(2, " ")} ${String(hh).padStart(2, " ")}:${pad2(mm)}`;
  }

  function generateAnnualTables(yr, st, deltaT) {
    const tzShiftDays = (st / 24) - (deltaT / 86400);
    const tzSign = st >= 0 ? '+' : '';
    const tzNote = `معیاری وقت: UTC${tzSign}${st} (ΔT منہا شدہ)`;

    let sk = Math.floor((yr - 1999.97) * 13.2555);
    const dat = [], evt = [];
    let pmin = Infinity, pmax = -Infinity, pminx = 0, pmaxx = 0;

    while (true) {
      const kr = calcMoonApsis(sk);
      const localJD = kr[0] + tzShiftDays;
      const d = jdToDate(localJD);
      if (d[0] === yr) {
        if (kr[2] < pmin) { pmin = kr[2]; pminx = evt.length; }
        if (kr[2] > pmax) { pmax = kr[2]; pmaxx = evt.length; }
        dat.push(sk);
        evt.push([localJD, kr[1], kr[2]]);
      }
      if (d[0] > yr) break;
      sk += 0.5;
    }

    let k1 = Math.floor((yr - 1900) * 12.3685) - 4;
    const phaset = [];
    for (let l = 0; true; l++) {
      const mtime = calcTruePhase(k1, (l & 1) * 0.5) + tzShiftDays;
      const d = jdToDate(mtime);
      if (d[0] >= yr) phaset.push(mtime * ((l & 1) === 0 ? -1 : 1));
      if (d[0] > yr) break;
      k1 += (l & 1);
    }

    const ITEM_LEN = 36;
    const yrange = pmax - pmin || 1;
    let resultsText = "              Perigee                            Apogee\n" +
                      "---------------------------------   ---------------------------------\n";
    let line = "";
    for (let i = 0; i < evt.length; i++) {
      const isPerigee = (dat[i] - Math.floor(dat[i])) < 0.25;
      if (!isPerigee && line.length === 0) line = " ".repeat(ITEM_LEN);
      const phnear = nearestPhaseTag(evt[i][0], phaset);
      const pchar = phnear.charAt(0) === "F" ? "+" : "-";
      let epad = "  ";
      if (i === pminx || i === pmaxx) epad = pchar + pchar;
      else {
        const centile = (evt[i][2] - pmin) / yrange;
        if (centile <= 0.01 || centile >= 0.99) epad = pchar + " ";
      }
      line += `${formatTableDate(evt[i][0])} ${Math.round(evt[i][2])} km ${epad} ${phnear}`;
      if (line.length < ITEM_LEN) line = line.padEnd(ITEM_LEN, " ");
      else { resultsText += line + "\n"; line = ""; }
    }
    if (line.length > 0) resultsText += line + "\n";

    const P_LEN = 25;
    let phasesText = "           New                      Full\n";
    let pline = "";
    for (let i = 0; i < phaset.length - 1; i++) {
      let mp = phaset[i];
      if (mp < 0) mp = -mp;
      else if (pline.length === 0) pline = " ".repeat(P_LEN);
      pline += `   ${jdToDate(mp)[0]} ${formatTableDate(mp)}`;
      if (pline.length < P_LEN) pline = pline.padEnd(P_LEN, " ");
      else { phasesText += pline + "\n"; pline = ""; }
    }
    if (pline.length > 0) phasesText += pline + "\n";

    return { tzNote, phasesText, resultsText };
  }

  /* ============================================================================
     5. GLOBAL EXPORTS
     ============================================================================ */
  const api = {
    formatLogDMS,
    formatEventTime,
    formatEotStep,
    iterateEvent,
    computeApproxAsr,
    solveDirectionTime,
    computeNextNewMoon,
    computeSolarIngress,
    formatTableDate,
    generateAnnualTables
  };

  window.AlmanacSolvers = api;
  Object.assign(window, api);
})();
