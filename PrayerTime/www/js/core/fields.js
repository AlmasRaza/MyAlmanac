/**
 * js/core/fields.js
 * یونیورسل فیلڈ بلڈر انجن (Schema-Driven)
 * - window.ALMANAC_SCHEMA (js/core/fields-schema.js) سے تمام معیاری صفحات خودکار رینڈر کرتا ہے
 * - secCol: true/false، spanFull، textarea، select، burjId اور inline بٹن کی مکمل سپورٹ
 * - ان پٹ خانوں پر AlmanacParsers.parseAndFormatField کا خودکار ربط (blur / Enter)
 * - کلپ بورڈ کاپی اور صاف (clearContainerInputs) میں <select> کی ڈیفالٹ قدر کی درست بحالی
 */
(function () {
  'use strict';

  function notify(msg) {
    if (!msg) return;
    if (typeof window.showYellowToast === 'function') {
      window.showYellowToast(msg);
    } else if (typeof window.showCardToast === 'function') {
      window.showCardToast(msg);
    }
  }

  function copyValue(text, el) {
    if (text === null || text === undefined) return;
    const str = String(text).trim();
    if (!str) return;

    const done = () => notify('کاپی: ' + (str.length > 36 ? str.slice(0, 36) + '…' : str));
    const fallback = () => {
      try {
        if (el && typeof el.select === 'function') {
          el.focus();
          el.select();
        }
        if (document.execCommand('copy')) done();
      } catch (e) {}
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(str).then(done).catch(fallback);
    } else {
      fallback();
    }
  }

  // ان پٹ خانے پر parsers.js کا خودکار ربط
  function bindSmartParser(control, cfg) {
    if (!control || cfg.inputType === 'select' || cfg.disableParser) return;
    const handleCommit = () => {
      if (!window.AlmanacParsers || typeof window.AlmanacParsers.parseAndFormatField !== 'function') return;
      const dec = window.AlmanacParsers.parseAndFormatField(control, {
        kind: cfg.kind || cfg.dataType || 'number',
        dataType: cfg.dataType || (cfg.kind === 'lat' || cfg.kind === 'lon' ? 'angle' : 'number'),
        label: cfg.label || cfg.name,
        min: cfg.min,
        max: cfg.max,
        required: Boolean(cfg.required),
        formatBack: cfg.formatBack !== false,
        revertOnInvalid: Boolean(cfg.revertOnInvalid),
        notifyOnAdjust: cfg.notifyOnAdjust !== false
      });
      if (Number.isFinite(dec) && typeof cfg.onCommit === 'function') {
        cfg.onCommit(dec, control);
      }
    };

    control.addEventListener('blur', handleCommit);
    control.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleCommit();
        if (typeof window.Main === 'function' && cfg.recalcOnEnter !== false) {
          window.Main();
        }
      }
    });
  }

  function makeTextareaBlock(cfg) {
    const wrap = document.createElement('div');
    wrap.className = 'zij-textarea-wrap span-full';

    const ta = document.createElement('textarea');
    ta.id = cfg.id || ('out-' + cfg.name);
    ta.name = cfg.name || cfg.id || 'log';
    ta.className = 'zij-log-textarea' + (cfg.urdu ? ' has-urdu' : '');
    ta.readOnly = cfg.readonly !== false && cfg.mode !== 'input';
    ta.rows = cfg.rows || 14;
    ta.placeholder = cfg.placeholder || cfg.label || '';
    ta.setAttribute('form', cfg.form || (cfg.mode === 'input' ? 'InForm' : 'OutForm'));
    ta.setAttribute('aria-label', cfg.label || cfg.name || 'متن');
    if (cfg.dir) ta.dir = cfg.dir;
    if (cfg.defaultValue !== undefined) {
      ta.value = String(cfg.defaultValue);
      ta.defaultValue = ta.value;
      ta.dataset.defaultValue = ta.value;
    }

    if (ta.readOnly) {
      ta.title = 'کاپی کرنے کے لیے ڈبل کلک کریں';
      ta.addEventListener('dblclick', () => copyValue(ta.value, ta));
    }

    wrap.appendChild(ta);
    return wrap;
  }

  function makeStrip(cfg) {
    if (cfg.kind === 'textarea' || cfg.inputType === 'textarea') {
      return makeTextareaBlock(cfg);
    }

    const isInput = cfg.mode === 'input';
    const strip = document.createElement('div');
    strip.className = 'zij-field-strip' + (cfg.spanFull ? ' span-full' : '');

    const tag = document.createElement('span');
    tag.className = 'zij-eng-tag' + (cfg.wideTag ? ' wide-tag' : '');
    tag.textContent = cfg.sym || '';
    tag.title = cfg.label || '';
    tag.setAttribute('role', 'button');
    tag.setAttribute('tabindex', '0');
    tag.addEventListener('click', () => notify(cfg.label));
    tag.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        notify(cfg.label);
      }
    });

    let control;
    if (cfg.inputType === 'select') {
      control = document.createElement('select');
      control.className = 'zij-out-select';
      (cfg.options || []).forEach((opt) => {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.text;
        if (String(opt.value) === String(cfg.defaultValue)) o.selected = true;
        control.appendChild(o);
      });
      control.dataset.defaultValue = String(cfg.defaultValue ?? '');
    } else {
      control = document.createElement('input');
      control.type = cfg.inputType || 'text';
      control.readOnly = !isInput;
      control.className = 'zij-out-input' + (isInput ? ' is-user-input' : '') + (cfg.urdu ? ' has-urdu' : '');
      control.value = cfg.defaultValue !== undefined ? String(cfg.defaultValue) : '';
      control.defaultValue = control.value;
      control.dataset.defaultValue = control.value;
      control.dataset.lastValidDisplay = control.value;
      if (cfg.inputMode) control.setAttribute('inputmode', cfg.inputMode);
      else if (isInput) control.setAttribute('inputmode', 'text');
      if (cfg.step !== undefined) control.step = cfg.step;
      if (cfg.min !== undefined) control.min = cfg.min;
      if (cfg.max !== undefined) control.max = cfg.max;
    }

    control.id = cfg.id || ((isInput ? 'in-' : 'out-') + cfg.name);
    control.name = cfg.name;
    control.setAttribute('form', cfg.form || (isInput ? 'InForm' : 'OutForm'));
    control.placeholder = cfg.placeholder || cfg.label || '';
    control.setAttribute('aria-label', `${cfg.label || cfg.name} (${cfg.sym || ''})`);
    if (cfg.dataType) control.dataset.dataType = cfg.dataType;
    if (cfg.kind) control.dataset.kind = cfg.kind;

    if (!isInput) {
      control.addEventListener('click', () => copyValue(control.value, control));
    } else {
      if (typeof cfg.onInput === 'function') {
        control.addEventListener('input', cfg.onInput);
        if (cfg.inputType === 'select') control.addEventListener('change', cfg.onInput);
      }
      bindSmartParser(control, cfg);
    }

    strip.appendChild(tag);
    strip.appendChild(control);

    if (cfg.burjId) {
      const badge = document.createElement('span');
      badge.className = 'zij-burj-badge';
      badge.id = cfg.burjId;
      badge.setAttribute('aria-label', 'برج');
      strip.appendChild(badge);
    }

    if (cfg.actionText && typeof cfg.onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'zij-inline-action-btn';
      btn.textContent = cfg.actionText;
      btn.addEventListener('click', cfg.onAction);
      strip.appendChild(btn);
    }

    return strip;
  }

  function appendPageFields(pageKey, sections, themeOverride) {
    const container = document.getElementById('page-' + pageKey);
    if (!container) return;

    const schemaPage = window.ALMANAC_SCHEMA && window.ALMANAC_SCHEMA[pageKey];
    const meta = themeOverride || (schemaPage && schemaPage.theme) || null;
    if (meta) {
      if (meta.color)  container.style.setProperty('--zij-accent', meta.color);
      if (meta.tint)   container.style.setProperty('--zij-tint', meta.tint);
      if (meta.border) container.style.setProperty('--zij-border', meta.border);
    }

    container.innerHTML = '';

    (sections || []).forEach((sec) => {
      if (sec.title) {
        const h = document.createElement('div');
        h.className = 'zij-section-title';
        h.innerHTML = `<span>${sec.title}</span>` + (sec.extraHtml || '');
        container.appendChild(h);
      }
      const grid = document.createElement('div');
      if (sec.gridClass) {
        grid.className = sec.gridClass;
      } else {
        grid.className = 'zij-fields-list' + (sec.secCol === false ? ' single-col' : '');
        if (sec.secCol === false) {
          grid.style.gridTemplateColumns = '1fr';
        }
      }
      (sec.fields || []).forEach((f) => grid.appendChild(makeStrip(f)));
      container.appendChild(grid);
    });
  }

  function renderPageFromSchema(pageKey) {
    const schema = window.ALMANAC_SCHEMA;
    if (!schema || !schema[pageKey] || !Array.isArray(schema[pageKey].sections)) return false;
    appendPageFields(pageKey, schema[pageKey].sections, schema[pageKey].theme);
    return true;
  }

  function renderAllSchemaPages() {
    const schema = window.ALMANAC_SCHEMA;
    if (!schema) return;
    Object.keys(schema).forEach((pageKey) => {
      const def = schema[pageKey];
      if (def && def.autoRender && Array.isArray(def.sections)) {
        appendPageFields(pageKey, def.sections, def.theme);
      }
    });
  }

  function setBurjBadge(burjId, text) {
    const el = document.getElementById(burjId);
    if (!el) return;
    if (text) {
      el.textContent = text;
      el.classList.add('has-burj');
    } else {
      el.textContent = '';
      el.classList.remove('has-burj');
    }
  }

  function clearContainerInputs(container) {
    if (!container) return;
    container.querySelectorAll('input, select, textarea').forEach((el) => {
      if (el.type === 'checkbox' || el.type === 'radio') {
        el.checked = el.defaultChecked;
      } else if (el.tagName === 'SELECT') {
        if (el.dataset.defaultValue !== undefined && el.dataset.defaultValue !== '') {
          el.value = el.dataset.defaultValue;
        } else {
          el.selectedIndex = 0;
        }
      } else {
        el.value = el.dataset.defaultValue !== undefined ? el.dataset.defaultValue : '';
        el.dataset.lastValidDisplay = el.value;
      }
    });
    container.querySelectorAll('.zij-burj-badge').forEach((b) => {
      b.textContent = '';
      b.classList.remove('has-burj');
    });
  }

  const api = {
    makeStrip,
    makeTextareaBlock,
    appendPageFields,
    renderPageFromSchema,
    renderAllSchemaPages,
    copyValue,
    setBurjBadge,
    clearContainerInputs
  };

  window.AlmanacFields = api;
  window.makeStrip = makeStrip;
  window.appendPageFields = appendPageFields;
  window.renderPageFromSchema = renderPageFromSchema;
  window.copyValue = copyValue;
  window.setBurjBadge = setBurjBadge;
  window.clearContainerInputs = clearContainerInputs;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderAllSchemaPages);
  } else {
    renderAllSchemaPages();
  }
})();
