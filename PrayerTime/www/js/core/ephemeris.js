/**
 * js/core/ephemeris.js
 * خالص فلکیاتی زیج انجن (شمس، قمر، اولِ حمل، قطبی تارا، ترنح، کروی فلکیات اور منازلِ قمر)
 * - تمام مستقلات اور سیریز js/core/constants.js (window.AlmanacConstants) سے حاصل کرتا ہے
 */
(function () {
  'use strict';

  const C = window.AlmanacConstants || window;
  const {
    DTR, RTD, EARTH_RADIUS_KM,
    WEEKDAYS,
    NUTATION_TERMS,
    SUN_L0, SUN_L1, SUN_L2, SUN_L3, SUN_L4, SUN_L5,
    SUN_B0, SUN_B1,
    SUN_R0, SUN_R1, SUN_R2, SUN_R3, SUN_R4,
    MOON_LR, MOON_B,
    PERI_ARG, PERI_COEFF, PERI_TFIX, PERI_TFC,
    APO_ARG, APO_COEFF, APO_TFIX, APO_TFC,
    PERIP_ARG, PERIP_COEFF, PERIP_TFIX, PERIP_TFC,
    APOP_ARG, APOP_COEFF, APOP_TFIX, APOP_TFC
  } = C;

  /* ============================================================================
     1. MATH & TRIGONOMETRY HELPERS
     ============================================================================ */
  const sind = (x) => Math.sin(x * DTR);
  const cosd = (x) => Math.cos(x * DTR);
  const tand = (x) => Math.tan(x * DTR);

  function norm360(x) {
    const r = x % 360;
    return r < 0 ? r + 360 : r;
  }

  function wrapSigned360(x) {
    const sn = x < 0 ? -1 : 1;
    const a = Math.abs(x);
    return sn * (a - Math.floor(a / 360) * 360);
  }

  function angleDiff(b, d) {
    let f = (d - b) % 360;
    if (f < -180) f += 360;
    else if (f > 180) f -= 360;
    return f;
  }

  function wrap24(x) {
    const f = x < 0 ? -1 : 1;
    const b = x < 0 ? 1 : 0;
    const a = Math.trunc(Math.abs(x) / 24) + b;
    return x - f * a * 24;
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatSidTime(deg) {
    const dec = norm360(deg) / 15;
    let totalMs = Math.round(dec * 3600000);
    if (totalMs >= 86400000) totalMs %= 86400000;
    const h = Math.floor(totalMs / 3600000);
    totalMs -= h * 3600000;
    const m = Math.floor(totalMs / 60000);
    const s = ((totalMs - m * 60000) / 1000).toFixed(3);
    return `${pad2(h)}h ${pad2(m)}m ${s.padStart(6, '0')}s`;
  }

  /* ============================================================================
     2. SPHERICAL ASTRONOMY HELPERS
     ============================================================================ */
  function refractionTrue(tempC, mbar, zenithDeg) {
    return (mbar / 1010) * (283 / (273 + tempC)) * 1.02 * tand(zenithDeg - 10.3 / (95.11 - zenithDeg)) / 60;
  }

  function refractionApp(tempC, mbar, zenithDeg) {
    return (mbar / 1010) * (283 / (273 + tempC)) * tand(zenithDeg - 7.31 / (94.4 - zenithDeg)) / 60;
  }

  function prayerHourAngle(z, eotHrs, decDeg, side, lat, lon) {
    const cosH = (cosd(z) - sind(lat) * sind(decDeg)) / (cosd(lat) * cosd(decDeg));
    if (cosH < -1 || cosH > 1) return NaN;
    return 12 - lon / 15 + eotHrs + side * Math.acos(cosH) * RTD / 15;
  }

  function azimuthBetween(latA, lonB, latC, lonD, signE) {
    let b = lonB * signE;
    if (b > 180) b -= 360;
    if (b < -180) b += 360;
    let d = lonD;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    const f = angleDiff(b, d);
    const dir = Math.atan((tand(latA) * cosd(latC) - sind(latC) * cosd(f)) / sind(f)) * RTD;
    return (f < 0 ? 90 : 270) + dir;
  }

  function distanceBetween(latA, lonB, latC, lonD, signE) {
    let b = lonB * signE;
    if (b > 180) b -= 360;
    if (b < -180) b += 360;
    let d = lonD;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    const f = angleDiff(b, d);
    const cosD = Math.min(1, Math.max(-1, cosd(f) * cosd(latA) * cosd(latC) + sind(latA) * sind(latC)));
    const km = Math.acos(cosD) * EARTH_RADIUS_KM;
    if (km < 1) return (Math.round(km * 1e5) / 1e2) + " m";
    return (Math.round(km * 1e4) / 1e4) + " km";
  }

  function altitudeOf(dec, gha, lat, lon, signE) {
    let b = gha * signE;
    if (b > 180) b -= 360;
    if (b < -180) b += 360;
    let d = lon;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    const f = angleDiff(b, d);
    const sinH = Math.min(1, Math.max(-1, sind(lat) * sind(dec) + cosd(lat) * cosd(dec) * cosd(f)));
    return Math.asin(sinH) * RTD;
  }

  function eotFromGHA(gha, dayFraction) {
    const t = angleDiff(gha, wrapSigned360(15 * 24 * dayFraction)) / 15;
    return t < 0 ? t + 12 : t - 12;
  }

  function eotFromGHAAlt(gha, dayFraction) {
    let s = wrapSigned360(15 * 24 * dayFraction);
    s = s < 180 ? s + 180 : s - 180;
    return angleDiff(gha, s) / 15;
  }

  function sumPeriodic(terms, tau) {
    let sum = 0;
    for (let i = 0; i < terms.length; i++) {
      const [A, B, Cterm] = terms[i];
      sum += (B === 0 && Cterm === 0) ? A : A * Math.cos(B + Cterm * tau);
    }
    return sum;
  }

  /* ============================================================================
     3. CORE EPHEMERIS ENGINE (Sun, Moon, Aries, Polaris, Nutation, Sidereal)
     ============================================================================ */
  function computeEphemeris(yearIn, monthIn, dayIn, hourIn, minIn, secIn, deltaT, starRAHours = 6.7525) {
    let year = yearIn;
    let month = monthIn;
    const day = dayIn;
    const dayFraction = (hourIn + minIn / 60 + secIn / 3600) / 24;

    // 1. Julian Day & Centuries (مع جولین/گریگورین 1582-10-15 کی درست حد)
    const isGregorian = (yearIn > 1582) || (yearIn === 1582 && (monthIn > 10 || (monthIn === 10 && dayIn >= 15)));
    if (month <= 2) { year -= 1; month += 12; }
    let B = 0;
    if (isGregorian) {
      const A = Math.floor(year / 100);
      B = 2 - A + Math.floor(A / 4);
    }
    const JD0h = Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + B - 1524.5;
    const JD = JD0h + dayFraction;
    const T = (JD - 2451545) / 36525;
    const T2 = T * T, T3 = T2 * T;

    const JDE = JD + deltaT / 86400;
    const TE = (JDE - 2451545) / 36525;
    const TE2 = TE * TE, TE3 = TE2 * TE, TE4 = TE3 * TE;
    const Tau = 0.1 * TE, Tau2 = Tau * Tau, Tau3 = Tau2 * Tau, Tau4 = Tau3 * Tau, Tau5 = Tau4 * Tau;

    // 2. Nutation (IAU 1980 - all 106 terms)
    const Mm_n = 134.962981389 + 198.867398056 * TE + norm360(477000 * TE) + 0.008697222222 * TE2 + TE3 / 56250;
    const M_n  = 357.527723333 + 359.05034 * TE + norm360(35640 * TE) - 0.0001602777778 * TE2 - TE3 / 300000;
    const F_n  = 93.271910277 + 82.017538055 * TE + norm360(483120 * TE) - 0.0036825 * TE2 + TE3 / 327272.7273;
    const D_n  = 297.850363055 + 307.11148 * TE + norm360(444960 * TE) - 0.001914166667 * TE2 + TE3 / 189473.6842;
    const om_n = 125.044522222 - 134.136260833 * TE - norm360(1800 * TE) + 0.002070833333 * TE2 + TE3 / 450000;

    let dp = 0, de = 0;
    for (let i = 0; i < NUTATION_TERMS.length; i++) {
      const [fMm, fM, fF, fD, fOm, dp0, dp1, de0, de1] = NUTATION_TERMS[i];
      const arg = fD * D_n + fM * M_n + fMm * Mm_n + fF * F_n + fOm * om_n;
      dp += (dp0 + TE * dp1) * sind(arg);
      de += (de0 + TE * de1) * cosd(arg);
    }
    const delta_psi = dp / 36000000;
    const delta_eps = de / 36000000;
    const eps0 = (84381.448 - 46.815 * TE - 0.00059 * TE2 + 0.001813 * TE3) / 3600;
    const eps = eps0 + delta_eps;

    // 3. Aries & Sidereal Time
    const GHAAmean = norm360(280.46061837 + 360.98564736629 * (JD - 2451545) + 0.000387933 * T2 - T3 / 38710000);
    const GHAAtrue = norm360(GHAAmean + delta_psi * cosd(eps));
    const EoE = 240 * delta_psi * cosd(eps);

    // 4. Sun (VSOP87 truncated)
    const L0 = sumPeriodic(SUN_L0, Tau);
    const L1 = sumPeriodic(SUN_L1, Tau);
    const L2 = sumPeriodic(SUN_L2, Tau);
    const L3 = sumPeriodic(SUN_L3, Tau);
    const L4 = sumPeriodic(SUN_L4, Tau);
    const L5 = sumPeriodic(SUN_L5, Tau);
    const Lhelioc = norm360((L0 + L1 * Tau + L2 * Tau2 + L3 * Tau3 + L4 * Tau4 + L5 * Tau5) / 1e8 * RTD);
    const Lsun_true = norm360(Lhelioc + 180 - 0.000025);

    const B0 = sumPeriodic(SUN_B0, Tau);
    const B1 = sumPeriodic(SUN_B1, Tau);
    const Lsun_prime = norm360(Lhelioc + 180 - 1.397 * TE - 0.00031 * TE2);
    let betaSun = -(B0 + B1 * Tau) / 1e8 * RTD;
    betaSun += 0.000011 * (cosd(Lsun_prime) - sind(Lsun_prime));

    const R0 = sumPeriodic(SUN_R0, Tau);
    const R1 = sumPeriodic(SUN_R1, Tau);
    const R2 = sumPeriodic(SUN_R2, Tau);
    const R3 = sumPeriodic(SUN_R3, Tau);
    const R4 = sumPeriodic(SUN_R4, Tau);
    const R = (R0 + R1 * Tau + R2 * Tau2 + R3 * Tau3 + R4 * Tau4) / 1e8;

    const lambdaSun = norm360(Lsun_true + delta_psi - 0.005691611 / R);
    const RAsun = norm360(Math.atan2(sind(lambdaSun) * cosd(eps) - tand(betaSun) * sind(eps), cosd(lambdaSun)) * RTD);
    const SHAsun = 360 - RAsun;
    const DECsun = Math.asin(sind(betaSun) * cosd(eps) + cosd(betaSun) * sind(eps) * sind(lambdaSun)) * RTD;
    const GHAsun = norm360(GHAAtrue - RAsun);
    const SDsun = 959.63 / R;
    const HPsun = 8.794 / R;

    let EOTmin = 4 * GHAsun + 720 - 1440 * dayFraction;
    if (EOTmin > 20) EOTmin -= 1440;
    if (EOTmin < -20) EOTmin += 1440;
    const EOTs = eotFromGHA(GHAsun, dayFraction);

    // 5. Moon (Meeus Ch. 47)
    const Lmoon_mean = norm360(218.3164591 + 481267.88134236 * TE - 0.0013268 * TE2 + TE3 / 538841 - TE4 / 65194000);
    const D_m = norm360(297.8502042 + 445267.1115168 * TE - 0.00163 * TE2 + TE3 / 545868 - TE4 / 113065000);
    const M_m = norm360(357.5291092 + 35999.0502909 * TE - 0.0001536 * TE2 + TE3 / 24490000);
    const Mp_m = norm360(134.9634114 + 477198.8676313 * TE + 0.008997 * TE2 + TE3 / 69699 - TE4 / 14712000);
    const F_m = norm360(93.2720993 + 483202.0175273 * TE - 0.0034029 * TE2 - TE3 / 3526000 + TE4 / 863310000);

    const A1 = norm360(119.75 + 131.849 * TE);
    const A2 = norm360(53.09 + 479264.29 * TE);
    const A3 = norm360(313.45 + 481266.484 * TE);
    const fE = 1 - 0.002516 * TE - 0.0000074 * TE2;
    const fE2 = fE * fE;

    let sumL = 0, sumR = 0, sumB = 0;
    for (let i = 0; i < MOON_LR.length; i++) {
      const [cD, cM, cMp, cF, kL, kR] = MOON_LR[i];
      const f = Math.abs(cM) === 1 ? fE : (Math.abs(cM) === 2 ? fE2 : 1);
      const arg = cD * D_m + cM * M_m + cMp * Mp_m + cF * F_m;
      if (kL) sumL += f * kL * sind(arg);
      if (kR) sumR += f * kR * cosd(arg);
    }
    for (let i = 0; i < MOON_B.length; i++) {
      const [cD, cM, cMp, cF, kB] = MOON_B[i];
      const f = Math.abs(cM) === 1 ? fE : (Math.abs(cM) === 2 ? fE2 : 1);
      const arg = cD * D_m + cM * M_m + cMp * Mp_m + cF * F_m;
      sumB += f * kB * sind(arg);
    }

    sumL += 3958 * sind(A1) + 1962 * sind(Lmoon_mean - F_m) + 318 * sind(A2);
    sumB += -2235 * sind(Lmoon_mean) + 382 * sind(A3) + 175 * sind(A1 - F_m) + 175 * sind(A1 + F_m)
            + 127 * sind(Lmoon_mean - Mp_m) - 115 * sind(Lmoon_mean + Mp_m);

    const lambdaMapp = norm360(Lmoon_mean + sumL / 1e6 + delta_psi);
    const betaM = sumB / 1e6;
    const dEM = 385000.56 + sumR / 1000;

    const RAmoon = norm360(Math.atan2(sind(lambdaMapp) * cosd(eps) - tand(betaM) * sind(eps), cosd(lambdaMapp)) * RTD);
    const SHAmoon = 360 - RAmoon;
    const DECmoon = Math.asin(sind(betaM) * cosd(eps) + cosd(betaM) * sind(eps) * sind(lambdaMapp)) * RTD;
    const GHAmoon = norm360(GHAAtrue - RAmoon);
    const HPmoon = 3600 * Math.asin(6378.14 / dEM) * RTD;
    const SDmoon = 3600 * Math.asin(1738 / dEM) * RTD;

    const cosLD = Math.min(1, Math.max(-1, sind(DECmoon) * sind(DECsun) + cosd(DECmoon) * cosd(DECsun) * cosd(RAmoon - RAsun)));
    const LDist = Math.acos(cosLD) * RTD;

    const EOTm3 = eotFromGHA(GHAmoon, dayFraction);
    const EOTm4 = eotFromGHAAlt(GHAmoon, dayFraction);
    const teot = eotFromGHA(GHAAtrue, dayFraction);
    const sGHA = norm360(GHAAtrue - starRAHours * 15);
    const seot = eotFromGHA(sGHA, dayFraction);

    const phaseAngle = norm360(lambdaMapp - lambdaSun);
    const illumPct = Math.round(10000 * (100 * (1 - cosd(phaseAngle)) / 2)) / 10000;
    let quarter = "";
    if (illumPct === 0) quarter = ", new";
    else if (illumPct === 100) quarter = ", full";
    else quarter = phaseAngle < 180 ? " (+)" : " (-)";

    // 6. Polaris (Precession, Nutation, Aberration)
    const RApol1 = 37.95293333 + 100 * TE * (2.98155 / 3600);
    const DECpol1 = 89.26408889 + 100 * TE * (-0.0152 / 3600);
    const eps2000 = 23.439291111;
    const lamP1 = Math.atan2(sind(RApol1) * cosd(eps2000) + tand(DECpol1) * sind(eps2000), cosd(RApol1));
    const betP1 = Math.asin(sind(DECpol1) * cosd(eps2000) - cosd(DECpol1) * sind(eps2000) * sind(RApol1));

    const eta = (47.0029 * TE - 0.03302 * TE2 + 0.00006 * TE3) * DTR / 3600;
    const PI0 = (174.876384 - (869.8089 * TE + 0.03536 * TE2) / 3600) * DTR;
    const p0  = (5029.0966 * TE + 1.11113 * TE2 - 0.0000006 * TE3) * DTR / 3600;

    const A1p = Math.cos(eta) * Math.cos(betP1) * Math.sin(PI0 - lamP1) - Math.sin(eta) * Math.sin(betP1);
    const B1p = Math.cos(betP1) * Math.cos(PI0 - lamP1);
    const C1p = Math.cos(eta) * Math.sin(betP1) + Math.sin(eta) * Math.cos(betP1) * Math.sin(PI0 - lamP1);
    let lamP2 = p0 + PI0 - Math.atan2(A1p, B1p) + DTR * delta_psi;
    let betP2 = Math.asin(C1p);

    const kappa = DTR * 20.49552 / 3600;
    const pi0 = DTR * (102.93735 + 1.71953 * TE + 0.00046 * TE2);
    const ecc = 0.016708617 - 0.000042037 * TE - 0.0000001236 * TE2;
    lamP2 += (ecc * kappa * Math.cos(pi0 - lamP2) - kappa * Math.cos(DTR * Lsun_true - lamP2)) / Math.cos(betP2);
    betP2 += -kappa * Math.sin(betP2) * (Math.sin(DTR * Lsun_true - lamP2) - ecc * Math.sin(pi0 - lamP2));

    const RApol2 = Math.atan2(Math.sin(lamP2) * cosd(eps) - Math.tan(betP2) * sind(eps), Math.cos(lamP2)) * RTD;
    const DECpol = Math.asin(Math.sin(betP2) * cosd(eps) + Math.cos(betP2) * sind(eps) * Math.sin(lamP2)) * RTD;
    const GHApol = norm360(GHAAtrue - RApol2);
    const SHApol = norm360(360 - RApol2);

    // 7. Weekday
    const wdIdx = Math.floor((JD0h + 1.5) % 7);

    return {
      JD, JDE, dayFraction, delta_psi, delta_eps, eps0, eps,
      GHAAmean, GHAAtrue, EoE,
      SidTm: formatSidTime(GHAAmean),
      SidTa: formatSidTime(GHAAtrue),
      EoEout: ` ${Math.round(1000 * EoE) / 1000}s`,
      // Sun
      R, lambdaSun, RAsun, SHAsun, DECsun, GHAsun, SDsun, HPsun, EOTmin, EOTs,
      ars: RAsun / 15,
      // Moon
      dEM, lambdaMapp, betaM, RAmoon, SHAmoon, DECmoon, GHAmoon, HPmoon, SDmoon,
      LDist, EOTm3, EOTm4, arm: RAmoon / 15, illumPct, quarter,
      // Polaris & Star
      GHApol, SHApol, DECpol, teot, sGHA, seot,
      DoW: WEEKDAYS[(wdIdx + 7) % 7]
    };
  }

  /* ============================================================================
     4. JD CONVERSION & LUNAR APSIS / PHASE SERIES (Meeus Ch. 49 & 50)
     ============================================================================ */
  function jdToDate(jd) {
    jd += 0.5;
    const z = Math.floor(jd);
    const f = jd - z;
    let a = z;
    if (z >= 2299161) {
      const alpha = Math.floor((z - 1867216.25) / 36524.25);
      a = z + 1 + alpha - Math.floor(alpha / 4);
    }
    const b = a + 1524;
    const c = Math.floor((b - 122.1) / 365.25);
    const d = Math.floor(365.25 * c);
    const e = Math.floor((b - d) / 30.6001);
    const m = e < 14 ? e - 1 : e - 13;
    const y = m > 2 ? c - 4716 : c - 4715;
    const day = Math.floor(b - d - Math.floor(30.6001 * e) + f);
    return [y, m, day];
  }

  function jdToHMS(jd) {
    const ij = ((jd + 0.5) - Math.floor(jd + 0.5)) * 86400;
    return [Math.floor(ij / 3600), Math.floor((ij / 60) % 60), Math.floor(ij % 60)];
  }

  function sumLunarSeries(trigFn, D, M, F, T, argTab, coeff, tfix, tfc) {
    const Dr = norm360(D) * DTR;
    const Mr = norm360(M) * DTR;
    const Fr = norm360(F) * DTR;
    let sum = 0, n = 0;
    for (let i = 0; i < coeff.length; i++) {
      const arg = Dr * argTab[i * 3] + Mr * argTab[i * 3 + 1] + Fr * argTab[i * 3 + 2];
      let c = coeff[i];
      if (n < tfix.length && i === tfix[n]) c += T * tfc[n++];
      sum += c * trigFn(arg);
    }
    return sum;
  }

  function calcMoonApsis(k) {
    const frac = k - Math.floor(k);
    const isApogee = frac > 0.499 && frac < 0.501;
    const t = k / 1325.55;
    const t2 = t * t, t3 = t2 * t, t4 = t3 * t;

    let jde = 2451534.6698 + 27.55454989 * k - 0.0006691 * t2 - 0.000001098 * t3 + 0.0000000052 * t4;
    const D = 171.9179 + 335.9106046 * k - 0.0100383 * t2 - 0.00001156 * t3 + 0.000000055 * t4;
    const M = 347.3477 + 27.1577721 * k - 0.0008130 * t2 - 0.0000010 * t3;
    const F = 316.6109 + 364.5287911 * k - 0.0125053 * t2 - 0.0000148 * t3;

    jde += sumLunarSeries(Math.sin, D, M, F, t,
      isApogee ? APO_ARG : PERI_ARG, isApogee ? APO_COEFF : PERI_COEFF,
      isApogee ? APO_TFIX : PERI_TFIX, isApogee ? APO_TFC : PERI_TFC);

    const parArcsec = sumLunarSeries(Math.cos, D, M, F, t,
      isApogee ? APOP_ARG : PERIP_ARG, isApogee ? APOP_COEFF : PERIP_COEFF,
      isApogee ? APOP_TFIX : PERIP_TFIX, isApogee ? APOP_TFC : PERIP_TFC);

    const parRad = (parArcsec / 3600) * DTR;
    return [jde, parRad, 6378.14 / Math.sin(parRad)];
  }

  function calcTruePhase(kIn, phase) {
    const k = kIn + phase;
    const t = k / 1236.85;
    const t2 = t * t, t3 = t2 * t;

    let pt = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3
           + 0.00033 * sind(166.56 + 132.87 * t - 0.009173 * t2);

    const m  = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
    const mp = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
    const f  = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;

    if (phase < 0.01 || Math.abs(phase - 0.5) < 0.01) {
      pt += (0.1734 - 0.000393 * t) * sind(m) + 0.0021 * sind(2 * m)
          - 0.4068 * sind(mp) + 0.0161 * sind(2 * mp) - 0.0004 * sind(3 * mp)
          + 0.0104 * sind(2 * f) - 0.0051 * sind(m + mp) - 0.0074 * sind(m - mp)
          + 0.0004 * sind(2 * f + m) - 0.0004 * sind(2 * f - m)
          - 0.0006 * sind(2 * f + mp) + 0.0010 * sind(2 * f - mp) + 0.0005 * sind(m + 2 * mp);
    } else if (Math.abs(phase - 0.25) < 0.01 || Math.abs(phase - 0.75) < 0.01) {
      pt += (0.1721 - 0.0004 * t) * sind(m) + 0.0021 * sind(2 * m)
          - 0.6280 * sind(mp) + 0.0089 * sind(2 * mp) - 0.0004 * sind(3 * mp)
          + 0.0079 * sind(2 * f) - 0.0119 * sind(m + mp) - 0.0047 * sind(m - mp)
          + 0.0003 * sind(2 * f + m) - 0.0004 * sind(2 * f - m)
          - 0.0006 * sind(2 * f + mp) + 0.0021 * sind(2 * f - mp)
          + 0.0003 * sind(m + 2 * mp) + 0.0004 * sind(m - 2 * mp) - 0.0003 * sind(2 * m + mp);
      pt += (phase < 0.5 ? 1 : -1) * (0.0028 - 0.0004 * cosd(m) + 0.0003 * cosd(mp));
    }
    return pt;
  }

  function nearestPhaseTag(jd, phaset) {
    let closest = 0, dt = Number.MAX_VALUE;
    for (let i = 0; i < phaset.length; i++) {
      const d = Math.abs(jd - Math.abs(phaset[i]));
      if (d < dt) { dt = d; closest = i; }
    }
    let rs = (phaset[closest] < 0 ? "N" : "F") + (jd > Math.abs(phaset[closest]) ? "+" : "-");
    if (dt >= 1) {
      rs += Math.floor(dt) + "d";
      dt -= Math.floor(dt);
    } else {
      rs += "  ";
    }
    const hrs = Math.floor(dt * 24);
    rs += String(hrs).padStart(2, " ") + "h";
    return rs;
  }

  /* ============================================================================
     5. GLOBAL EXPORTS
     ============================================================================ */
  const api = {
    sind, cosd, tand, norm360, wrapSigned360, angleDiff, wrap24,
    refractionTrue, refractionApp, prayerHourAngle,
    azimuthBetween, distanceBetween, altitudeOf,
    eotFromGHA, eotFromGHAAlt, sumPeriodic,
    computeEphemeris, jdToDate, jdToHMS,
    calcMoonApsis, calcTruePhase, nearestPhaseTag
  };

  window.AlmanacEphemeris = api;
  Object.assign(window, api);
})();
