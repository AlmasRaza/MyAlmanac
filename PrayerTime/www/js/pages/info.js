/**
 * js/pages/info.js
 * صفحہ: حوالہ، IERS/USNO ڈیٹا امپورٹ اور درستگی کی تفصیل (#page-info)
 * - ٹائٹل بار (#fixedCardHeader) میں بائیں جانب امپورٹ SVG اور ہیلپ SVG آئیکون
 * - صفحے کے سب سے اوپر 5 امپورٹ شدہ فائلوں کے نام، تاریخ و وقت اور تازگی کا اسٹیٹس
 * - ایپ کھلنے پر جب تک پانچوں فائلیں مکمل نہ ہوں، بقیہ فائلوں کے لیے پاپ اپ (امپورٹ، ڈاؤنلوڈ، بعد میں)
 * - IndexedDB میں مستقل ذخیرہ (فیکٹری ری سیٹ پر خودکار صفائی)
 */
(function () {
  'use strict';

  const PAGE_KEY = 'info';
  const PAGE_ID = 'page-info';
  const STYLE_ID = 'almanac-info-style';
  const HDR_WRAP_ID = 'infoHeaderActions';
  const HELP_MODAL_ID = 'infoHelpModal';
  const ONBOARD_MODAL_ID = 'infoIersOnboardModal';

  const DB_NAME = 'ZijIersBundleDB';
  const STORE_NAME = 'raw_files';
  const META_STORAGE_KEY = 'tahqiqi_iers_imported_meta_v1';
  const STALE_DAYS_LIMIT = 30;

  const SCHEMA_THEME = (window.ALMANAC_SCHEMA && window.ALMANAC_SCHEMA[PAGE_KEY] && window.ALMANAC_SCHEMA[PAGE_KEY].theme) || {};
  const THEME = {
    accent: SCHEMA_THEME.color || '#0d9488',
    accentDark: '#5eead4',
    tint: SCHEMA_THEME.tint || 'rgba(13, 148, 136, 0.1)',
    border: SCHEMA_THEME.border || 'rgba(13, 148, 136, 0.35)'
  };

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
    },
    {
      key: 'leap',
      title: 'Leap_Second.dat',
      desc: 'لیپ سیکنڈز جدول (TAI − UTC، 1972 تا حال) — IERS',
      url: 'https://hpiers.obspm.fr/iers/bul/bulc/Leap_Second.dat'
    }
  ];

  function notify(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatLocalDateTime(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1048576).toFixed(2) + ' MB';
  }

  function detectSlotKey(filename) {
    const lower = String(filename || '').toLowerCase();
    if (lower.includes('historic')) return 'historic';
    if (lower.includes('c04')) return 'c04';
    if (lower.includes('finals')) return 'finals';
    if (lower.includes('preds')) return 'preds';
    if (lower.includes('leap')) return 'leap';
    return null;
  }

  function dispatchIersChange(meta) {
    const detail = meta || {};
    window.dispatchEvent(new CustomEvent('almanac:iers-imported', { detail }));
    window.dispatchEvent(new CustomEvent('zij-iers-imported', { detail }));
    const iers = window.ZijIersEngine || window.AlmanacIersEngine;
    if (iers && typeof iers.reloadFromStorage === 'function') {
      iers.reloadFromStorage();
    }
  }

  function goToInfoPage() {
    if (typeof window.switchAppPage === 'function') {
      window.switchAppPage(PAGE_KEY);
      return;
    }
    const navBtn = document.querySelector(`[data-page="${PAGE_KEY}"]`);
    if (navBtn && typeof navBtn.click === 'function') {
      navBtn.click();
    }
  }

  // ================= IndexedDB ذخیرہ =================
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
        key,
        name: file.name,
        size: file.size,
        text,
        savedAt: savedAtStr,
        savedAtMs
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

    return { saved: savedEntries.length, skipped };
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
    dispatchIersChange({});
  }

  function getImportedMeta() {
    try {
      return JSON.parse(localStorage.getItem(META_STORAGE_KEY) || '{}');
    } catch (e) {
      return {};
    }
  }

  function getAgeInfo(savedAtMs, key) {
    if (!savedAtMs) return { days: 0, isStale: false, label: 'تازہ' };
    const days = Math.max(0, Math.floor((Date.now() - savedAtMs) / 86400000));
    const isStale = key !== 'historic' && key !== 'leap' && days >= STALE_DAYS_LIMIT;
    const label = days === 0 ? 'آج امپورٹ شدہ' : `${days} دن پہلے`;
    return { days, isStale, label };
  }

  async function updateImportedStatusUI() {
    const listEl = document.getElementById('info-iers-list');
    const badgeEl = document.getElementById('info-iers-count');
    const summaryEl = document.getElementById('info-iers-summary');
    if (!listEl || !badgeEl || !summaryEl) return;

    const records = await loadAllImportedRecords();
    const order = ['historic', 'c04', 'finals', 'preds', 'leap'];
    const present = order.filter((k) => records[k]);

    badgeEl.textContent = `${present.length}/5 فائلیں`;

    if (present.length === 0) {
      summaryEl.innerHTML = 'ابھی کوئی IERS/USNO فائل امپورٹ نہیں کی گئی۔ اوپر بائیں <strong>امپورٹ آئیکون</strong> سے فائلیں شامل کریں۔';
      listEl.innerHTML = '';
      return;
    }

    let latestMs = 0;
    let latestStr = '—';
    let anyStale = false;

    const rowsHtml = present.map((k) => {
      const rec = records[k];
      const ms = Number(rec.savedAtMs) || 0;
      if (ms >= latestMs) {
        latestMs = ms;
        latestStr = rec.savedAt || '—';
      }
      const age = getAgeInfo(ms, k);
      if (age.isStale) anyStale = true;
      const statusClass = age.isStale ? 'is-stale' : 'is-fresh';
      const statusText = age.isStale ? `پرانی (${age.days} دن)` : age.label;

      return `
        <div class="info-file-row">
          <div class="info-file-main">
            <strong class="info-file-name">${escapeHtml(rec.name || k)}</strong>
            <span class="info-file-meta" dir="ltr">${escapeHtml(rec.savedAt || '—')} · ${formatBytes(rec.size)}</span>
          </div>
          <span class="info-age-pill ${statusClass}">${statusText}</span>
        </div>
      `;
    }).join('');

    summaryEl.innerHTML = anyStale
      ? `آخری امپورٹ: <code class="info-code-pill">${escapeHtml(latestStr)}</code> — <strong>تنبیہ:</strong> بعض فائلیں ${STALE_DAYS_LIMIT} دن سے پرانی ہیں، تازہ ورژن امپورٹ کریں۔`
      : `آخری امپورٹ: <code class="info-code-pill">${escapeHtml(latestStr)}</code> — تمام محفوظ شدہ فائلیں درست اور فعال ہیں۔`;

    listEl.innerHTML = rowsHtml;
  }

  function triggerImportPicker() {
    let picker = document.getElementById('info-iers-file-input');
    if (!picker) {
      picker = document.createElement('input');
      picker.type = 'file';
      picker.id = 'info-iers-file-input';
      picker.multiple = true;
      picker.hidden = true;
      picker.addEventListener('change', async () => {
        if (!picker.files || !picker.files.length) return;
        try {
          const res = await saveImportedFiles(picker.files);
          await updateImportedStatusUI();
          if (res.saved > 0) {
            closeOnboardModal();
            const nowStr = formatLocalDateTime(new Date());
            notify(res.saved === 1
              ? `1 IERS/USNO فائل محفوظ ہو گئی (${nowStr})`
              : `${res.saved} IERS/USNO فائلیں محفوظ ہو گئیں (${nowStr})`);
            dispatchIersChange(getImportedMeta());
          }
          if (res.skipped.length > 0) {
            notify('غیر متعلقہ فائل نظرانداز: ' + res.skipped.join(', '));
          }
        } catch (err) {
          notify('فائل امپورٹ میں خرابی پیش آئی');
        } finally {
          picker.value = '';
        }
      });
      document.body.appendChild(picker);
    }
    picker.click();
  }

  // ================= پہلی بار آمد (Onboarding) پاپ اپ =================
  function closeOnboardModal() {
    const b = document.getElementById(ONBOARD_MODAL_ID);
    if (b) b.classList.remove('open');
  }

  function renderOnboardContent(missingLinks) {
    const leadEl = document.getElementById('infoOnboardLead');
    const listEl = document.getElementById('infoOnboardList');
    if (!leadEl || !listEl) return;

    const total = OFFICIAL_LINKS.length;
    const presentCount = total - missingLinks.length;

    if (presentCount === 0) {
      leadEl.innerHTML = 'ابھی <strong>IndexedDB</strong> میں کوئی IERS/USNO فائل محفوظ نہیں۔ انتہائی درست <code>ΔT</code> اور <code>DUT1</code> کے لیے درج ذیل 5 سرکاری فائلیں ڈاؤنلوڈ کر کے امپورٹ کریں (ان کے بغیر بھی ایپ معیاری فارمولے پر کام کرتی رہے گی):';
    } else {
      leadEl.innerHTML = `<strong>IndexedDB</strong> میں <strong>${presentCount}/${total}</strong> فائلیں محفوظ ہیں، بقیہ <strong>${missingLinks.length}</strong> فائلیں امپورٹ کرنا باقی ہیں:`;
    }

    listEl.innerHTML = missingLinks.map((item) =>
      `<li><code>${item.title}</code> — ${item.desc}</li>`
    ).join('');
  }

  function openOnboardModal(missingLinks) {
    injectStyles();
    const items = Array.isArray(missingLinks) && missingLinks.length ? missingLinks : OFFICIAL_LINKS;
    let backdrop = document.getElementById(ONBOARD_MODAL_ID);
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = ONBOARD_MODAL_ID;
      backdrop.className = 'info-help-backdrop';
      backdrop.innerHTML = `
        <div class="info-help-modal" role="dialog" aria-modal="true" aria-label="IERS اور USNO فائلیں امپورٹ کریں">
          <div class="info-help-hdr">
            <h3>IERS / USNO ڈیٹا فائلیں امپورٹ کریں</h3>
            <button type="button" class="info-help-close" id="infoOnboardCloseX" aria-label="بند کریں">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          <div class="info-help-body">
            <div class="info-onboard-lead" id="infoOnboardLead"></div>
            <div class="info-help-sec">
              <ul id="infoOnboardList"></ul>
            </div>
          </div>
          <div class="info-onboard-footer">
            <button type="button" class="info-ob-btn is-primary" id="infoOnboardImportBtn">امپورٹ</button>
            <button type="button" class="info-ob-btn is-outline" id="infoOnboardDlBtn">ڈاؤنلوڈ</button>
            <button type="button" class="info-ob-btn is-muted" id="infoOnboardLaterBtn">بعد میں</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);

      document.getElementById('infoOnboardCloseX').addEventListener('click', closeOnboardModal);
      document.getElementById('infoOnboardLaterBtn').addEventListener('click', closeOnboardModal);
      document.getElementById('infoOnboardImportBtn').addEventListener('click', () => {
        triggerImportPicker();
      });
      document.getElementById('infoOnboardDlBtn').addEventListener('click', () => {
        closeOnboardModal();
        goToInfoPage();
        notify('نیچے دیے گئے لنکس سے بقیہ فائلیں ڈاؤنلوڈ کریں');
      });

      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeOnboardModal();
      });
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('open')) {
          e.preventDefault();
          e.stopPropagation();
          closeOnboardModal();
        }
      }, true);
    }
    renderOnboardContent(items);
    backdrop.classList.add('open');
  }

  async function checkAndShowOnboardModal() {
    try {
      const records = await loadAllImportedRecords();
      const missingLinks = OFFICIAL_LINKS.filter((item) => !records[item.key]);
      if (missingLinks.length > 0) {
        openOnboardModal(missingLinks);
      }
    } catch (e) {}
  }

  // ================= ہیلپ پاپ اپ =================
  function closeHelpModal() {
    const b = document.getElementById(HELP_MODAL_ID);
    if (b) b.classList.remove('open');
  }

  function openHelpModal() {
    injectStyles();
    let backdrop = document.getElementById(HELP_MODAL_ID);
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = HELP_MODAL_ID;
      backdrop.className = 'info-help-backdrop';
      backdrop.innerHTML = `
        <div class="info-help-modal" role="dialog" aria-modal="true" aria-label="IERS فائلیں اور اوقات کی رہنمائی">
          <div class="info-help-hdr">
            <h3>IERS/USNO فائلیں اور ΔT کی کارکردگی</h3>
            <button type="button" class="info-help-close" id="infoHelpCloseX" aria-label="بند کریں">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          <div class="info-help-body">
            <div class="info-help-sec">
              <h4>1. پانچوں فائلوں کا کردار اور دورانیہ</h4>
              <ul>
                <li><code>historic_deltat.data</code> (1657 تا 1971.5 — USNO): تاریخی مشاہداتی ΔT جدول۔</li>
                <li><code>eopc04.1962-now</code> (1962 تا حال — IERS): حتمی روزانہ EOP C04 ریکارڈ؛ <code>DUT1</code> اور <code>LOD</code> سے قطعی اندراج۔</li>
                <li><code>finals2000A.all</code> (حالیہ ماہ تا +1 سال — USNO): روزانہ Bulletin A مشاہدات اور ایک سالہ پیش گوئی۔</li>
                <li><code>deltat.preds</code> (+1 سال تا چند سال — USNO): قریبی مستقبل کی ΔT پیش گوئی۔</li>
                <li><code>Leap_Second.dat</code> (1972 تا حال — IERS): سرکاری لیپ سیکنڈز جدول (<code>TAI − UTC</code>)۔</li>
                <li>1657ء سے قبل اور مستقبلِ بعید میں <strong>NASA (Espenak &amp; Meeus)</strong> فارمولا خودکار چلتا ہے۔</li>
              </ul>
            </div>

            <div class="info-help-sec">
              <h4>2. اوقات کا باہمی ربط</h4>
              <ul>
                <li><code>UT1 = UTC + DUT1</code> (زمین کی حقیقی گردش؛ <code>DUT1</code> عام طور پر <code>±0.9s</code> میں رہتا ہے)۔</li>
                <li><code>TAI = UTC + LeapSec</code> اور <code>TT = TAI + 32.184s</code>۔</li>
                <li><code>ΔT = LeapSec + 32.184 − DUT1</code>۔</li>
              </ul>
            </div>

            <div class="info-help-sec">
              <h4>3. آٹو اور مینول موڈ میں ΔT کا اصول</h4>
              <ul>
                <li><strong>آٹو موڈ (ہرا):</strong> ΔT ہمیشہ امپورٹ شدہ فائلوں / ماڈل سے خودکار نکلتا ہے؛ <code>localStorage</code> کا محفوظ ΔT استعمال نہیں ہوتا۔</li>
                <li><strong>مینول موڈ (پیلا):</strong> سیٹنگز میں موجود <strong>ΔT سوئچ</strong> اگر <em>دستی (Manual)</em> پر ہو تو محفوظ کردہ ΔT لاگو ہوگا، اور اگر <em>خودکار (Auto)</em> پر ہو تو منتخب تاریخ کے مطابق خودکار حساب ہوگا۔</li>
                <li>امپورٹ کی گئی فائلیں براؤزر کے <strong>IndexedDB</strong> میں محفوظ رہتی ہیں اور صرف <strong>فیکٹری ری سیٹ</strong> سے صاف ہوتی ہیں۔</li>
              </ul>
            </div>
          </div>
          <div class="info-help-footer">
            <button type="button" class="info-help-ok" id="infoHelpCloseBtn">ٹھیک ہے</button>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);

      document.getElementById('infoHelpCloseX').addEventListener('click', closeHelpModal);
      document.getElementById('infoHelpCloseBtn').addEventListener('click', closeHelpModal);
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeHelpModal();
      });
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop.classList.contains('open')) {
          e.preventDefault();
          e.stopPropagation();
          closeHelpModal();
        }
      }, true);
    }
    backdrop.classList.add('open');
  }

  // ================= ٹائٹل بار کے آئیکونز =================
  function isInfoPageActive(pageKey) {
    if (pageKey) return pageKey === PAGE_KEY;
    if (window.currentAppPage === PAGE_KEY) return true;
    const page = document.getElementById(PAGE_ID);
    return Boolean(page && page.classList.contains('active'));
  }

  function syncHeaderActions(pageKey) {
    const hdr = document.getElementById('fixedCardHeader');
    if (!hdr) return;

    const existing = document.getElementById(HDR_WRAP_ID);
    if (!isInfoPageActive(pageKey)) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const wrap = document.createElement('div');
    wrap.id = HDR_WRAP_ID;
    wrap.className = 'info-hdr-actions';

    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'info-hdr-icon-btn';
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

    const helpBtn = document.createElement('button');
    helpBtn.type = 'button';
    helpBtn.className = 'info-hdr-icon-btn';
    helpBtn.title = 'امپورٹ شدہ فائلوں اور ΔT کی رہنمائی';
    helpBtn.setAttribute('aria-label', 'رہنمائی');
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
    if (leftSlot) leftSlot.appendChild(wrap);
    else hdr.appendChild(wrap);
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #page-info {
        --zij-accent: ${THEME.accent};
        --zij-tint: ${THEME.tint};
        --zij-border: ${THEME.border};
      }

      .info-hdr-actions {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .info-hdr-icon-btn {
        width: 29px;
        height: 28px;
        padding: 0;
        border-radius: 8px;
        border: 1px solid ${THEME.border};
        background: var(--bg-surface);
        color: ${THEME.accent};
        display: grid;
        place-items: center;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
      }

      [data-theme="dark"] .info-hdr-icon-btn { color: ${THEME.accentDark}; }

      .info-hdr-icon-btn:hover {
        background: ${THEME.accent};
        border-color: ${THEME.accent};
        color: #ffffff;
      }

      .info-hdr-icon-btn:active { transform: scale(0.92); }

      .info-card-block {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 13px;
        padding: 11px 13px;
        font-size: 0.84rem;
        line-height: 1.68;
        color: var(--text-primary);
      }

      .info-iers-card { border: 1.3px solid ${THEME.border}; }

      .info-card-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-bottom: 6px;
        margin-bottom: 7px;
        border-bottom: 1px dashed var(--border-color);
      }

      .info-card-title {
        font-size: 0.86rem;
        font-weight: 700;
        color: var(--text-primary);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .info-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: ${THEME.accent};
        flex-shrink: 0;
      }

      .info-count-pill {
        font-size: 0.72rem;
        font-weight: 700;
        padding: 1px 9px;
        border-radius: 999px;
        background: ${THEME.tint};
        border: 1px solid ${THEME.border};
        color: ${THEME.accent};
        white-space: nowrap;
      }

      [data-theme="dark"] .info-count-pill { color: ${THEME.accentDark}; }

      .info-iers-summary {
        font-size: 0.79rem;
        color: var(--text-secondary);
        margin-bottom: 7px;
      }

      .info-files-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .info-file-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 9px;
        border-radius: 9px;
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        min-width: 0;
      }

      .info-file-main {
        min-width: 0;
        flex: 1 1 auto;
      }

      .info-file-name {
        display: block;
        font-family: var(--font-mono);
        font-size: 0.78rem;
        direction: ltr;
        text-align: left;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .info-file-meta {
        display: block;
        font-family: var(--font-mono);
        font-size: 0.7rem;
        color: var(--text-muted);
        text-align: left;
      }

      .info-age-pill {
        flex-shrink: 0;
        font-size: 0.7rem;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        white-space: nowrap;
      }

      .info-age-pill.is-fresh {
        background: rgba(5, 150, 105, 0.12);
        color: #047857;
        border: 1px solid rgba(5, 150, 105, 0.3);
      }

      [data-theme="dark"] .info-age-pill.is-fresh { color: #6ee7b7; }

      .info-age-pill.is-stale {
        background: rgba(217, 119, 6, 0.14);
        color: #b45309;
        border: 1px solid rgba(217, 119, 6, 0.38);
      }

      [data-theme="dark"] .info-age-pill.is-stale { color: #fcd34d; }

      .info-dl-links {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-top: 8px;
      }

      .info-dl-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 9px;
        border-radius: 9px;
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        min-width: 0;
      }

      .info-dl-meta {
        min-width: 0;
        flex: 1 1 auto;
      }

      .info-dl-meta strong {
        display: block;
        font-family: var(--font-mono);
        font-size: 0.78rem;
        direction: ltr;
        text-align: left;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .info-dl-meta span {
        display: block;
        font-size: 0.73rem;
        color: var(--text-muted);
      }

      .info-dl-btn {
        flex-shrink: 0;
        padding: 4px 10px;
        border-radius: 8px;
        background: ${THEME.accent};
        color: #ffffff;
        font-size: 0.74rem;
        font-weight: 700;
        text-decoration: none;
        white-space: nowrap;
      }

      .info-card-hero { border-right: 4px solid #6b1414; }

      .info-hero-title {
        font-size: 0.98rem;
        font-weight: 700;
        color: #6b1414;
      }

      [data-theme="dark"] .info-card-hero { border-right-color: #f87171; }
      [data-theme="dark"] .info-hero-title { color: #fca5a5; }

      .info-ltr { direction: ltr; text-align: left; }

      .info-code-pill {
        display: inline-block;
        font-family: var(--font-mono);
        font-size: 0.75rem;
        padding: 1px 6px;
        border-radius: 6px;
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        color: var(--primary);
        direction: ltr;
      }

      .info-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
        gap: 10px;
        margin-top: 10px;
      }

      .info-sub-card {
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        border-radius: 10px;
        padding: 9px 10px;
        overflow-x: auto;
      }

      .info-sub-title {
        display: block;
        font-size: 0.82rem;
        font-weight: 700;
        margin-bottom: 6px;
      }

      table.info-mini-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.77rem;
        font-family: var(--font-mono);
        font-variant-numeric: tabular-nums;
      }

      table.info-mini-table th,
      table.info-mini-table td {
        border: 1px solid var(--border-color);
        padding: 4px 7px;
        text-align: left;
        white-space: nowrap;
      }

      table.info-mini-table th {
        background: var(--bg-input);
        color: var(--text-secondary);
      }

      .info-help-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.62);
        backdrop-filter: blur(3px);
        -webkit-backdrop-filter: blur(3px);
        z-index: 260;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 14px;
      }

      .info-help-backdrop.open { display: flex; }

      .info-help-modal {
        width: 100%;
        max-width: 500px;
        max-height: 84dvh;
        display: flex;
        flex-direction: column;
        background: var(--bg-surface);
        color: var(--text-primary);
        border: 1.5px solid ${THEME.border};
        border-radius: 16px;
        box-shadow: var(--shadow-modal);
        overflow: hidden;
      }

      .info-help-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 11px 14px;
        border-bottom: 1px solid var(--border-color);
        background: ${THEME.tint};
      }

      .info-help-hdr h3 {
        margin: 0;
        font-size: 0.94rem;
        color: ${THEME.accent};
      }

      [data-theme="dark"] .info-help-hdr h3 { color: ${THEME.accentDark}; }

      .info-help-close {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        border: 1px solid var(--border-color);
        background: var(--bg-surface);
        color: var(--text-primary);
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .info-help-body {
        padding: 12px 14px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        font-size: 0.81rem;
        line-height: 1.7;
        color: var(--text-secondary);
      }

      .info-onboard-lead {
        font-size: 0.82rem;
        color: var(--text-primary);
      }

      .info-help-sec {
        background: var(--bg-input);
        border: 1px solid var(--border-color);
        border-radius: 11px;
        padding: 9px 11px;
      }

      .info-help-sec h4 {
        margin: 0 0 6px;
        font-size: 0.85rem;
        color: ${THEME.accent};
      }

      [data-theme="dark"] .info-help-sec h4 { color: ${THEME.accentDark}; }

      .info-help-sec ul {
        margin: 0;
        padding: 0 16px 0 0;
      }

      .info-help-sec li { margin-bottom: 5px; }
      .info-help-sec li:last-child { margin-bottom: 0; }
      .info-help-sec code,
      .info-onboard-lead code {
        font-family: var(--font-mono);
        direction: ltr;
        display: inline-block;
        padding: 0 4px;
        border-radius: 4px;
        background: ${THEME.tint};
        color: var(--text-primary);
        font-size: 0.74rem;
      }

      .info-help-footer {
        padding: 10px 14px;
        border-top: 1px solid var(--border-color);
      }

      .info-help-ok {
        width: 100%;
        height: 38px;
        border: none;
        border-radius: 10px;
        background: ${THEME.accent};
        color: #ffffff;
        font-family: var(--font-urdu);
        font-size: 0.88rem;
        font-weight: 700;
        cursor: pointer;
      }

      .info-onboard-footer {
        padding: 10px 14px;
        border-top: 1px solid var(--border-color);
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
      }

      .info-ob-btn {
        height: 36px;
        border-radius: 10px;
        font-family: var(--font-urdu);
        font-size: 0.82rem;
        font-weight: 700;
        cursor: pointer;
        transition: filter 0.15s ease, transform 0.1s ease;
      }

      .info-ob-btn:active { transform: scale(0.95); }

      .info-ob-btn.is-primary {
        border: 1px solid ${THEME.accent};
        background: ${THEME.accent};
        color: #ffffff;
      }

      .info-ob-btn.is-outline {
        border: 1.3px solid ${THEME.border};
        background: ${THEME.tint};
        color: ${THEME.accent};
      }

      [data-theme="dark"] .info-ob-btn.is-outline { color: ${THEME.accentDark}; }

      .info-ob-btn.is-muted {
        border: 1px solid var(--border-color);
        background: var(--bg-input);
        color: var(--text-secondary);
      }
    `;
    document.head.appendChild(style);
  }

  function render() {
    const container = document.getElementById(PAGE_ID);
    if (!container) return;

    injectStyles();

    const dlHtml = OFFICIAL_LINKS.map((item) => `
      <div class="info-dl-row">
        <div class="info-dl-meta">
          <strong>${item.title}</strong>
          <span>${item.desc}</span>
        </div>
        <a class="info-dl-btn" href="${item.url}" target="_blank" rel="noopener noreferrer" download="${item.title}">ڈاؤنلوڈ</a>
      </div>
    `).join('');

    container.innerHTML = `
      <div class="info-card-block info-iers-card">
        <div class="info-card-hdr">
          <span class="info-card-title">
            <span class="info-dot" aria-hidden="true"></span>
            <span>امپورٹ شدہ IERS / USNO فائلیں (IndexedDB)</span>
          </span>
          <span class="info-count-pill" id="info-iers-count">0/5 فائلیں</span>
        </div>
        <div class="info-iers-summary" id="info-iers-summary">IndexedDB چیک ہو رہا ہے...</div>
        <div class="info-files-list" id="info-iers-list"></div>
        <div class="info-dl-links">${dlHtml}</div>
      </div>

      <div class="info-card-block info-card-hero">
        <strong class="info-hero-title">تحقیق ریسرچ گروپ</strong> &mdash; صلوا علی الحبیب صلی اللہ علیٰ محمد ﷺ<br>
        یہ مکمل آف لائن فلکیاتی المینک اور تحقیقی اوقاتِ نماز ایپ <strong>جین میئس (Jean Meeus)</strong> کی کتاب <em>Astronomical Algorithms</em> کے مستند فارمولوں پر مبنی ہے۔
        اوقاتِ نماز، طلوع و غروب (شمس و قمر)، سمتِ قبلہ، رویتِ ہلال، تحویلِ بروج، نیا چاند اور سالانہ جدول تمام حسابات تکراری (Iterative) و دوری سیریز کے ذریعے انجام پاتے ہیں۔
      </div>

      <div class="info-card-block info-ltr">
        <div>
          <strong>&Delta;T (= TT &minus; UT1):</strong>
          <code class="info-code-pill">&Delta;T = 32.184s + (TAI &minus; UTC) &minus; DUT1</code>
        </div>
        <div style="margin-top:6px;color:var(--text-secondary);">
          Errors in &Delta;T have a greater influence on Moon coordinates than on Sun coordinates. An accuracy of &plusmn;1s is sufficient for most applications.
          In illumination, <strong>(+)</strong> indicates waxing and <strong>(&minus;)</strong> indicates waning.
        </div>

        <div class="info-grid">
          <div class="info-sub-card">
            <span class="info-sub-title">Historical &Delta;T Reference</span>
            <table class="info-mini-table">
              <thead>
                <tr><th>Epoch</th><th>&Delta;T</th><th>Epoch</th><th>&Delta;T</th></tr>
              </thead>
              <tbody>
                <tr><td>1970.0</td><td>+40.2s</td><td>2000.0</td><td>+63.8s</td></tr>
                <tr><td>1975.0</td><td>+45.5s</td><td>2005.0</td><td>+64.7s</td></tr>
                <tr><td>1980.0</td><td>+50.5s</td><td>2010.0</td><td>+66.1s</td></tr>
                <tr><td>1985.0</td><td>+54.3s</td><td>2015.0</td><td>+67.6s</td></tr>
                <tr><td>1990.0</td><td>+56.9s</td><td>2021.6</td><td>+69.3s</td></tr>
                <tr><td>1995.0</td><td>+60.8s</td><td>2026.0</td><td>~+69.1s</td></tr>
              </tbody>
            </table>
          </div>

          <div class="info-sub-card">
            <span class="info-sub-title">Approximate Accuracy</span>
            <table class="info-mini-table">
              <thead>
                <tr><th>Quantity</th><th>Accuracy</th></tr>
              </thead>
              <tbody>
                <tr><td>Sun GHA, SHA, Dec / GHA Aries</td><td>&plusmn;1&Prime;</td></tr>
                <tr><td>Moon GHA, SHA / Lunar Distance</td><td>&plusmn;10&Prime;</td></tr>
                <tr><td>Moon Dec</td><td>&plusmn;5&Prime;</td></tr>
                <tr><td>Polaris GHA, SHA / Dec</td><td>&plusmn;2&Prime; / &plusmn;1&Prime;</td></tr>
                <tr><td>HP, SD / Equation of Time</td><td>&plusmn;0.1&Prime; / &plusmn;0.1s</td></tr>
                <tr><td>GAST, GMST, Eq. of Equinoxes</td><td>&plusmn;0.001s</td></tr>
                <tr><td>Nutation (&Delta;&psi;, &Delta;&epsilon;) &amp; Obliquity</td><td>&plusmn;0.001&Prime;</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    updateImportedStatusUI();
    syncHeaderActions();
  }

  function bindEvents() {
    window.addEventListener('almanac:pagechange', (e) => {
      syncHeaderActions(e.detail && e.detail.page);
    });
    window.addEventListener('almanac:factoryreset', () => {
      clearImportedFiles();
    });
  }

  function init() {
    render();
    bindEvents();
    setTimeout(checkAndShowOnboardModal, 350);
  }

  const storageApi = {
    saveImportedFiles,
    loadAllImportedFiles,
    loadAllImportedRecords,
    clearImportedFiles,
    getImportedMeta,
    refreshUI: updateImportedStatusUI
  };

  window.AlmanacIersStorage = storageApi;
  window.ZijIersStorage = storageApi;

  window.AlmanacPages = window.AlmanacPages || {};
  window.AlmanacPages.info = {
    key: PAGE_KEY,
    fieldNames: [],
    links: OFFICIAL_LINKS,
    render,
    triggerImport: triggerImportPicker,
    openHelp: openHelpModal,
    closeHelp: closeHelpModal,
    openOnboard: openOnboardModal,
    closeOnboard: closeOnboardModal,
    syncHeader: syncHeaderActions,
    clear: function () {},
    update: function () {}
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
