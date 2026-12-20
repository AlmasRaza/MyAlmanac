/**
 * myFormulasPage.js
 * فارمولے کے صفحہ (#page-formulas) کے لیے مستقل اسکرپٹ
 * - چاروں سرکاری IERS / USNO فائلوں کے ڈاؤنلوڈ لنکس اور اصل ویب سائٹس کے محفوظ لنکس
 * - ٹاپ لیفٹ بار (#fixedCardHeader) میں امپورٹ اور ہیلپ (SVG) آئیکونز
 * - IndexedDB میں مستقل ذخیرہ (فیکٹری ری سیٹ پر صفائی) اور اسٹارٹ اپ پر خودکار جانچ
 */
(function () {
  'use strict';

  const DB_NAME = 'ZijIersBundleDB';
  const STORE_NAME = 'raw_files';
  const META_STORAGE_KEY = 'zij_iers_imported_meta_v1';

  const OFFICIAL_LINKS = [
    {
      key: 'historic',
      title: 'historic_deltat.data',
      desc: 'تاریخی ΔT جدول (1657 تا 1971) — USNO',
      url: 'https://maia.usno.navy.mil/ser7/historic_deltat.data'
    },
    {
      key: 'c04',
      title: 'eopc04.1962-now',
      desc: 'حتمی روزانہ EOP C04 ریکارڈ (1962 تا حال) — IERS',
      url: 'https://hpiers.obspm.fr/iers/eop/eopc04/eopc04.1962-now'
    },
    {
      key: 'finals',
      title: 'finals2000A.all',
      desc: 'تازہ روزانہ Bulletin A و 1 سالہ پیش گوئی — USNO',
      url: 'https://maia.usno.navy.mil/ser7/finals2000A.all'
    },
    {
      key: 'preds',
      title: 'deltat.preds',
      desc: 'قریبی مستقبلی ΔT پیش گوئی — USNO',
      url: 'https://maia.usno.navy.mil/ser7/deltat.preds'
    }
  ];

  const OFFICIAL_PORTALS = [
    {
      title: 'IERS — Earth Orientation Data (EOP 20 C04)',
      url: 'https://www.iers.org/IERS/EN/DataProducts/EarthOrientationData/eop.html'
    },
    {
      title: 'IERS Paris Observatory — EOP C04 Directory',
      url: 'https://hpiers.obspm.fr/iers/eop/eopc04/'
    },
    {
      title: 'USNO — Earth Orientation (finals2000A & Delta T)',
      url: 'https://maia.usno.navy.mil/'
    }
  ];

  const FORMULA_CARDS = [
    {
      tag: 'ΔT & DUT1',
      title: 'ارضی وقت اور گردشی وقت کا فرق',
      eq: 'ΔT = (TAI − UTC) + 32.184 − (UT1 − UTC)',
      note: '1972 سے جدید دور میں EOP C04 اور Bulletin A سے براہِ راست اخذ۔'
    },
    {
      tag: 'IAU 1980 Nutation',
      title: '106 رقمی جدولِ ترنّح',
      eq: 'Δψ = 0.0001" Σ(Aᵢ + Bᵢ·T) sin(θᵢ) ,  Δε = 0.0001" Σ(Cᵢ + Dᵢ·T) cos(θᵢ)',
      note: 'ε_true = ε_mean + Δε ، اور Eq.Eqx = Δψ · cos(ε_true)۔'
    },
    {
      tag: 'VSOP87 Sun',
      title: 'تقویمِ شمسِ مرئی اور تعدیلِ ایام',
      eq: 'λ = L_true + Δψ − 0.005691611 / R ,  EOT = 4·GHA_sun + 720 − 1440·f',
      note: 'FK5 فریم سے ہم آہنگ کرنے کے لیے معمولی عرضی و طولی تصحیحات۔'
    },
    {
      tag: 'Relativistic',
      title: 'اضافیتی ٹائم اسکیلز',
      eq: 'TT − TAI = 32.184 s ,  TCG − TT ∝ L_G(t − T₀) ,  TDB − TT ≈ 1.657 ms sin(g)',
      note: 'IAU 2000/2006 اور USNO Circular 179 کے مطابق۔'
    }
  ];

  let startupChecked = false;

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

  function formatLocalDateTime(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  // ================= 1. IndexedDB ذخیرہ اور فائل شناخت =================
  function detectSlotKey(filename) {
    const lower = String(filename || '').toLowerCase();
    if (lower.includes('historic')) return 'historic';
    if (lower.includes('c04')) return 'c04';
    if (lower.includes('finals')) return 'finals';
    if (lower.includes('preds')) return 'preds';
    return null;
  }

  function openBundleDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB دستیاب نہیں'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveImportedFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return { saved: 0, skipped: [] };

    const db = await openBundleDb();
    const skipped = [];
    const savedEntries = [];
    const now = new Date();
    const savedAtStr = formatLocalDateTime(now);
    const savedAtMs = now.getTime();

    for (const file of files) {
      const key = detectSlotKey(file.name);
      if (!key) {
        skipped.push(file.name);
        continue;
      }
      const text = await file.text();
      savedEntries.push({
        key: key,
        name: file.name,
        size: file.size,
        text: text,
        savedAt: savedAtStr,
        savedAtMs: savedAtMs
      });
    }

    if (savedEntries.length > 0) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        savedEntries.forEach((entry) => store.put(entry, entry.key));
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });

      try {
        const prevMeta = JSON.parse(localStorage.getItem(META_STORAGE_KEY) || '{}');
        savedEntries.forEach((e) => {
          prevMeta[e.key] = {
            name: e.name,
            size: e.size,
            savedAt: e.savedAt,
            savedAtMs: e.savedAtMs
          };
        });
        localStorage.setItem(META_STORAGE_KEY, JSON.stringify(prevMeta));
      } catch (e) {}
    }

    return { saved: savedEntries.length, skipped: skipped };
  }

  async function loadAllImportedRecords() {
    try {
      const db = await openBundleDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const records = {};
        const req = store.openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            records[cursor.key] = cursor.value;
            cursor.continue();
          } else {
            resolve(records);
          }
        };
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return {};
    }
  }

  async function loadAllImportedFiles() {
    const records = await loadAllImportedRecords();
    const out = {};
    Object.keys(records).forEach((k) => {
      if (records[k] && typeof records[k].text === 'string') {
        out[k] = records[k].text;
      }
    });
    return out;
  }

  async function clearImportedFiles() {
    try {
      localStorage.removeItem(META_STORAGE_KEY);
    } catch (e) {}
    try {
      const db = await openBundleDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (e) {}
    await updateImportedStatusUI();
    window.dispatchEvent(new CustomEvent('zij-iers-imported', { detail: {} }));
  }

  function getImportedMeta() {
    try {
      return JSON.parse(localStorage.getItem(META_STORAGE_KEY) || '{}');
    } catch (e) {
      return {};
    }
  }

  function summarizeRecords(records) {
    const order = ['historic', 'c04', 'finals', 'preds'];
    const present = [];
    let latestMs = 0;
    let latestStr = '—';

    order.forEach((k) => {
      const rec = records && records[k];
      if (!rec) return;
      present.push({
        key: k,
        name: rec.name || k,
        savedAt: rec.savedAt || '—',
        savedAtMs: Number(rec.savedAtMs) || 0
      });
      if ((Number(rec.savedAtMs) || 0) >= latestMs) {
        latestMs = Number(rec.savedAtMs) || 0;
        latestStr = rec.savedAt || '—';
      }
    });

    return {
      count: present.length,
      present: present,
      latestStr: latestStr
    };
  }

  // ================= 2. اسٹائلنگ اور صفحہ =================
  function injectStyles() {
    if (document.getElementById('zij-formulas-style')) return;
    const style = document.createElement('style');
    style.id = 'zij-formulas-style';
    style.textContent = `
      .fm-root {
        --fm-accent: #0d9488;
        --fm-tint: rgba(13, 148, 136, 0.09);
        --fm-border: rgba(13, 148, 136, 0.34);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .fm-card {
        background: var(--bg-surface);
        border: 1.3px solid var(--fm-border);
        border-radius: 12px;
        padding: 10px 12px;
      }
      .fm-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
      }
      .fm-title {
        font-size: 0.88rem;
        font-weight: 700;
        color: var(--text-primary);
      }
      .fm-tag {
        font-family: var(--font-mono);
        font-size: 0.7rem;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--fm-tint);
        color: var(--fm-accent);
        direction: ltr;
      }
      .fm-eq {
        direction: ltr;
        text-align: left;
        font-family: var(--font-mono);
        font-size: 0.78rem;
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 8px;
        padding: 7px 9px;
        color: var(--text-primary);
        overflow-x: auto;
        white-space: nowrap;
        margin: 6px 0;
      }
      .fm-note {
        font-size: 0.78rem;
        color: var(--text-muted);
      }
      .fm-status-line {
        margin-top: 6px;
        padding: 7px 9px;
        border-radius: 8px;
        background: var(--bg-input);
        border: 1px dashed var(--fm-border);
        font-size: 0.76rem;
        color: var(--text-secondary);
        line-height: 1.6;
      }
      .fm-status-line code {
        font-family: var(--font-mono);
        direction: ltr;
        display: inline-block;
      }
      .fm-btn-full {
        width: 100%;
        height: 38px;
        margin-top: 8px;
        border-radius: 10px;
        border: 1px solid var(--fm-border);
        background: var(--fm-accent);
        color: #fff;
        font-family: var(--font-urdu);
        font-size: 0.84rem;
        font-weight: 700;
        cursor: pointer;
        text-decoration: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .fm-links {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .fm-link-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 10px;
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        min-width: 0;
      }
      .fm-link-meta {
        min-width: 0;
        flex: 1 1 auto;
      }
      .fm-link-meta strong {
        display: block;
        font-family: var(--font-mono);
        font-size: 0.8rem;
        direction: ltr;
        text-align: left;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .fm-link-meta span {
        display: block;
        font-size: 0.74rem;
        color: var(--text-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .fm-link-meta span.fm-url-sub {
        font-family: var(--font-mono);
        direction: ltr;
        text-align: left;
        font-size: 0.7rem;
      }
      .fm-dl {
        flex-shrink: 0;
        padding: 6px 11px;
        border-radius: 8px;
        background: var(--fm-accent);
        color: #fff;
        font-size: 0.76rem;
        font-weight: 700;
        text-decoration: none;
        white-space: nowrap;
      }
      .fm-hdr-actions {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .fm-import-icon-btn,
      .fm-help-icon-btn {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 30px;
        height: 30px;
        border-radius: 8px;
        border: 1px solid rgba(13, 148, 136, 0.42);
        background: var(--bg-surface);
        color: #0d9488;
        cursor: pointer;
        padding: 0;
        transition: background-color 0.15s ease, border-color 0.15s ease;
      }
      .fm-import-icon-btn:hover,
      .fm-help-icon-btn:hover {
        background: rgba(13, 148, 136, 0.12);
        border-color: #0d9488;
      }
      .fm-startup-backdrop,
      .fm-help-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.62);
        z-index: 260;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 14px;
      }
      .fm-startup-backdrop.open,
      .fm-help-backdrop.open { display: flex; }
      .fm-startup-modal {
        width: 100%;
        max-width: 400px;
        background: var(--bg-surface, #ffffff);
        color: var(--text-primary, #0f172a);
        border: 1.5px solid rgba(13, 148, 136, 0.45);
        border-radius: 15px;
        padding: 15px;
        box-shadow: 0 18px 45px rgba(0, 0, 0, 0.35);
      }
      .fm-startup-modal h3 {
        margin: 0 0 6px;
        font-size: 0.96rem;
        color: #0d9488;
      }
      .fm-startup-modal p {
        margin: 0 0 12px;
        font-size: 0.82rem;
        line-height: 1.65;
        color: var(--text-secondary, #475569);
      }
      .fm-startup-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 8px;
      }
      .fm-startup-btn {
        height: 38px;
        border-radius: 9px;
        border: 1px solid var(--border-color, #cbd5e1);
        background: var(--bg-input, #f1f5f9);
        color: var(--text-primary, #0f172a);
        font-family: var(--font-urdu);
        font-size: 0.82rem;
        font-weight: 700;
        cursor: pointer;
      }
      .fm-startup-btn.primary {
        background: #0d9488;
        border-color: #0d9488;
        color: #ffffff;
      }
      .fm-help-modal {
        width: 100%;
        max-width: 520px;
        max-height: 84vh;
        display: flex;
        flex-direction: column;
        background: var(--bg-surface, #ffffff);
        color: var(--text-primary, #0f172a);
        border: 1.5px solid rgba(13, 148, 136, 0.45);
        border-radius: 16px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
        overflow: hidden;
      }
      .fm-help-modal-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 12px 14px;
        border-bottom: 1px solid var(--border-color, #e2e8f0);
        background: rgba(13, 148, 136, 0.08);
      }
      .fm-help-modal-hdr h3 {
        margin: 0;
        font-size: 0.96rem;
        color: #0d9488;
      }
      .fm-help-close-x {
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
      .fm-help-body {
        padding: 12px 14px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        font-size: 0.81rem;
        line-height: 1.72;
        color: var(--text-secondary, #334155);
      }
      .fm-help-sec {
        background: var(--bg-input, #f8fafc);
        border: 1px solid var(--border-color, #e2e8f0);
        border-radius: 11px;
        padding: 10px 11px;
      }
      .fm-help-sec h4 {
        margin: 0 0 6px;
        font-size: 0.86rem;
        color: #0d9488;
      }
      .fm-help-sec ul {
        margin: 0;
        padding: 0 16px 0 0;
      }
      .fm-help-sec li {
        margin-bottom: 5px;
      }
      .fm-help-sec li:last-child {
        margin-bottom: 0;
      }
      .fm-help-sec code {
        font-family: var(--font-mono, monospace);
        direction: ltr;
        display: inline-block;
        padding: 0 4px;
        border-radius: 4px;
        background: rgba(13, 148, 136, 0.1);
        color: var(--text-primary, #0f172a);
        font-size: 0.75rem;
      }
      .fm-help-footer {
        padding: 10px 14px;
        border-top: 1px solid var(--border-color, #e2e8f0);
      }
    `;
    document.head.appendChild(style);
  }

  async function updateImportedStatusUI() {
    const el = document.getElementById('fm-import-status');
    if (!el) return;

    const records = await loadAllImportedRecords();
    const summary = summarizeRecords(records);

    if (summary.count === 0) {
      el.innerHTML = 'IndexedDB میں ابھی کوئی IERS/USNO فائل محفوظ نہیں ہے۔ اوپر بائیں <strong>امپورٹ آئیکون</strong> یا نیچے بٹن سے فائلیں امپورٹ کریں۔';
      return;
    }

    const lines = summary.present.map((p) => `<code>${p.name}</code> (${p.savedAt})`).join('<br>');
    el.innerHTML = `<strong>محفوظ شدہ فائلیں (${summary.count}/4)</strong> — آخری امپورٹ: <code>${summary.latestStr}</code><br>${lines}`;
  }

  // ================= 3. ہیلپ اور اسٹارٹ اپ پاپ اپ =================
  function closeMissingPrompt() {
    const b = document.getElementById('fm-startup-backdrop');
    if (b) b.classList.remove('open');
  }

  function closeHelpModal() {
    const b = document.getElementById('fm-help-backdrop');
    if (b) b.classList.remove('open');
  }

  function openHelpModal() {
    injectStyles();
    let backdrop = document.getElementById('fm-help-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'fm-help-backdrop';
      backdrop.className = 'fm-help-backdrop';
      backdrop.innerHTML = `
        <div class="fm-help-modal" role="dialog" aria-modal="true" aria-label="ایپ اور اوقات کی رہنمائی">
          <div class="fm-help-modal-hdr">
            <h3>اوقات کا ربط، ڈیٹا اور ایپ کا طریقۂ کار</h3>
            <button type="button" class="fm-help-close-x" id="fm-help-close-x" aria-label="بند کریں">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          <div class="fm-help-body">
            <div class="fm-help-sec">
              <h4>1. مختلف اوقات کی وضاحت اور باہمی ربط</h4>
              <ul>
                <li><strong>UTC (مربوط عالمی وقت):</strong> عام گھڑیوں کا معیاری وقت جو 1972ء سے لیپ سیکنڈز کے ذریعے زمین کی گردش کے قریب رکھا جاتا ہے۔</li>
                <li><strong>UT1 (عالمی گردشی وقت):</strong> زمین کی حقیقی محوری گردش پر مبنی وقت۔ ربط: <code>UT1 = UTC + DUT1</code> (جہاں <code>DUT1</code> ہمیشہ <code>±0.9s</code> کے اندر رہتا ہے)۔</li>
                <li><strong>TAI (بین الاقوامی ایٹمی وقت):</strong> بغیر کسی لیپ سیکنڈ کے مسلسل یکساں ایٹمی وقت۔ ربط: <code>TAI = UTC + LeapSec</code>۔</li>
                <li><strong>TT (ارضی وقت / Terrestrial Time):</strong> فلکیاتی تقویم (JDE) کا بنیادی یکساں پیمانہ۔ ربط: <code>TT = TAI + 32.184s</code> اور <code>TT = UT1 + ΔT</code>۔</li>
                <li><strong>ΔT (ڈیلٹا ٹی):</strong> ارضی وقت اور گردشی وقت کا فرق: <code>ΔT = LeapSec + 32.184 − DUT1</code>۔</li>
                <li><strong>TDB، TCG، TCB اور GPS:</strong> نظامِ شمسی اور زمین کے اضافیتی اوقات (<code>TDB − TT ≈ 1.657 ms·sin(g)</code>، اور <code>GPS = TAI − 19s</code>)۔</li>
              </ul>
            </div>

            <div class="fm-help-sec">
              <h4>2. ایپ کیسے کام کرتا ہے اور فائلیں کیسے لیتا ہے؟</h4>
              <ul>
                <li>فارمولے کے صفحے پر دیے گئے سرکاری لنکس سے چاروں سادہ ٹیکسٹ فائلیں (<code>historic_deltat.data</code>، <code>eopc04.1962-now</code>، <code>finals2000A.all</code>، <code>deltat.preds</code>) ڈاؤنلوڈ کریں۔</li>
                <li>اوپر بائیں <strong>امپورٹ آئیکون</strong> سے فائلیں منتخب کریں۔ ایپ فائل کے نام (<code>historic</code>، <code>c04</code>، <code>finals</code>، <code>preds</code>) سے خود پہچان لیتی ہے، چاہے <code>.txt</code> لگا ہو یا نہ لگا ہو۔</li>
                <li>امپورٹ شدہ فائلیں براؤزر کے <strong>IndexedDB</strong> (<code>ZijIersBundleDB</code>) میں مستقل محفوظ رہتی ہیں اور صرف سیٹنگز سے <strong>فیکٹری ری سیٹ</strong> کرنے پر صاف ہوتی ہیں۔</li>
                <li>ایپ کھلتے ہی انجن (<code>myIersEngine.js</code>) ان فائلوں کو پڑھ کر سیٹنگز (<code>DUT1</code>، <code>LeapSec</code>، <code>ΔT</code>) اور ٹائم اسکیل کو خودکار اپڈیٹ کر دیتا ہے۔ اگر آپ کسی خانے میں دستی قدر درج کریں تو ایپ آپ کی دستی قدر محفوظ رکھتی ہے۔</li>
              </ul>
            </div>

            <div class="fm-help-sec">
              <h4>3. کن تواریخ پر محفوظ ڈیٹا اور کب فارمولا چلتا ہے؟</h4>
              <ul>
                <li><strong>1657ء سے قبل (قدیم تاریخ):</strong> محفوظ رصد موجود نہیں، اس لیے <strong>NASA (Espenak &amp; Meeus) تاریخی فارمولا</strong> استعمال ہوتا ہے۔</li>
                <li><strong>1657ء تا 1971.5ء:</strong> محفوظ فائل <code>historic_deltat.data</code> (USNO مشاہداتی جدول) سے خطی اندراج (Linear Interpolation) کے ذریعے <code>ΔT</code> لیا جاتا ہے۔</li>
                <li><strong>1962ء تا حالیہ ماہ (قطعی دور):</strong> محفوظ فائل <code>eopc04.1962-now</code> (IERS حتمی رصد) کو پہلی ترجیح ملتی ہے؛ دن کے درمیانی اوقات کے لیے <code>LOD</code> کے ساتھ <strong>مکعبی ہرمِٹ اندراج (Cubic Hermite)</strong> استعمال ہوتا ہے۔</li>
                <li><strong>حالیہ ماہ تا تقریباً 1 سال آگے:</strong> جہاں <code>C04</code> ختم ہو وہاں <code>finals2000A.all</code> (پہلے مشاہداتی <code>I</code>، پھر پیش گوئی <code>P</code>) استعمال ہوتی ہے۔</li>
                <li><strong>1 سال سے چند سال آگے:</strong> <code>finals2000A.all</code> کے بعد <code>deltat.preds</code> (USNO قریبی پیش گوئی) سے قدر لی جاتی ہے۔</li>
                <li><strong>مستقبلِ بعید (یا فائلیں امپورٹ نہ ہونے پر):</strong> <strong>NASA (Espenak &amp; Meeus) فارمولا</strong> چلتا ہے، اور 2050ء تک محفوظ ڈیٹا کے آخری نقطے سے ہموار ربط رکھا جاتا ہے تاکہ کسی تاریخ پر اچانک فرق نہ آئے۔ <code>2027-05-20</code> کے بعد لیپ سیکنڈ <code>37s</code> پر مقفل رہتا ہے۔</li>
              </ul>
            </div>
          </div>
          <div class="fm-help-footer">
            <button type="button" class="fm-startup-btn primary" id="fm-help-close-btn" style="width:100%;">بند کریں</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);

      document.getElementById('fm-help-close-x').addEventListener('click', closeHelpModal);
      document.getElementById('fm-help-close-btn').addEventListener('click', closeHelpModal);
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

  function showMissingFilesPrompt() {
    injectStyles();
    let backdrop = document.getElementById('fm-startup-backdrop');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'fm-startup-backdrop';
      backdrop.className = 'fm-startup-backdrop';
      backdrop.innerHTML = `
        <div class="fm-startup-modal" role="dialog" aria-modal="true" aria-label="IERS فائلیں درکار">
          <h3>IERS / USNO فائلیں موجود نہیں</h3>
          <p>
            IndexedDB میں IERS/USNO فائلیں محفوظ نہیں ہیں۔ قطعی <strong>ΔT</strong>، <strong>DUT1</strong> اور <strong>EOP</strong> نتائج کے لیے چاروں فائلیں امپورٹ کریں (یا فارمولے کے صفحے سے ڈاؤنلوڈ کریں)۔
          </p>
          <div class="fm-startup-actions">
            <button type="button" class="fm-startup-btn primary" id="fm-startup-import-btn">ابھی امپورٹ کریں</button>
            <button type="button" class="fm-startup-btn" id="fm-startup-close-btn">بعد میں</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);

      document.getElementById('fm-startup-import-btn').addEventListener('click', () => {
        closeMissingPrompt();
        triggerImportPicker();
      });
      document.getElementById('fm-startup-close-btn').addEventListener('click', closeMissingPrompt);
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeMissingPrompt();
      });
    }
    backdrop.classList.add('open');
  }

  async function checkIndexedDbOnStartup() {
    if (startupChecked) return;
    startupChecked = true;

    const records = await loadAllImportedRecords();
    const summary = summarizeRecords(records);

    try {
      const syncedMeta = {};
      summary.present.forEach((p) => {
        syncedMeta[p.key] = { name: p.name, savedAt: p.savedAt, savedAtMs: p.savedAtMs };
      });
      if (summary.count > 0) {
        localStorage.setItem(META_STORAGE_KEY, JSON.stringify(syncedMeta));
      } else {
        localStorage.removeItem(META_STORAGE_KEY);
      }
    } catch (e) {}

    updateImportedStatusUI();

    if (summary.count === 0) {
      showMissingFilesPrompt();
      return;
    }

    const names = summary.present.map((p) => p.name).join('، ');
    notifyToast(`IndexedDB فائلیں (${summary.count}/4): ${names} | آخری امپورٹ: ${summary.latestStr}`);
  }

  function triggerImportPicker() {
    let picker = document.getElementById('fm-hidden-file-input');
    if (!picker) {
      picker = document.createElement('input');
      picker.type = 'file';
      picker.id = 'fm-hidden-file-input';
      picker.multiple = true;
      picker.hidden = true;
      picker.addEventListener('change', async () => {
        if (!picker.files || !picker.files.length) return;
        try {
          const res = await saveImportedFiles(picker.files);
          await updateImportedStatusUI();
          if (res.saved > 0) {
            const nowStr = formatLocalDateTime(new Date());
            const msg = res.saved === 1
              ? `1 IERS/USNO فائل محفوظ ہو گئی (${nowStr})`
              : `${res.saved} IERS/USNO فائلیں محفوظ ہو گئیں (${nowStr})`;
            notifyToast(msg);
            window.dispatchEvent(new CustomEvent('zij-iers-imported', { detail: getImportedMeta() }));
          }
          if (res.skipped.length > 0) {
            notifyToast('غیر متعلقہ فائل نظرانداز: ' + res.skipped.join(', '));
          }
        } catch (err) {
          notifyToast('فائل امپورٹ میں خرابی پیش آئی');
        } finally {
          picker.value = '';
        }
      });
      document.body.appendChild(picker);
    }
    picker.click();
  }

  function isFormulasPageActive() {
    if (window.currentAppPage === 'formulas') return true;
    const page = document.getElementById('page-formulas');
    return Boolean(page && page.classList.contains('active'));
  }

  function injectImportIconInHeader(pageKey) {
    const hdr = document.getElementById('fixedCardHeader');
    if (!hdr) return;

    const existingWrap = hdr.querySelector('.fm-hdr-actions');
    if (existingWrap) existingWrap.remove();
    const existingLegacy = hdr.querySelector('.fm-import-icon-btn');
    if (existingLegacy) existingLegacy.remove();

    const isFormulas = pageKey ? pageKey === 'formulas' : isFormulasPageActive();
    if (!isFormulas) return;

    const wrap = document.createElement('div');
    wrap.className = 'fm-hdr-actions';

    // 1. امپورٹ آئیکون بٹن
    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'fm-import-icon-btn';
    importBtn.title = 'IERS / USNO فائلیں امپورٹ کریں';
    importBtn.setAttribute('aria-label', 'IERS / USNO فائلیں امپورٹ کریں');
    importBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
        <polyline points="17 8 12 3 7 8"></polyline>
        <line x1="12" y1="3" x2="12" y2="15"></line>
      </svg>
    `;
    importBtn.addEventListener('click', triggerImportPicker);

    // 2. ہیلپ آئیکون بٹن (RTL ترتیب میں امپورٹ بٹن کے بائیں جانب)
    const helpBtn = document.createElement('button');
    helpBtn.type = 'button';
    helpBtn.className = 'fm-help-icon-btn';
    helpBtn.title = 'اوقات، ڈیٹا اور ایپ کی رہنمائی';
    helpBtn.setAttribute('aria-label', 'اوقات، ڈیٹا اور ایپ کی رہنمائی');
    helpBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"></circle>
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
        <line x1="12" y1="17" x2="12.01" y2="17"></line>
      </svg>
    `;
    helpBtn.addEventListener('click', openHelpModal);

    wrap.appendChild(importBtn);
    wrap.appendChild(helpBtn);

    const leftSlot = hdr.querySelector('.card-header-left');
    if (leftSlot) {
      leftSlot.appendChild(wrap);
    } else {
      hdr.appendChild(wrap);
    }
  }

  function buildFormulasPage() {
    const page = document.getElementById('page-formulas');
    if (!page || document.getElementById('fm-root')) {
      updateImportedStatusUI();
      return;
    }

    injectStyles();
    const root = document.createElement('div');
    root.id = 'fm-root';
    root.className = 'fm-root';

    const formulasHtml = FORMULA_CARDS.map((f) => `
      <div class="fm-card">
        <div class="fm-hdr">
          <span class="fm-title">${f.title}</span>
          <span class="fm-tag">${f.tag}</span>
        </div>
        <div class="fm-eq">${f.eq}</div>
        <div class="fm-note">${f.note}</div>
      </div>
    `).join('');

    const linksHtml = OFFICIAL_LINKS.map((item) => `
      <div class="fm-link-row">
        <div class="fm-link-meta">
          <strong>${item.title}</strong>
          <span>${item.desc}</span>
        </div>
        <a class="fm-dl" href="${item.url}" target="_blank" rel="noopener noreferrer" download="${item.title}">ڈاؤنلوڈ</a>
      </div>
    `).join('');

    const portalsHtml = OFFICIAL_PORTALS.map((p) => `
      <div class="fm-link-row">
        <div class="fm-link-meta">
          <strong>${p.title}</strong>
          <span class="fm-url-sub">${p.url}</span>
        </div>
        <a class="fm-dl" href="${p.url}" target="_blank" rel="noopener noreferrer">کھولیں</a>
      </div>
    `).join('');

    root.innerHTML = `
      <div class="fm-card">
        <div class="fm-hdr">
          <span class="fm-title">IERS / USNO فائلیں (ڈاؤنلوڈ اور امپورٹ)</span>
          <span class="fm-tag">IndexedDB</span>
        </div>
        <div class="fm-note">
          نیچے سے تازہ فائلیں ڈاؤنلوڈ کریں، پھر اوپر بائیں <strong>امپورٹ آئیکون</strong> یا نیچے دیے گئے بٹن سے ایپ میں محفوظ کر لیں (فیکٹری ری سیٹ تک محفوظ رہیں گی)۔
        </div>
        <div class="fm-status-line" id="fm-import-status">IndexedDB چیک ہو رہا ہے...</div>
        <button type="button" class="fm-btn-full" id="fm-import-btn-main">فائلیں امپورٹ کریں (IERS / USNO)</button>
      </div>

      <div class="fm-card">
        <div class="fm-hdr">
          <span class="fm-title">سرکاری ڈاؤنلوڈ لنکس</span>
          <span class="fm-tag">IERS / USNO</span>
        </div>
        <div class="fm-links">${linksHtml}</div>
      </div>

      <div class="fm-card">
        <div class="fm-hdr">
          <span class="fm-title">سرکاری ویب سائٹس (محفوظ لنکس)</span>
          <span class="fm-tag">Portals</span>
        </div>
        <div class="fm-links">${portalsHtml}</div>
      </div>

      ${formulasHtml}
    `;

    page.innerHTML = '';
    page.appendChild(root);

    const mainImportBtn = document.getElementById('fm-import-btn-main');
    if (mainImportBtn) {
      mainImportBtn.addEventListener('click', triggerImportPicker);
    }

    updateImportedStatusUI();
    injectImportIconInHeader();
  }

  function hookHostEvents() {
    if (window.ZijFields && typeof window.ZijFields.render === 'function' && !window.ZijFields.render._fmWrapped) {
      const orig = window.ZijFields.render;
      const wrapped = function () {
        const res = orig.apply(this, arguments);
        buildFormulasPage();
        return res;
      };
      wrapped._fmWrapped = true;
      window.ZijFields.render = wrapped;
    }

    if (typeof window.updateCardHeader === 'function' && !window.updateCardHeader._fmWrapped) {
      const origHdr = window.updateCardHeader;
      const wrappedHdr = function (pageKey) {
        const res = origHdr.apply(this, arguments);
        injectImportIconInHeader(pageKey);
        return res;
      };
      wrappedHdr._fmWrapped = true;
      window.updateCardHeader = wrappedHdr;
    }

    if (typeof window.confirmFactoryReset === 'function' && !window.confirmFactoryReset._fmWrapped) {
      const origReset = window.confirmFactoryReset;
      const wrappedReset = function () {
        const res = origReset.apply(this, arguments);
        clearImportedFiles();
        return res;
      };
      wrappedReset._fmWrapped = true;
      window.confirmFactoryReset = wrappedReset;
    }
  }

  function init() {
    hookHostEvents();
    buildFormulasPage();
    setTimeout(() => {
      hookHostEvents();
      injectImportIconInHeader();
      checkIndexedDbOnStartup();
    }, 500);
  }

  window.ZijIersStorage = {
    saveImportedFiles: saveImportedFiles,
    loadAllImportedFiles: loadAllImportedFiles,
    loadAllImportedRecords: loadAllImportedRecords,
    clearImportedFiles: clearImportedFiles,
    getImportedMeta: getImportedMeta,
    checkStatus: checkIndexedDbOnStartup
  };

  window.ZijFormulasPage = {
    links: OFFICIAL_LINKS,
    portals: OFFICIAL_PORTALS,
    render: buildFormulasPage,
    triggerImport: triggerImportPicker,
    openHelp: openHelpModal,
    closeHelp: closeHelpModal
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
