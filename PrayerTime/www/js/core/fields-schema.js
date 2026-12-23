/**
 * js/core/fields-schema.js
 * تمام صفحات کی فیلڈز، سیکشنز (secCol)، ٹیکسٹ ایریاز اور تھیم رنگوں کا مرکزی نقشہ
 * - js/core/fields.js سے بالکل پہلے index.html میں لوڈ کریں
 * - secCol: true  => دو کالم گرڈ (2-column)
 * - secCol: false => ایک کالم (پوری چوڑائی)
 * - spanFull: true => دو کالم گرڈ میں کسی ایک فیلڈ کو پوری چوڑائی دینا
 */
(function () {
  'use strict';

  const SCHEMA = {
    /* -------------------- 1. اوقاتِ نماز -------------------- */
    prayers: {
      autoRender: true,
      theme: { color: '#b91c1c', tint: 'rgba(185,28,28,0.08)', border: 'rgba(185,28,28,0.28)' },
      sections: [
        {
          title: 'گزشتہ دن',
          secCol: true,
          fields: [
            { name: 'ymd0',   sym: 'Date',   label: 'گزشتہ تاریخ', mode: 'output', urdu: true, spanFull: true },
            { name: 'zawal0', sym: 'Zawal',  label: 'زوال (گزشتہ)', mode: 'output', dataType: 'time' },
            { name: 'sset0',  sym: 'Maghrib',label: 'غروب (گزشتہ)', mode: 'output', dataType: 'time' }
          ]
        },
        {
          title: 'آج کے اوقاتِ نماز',
          secCol: true,
          fields: [
            { name: 'ymd',   sym: 'Date',    label: 'تاریخ',          mode: 'output', urdu: true, spanFull: true },
            { name: 'midn',  sym: 'MidN',    label: 'نصف شب (آغاز)',  mode: 'output', dataType: 'time' },
            { name: 'shari', sym: 'Sehri',   label: 'انتہائے سحری',   mode: 'output', dataType: 'time' },
            { name: 'fajar', sym: 'Fajr',    label: 'فجر (18°)',      mode: 'output', dataType: 'time' },
            { name: 'srise', sym: 'Rise',    label: 'طلوعِ آفتاب',    mode: 'output', dataType: 'time' },
            { name: 'midd',  sym: 'Dahwa',   label: 'ضحوہ کبریٰ',     mode: 'output', dataType: 'time' },
            { name: 'zawal', sym: 'Zawal',   label: 'نصف النہار',     mode: 'output', dataType: 'time' },
            { name: 'asrs',  sym: 'Asr 1',   label: 'عصر مثلِ اول (تحقیقی)', mode: 'output', dataType: 'time' },
            { name: 'asrs1', sym: 'Asr 1~',  label: 'عصر مثلِ اول (تقریبی)', mode: 'output', dataType: 'time' },
            { name: 'asrh',  sym: 'Asr 2',   label: 'عصر مثلِ ثانی (تحقیقی)', mode: 'output', dataType: 'time' },
            { name: 'asrh1', sym: 'Asr 2~',  label: 'عصر مثلِ ثانی (تقریبی)', mode: 'output', dataType: 'time' },
            { name: 'sset',  sym: 'Maghrib', label: 'غروبِ آفتاب',    mode: 'output', dataType: 'time' },
            { name: 'ishas', sym: 'Isha 12', label: 'عشاء (12°)',     mode: 'output', dataType: 'time' },
            { name: 'ishah', sym: 'Isha 18', label: 'عشاء (18°)',     mode: 'output', dataType: 'time', spanFull: true }
          ]
        },
        {
          title: 'اگلا دن',
          secCol: true,
          fields: [
            { name: 'ymd1',   sym: 'Date',  label: 'اگلی تاریخ',     mode: 'output', urdu: true, spanFull: true },
            { name: 'midn2',  sym: 'MidN',  label: 'نصف شب (اگلی)',  mode: 'output', dataType: 'time' },
            { name: 'shari1', sym: 'Sehri', label: 'سحری (اگلی)',    mode: 'output', dataType: 'time' },
            { name: 'fajar2', sym: 'Fajr',  label: 'فجر (اگلی)',     mode: 'output', dataType: 'time' },
            { name: 'zawal2', sym: 'Zawal', label: 'زوال (اگلا)',    mode: 'output', dataType: 'time' }
          ]
        }
      ]
    },

    /* -------------------- 2. اوقاتِ قمر و رویتِ ہلال -------------------- */
    crescent: {
      autoRender: true,
      theme: { color: '#0f766e', tint: 'rgba(15,118,110,0.08)', border: 'rgba(15,118,110,0.28)' },
      sections: [
        {
          title: 'اوقاتِ قمر',
          secCol: true,
          fields: [
            { name: 'ymdm',  sym: 'Info',  label: 'تاریخ و مقام',      mode: 'output', urdu: true, spanFull: true },
            { name: 'tmoon', sym: 'LowT',  label: 'غایتِ انحطاط قمر',  mode: 'output', dataType: 'time' },
            { name: 'mrise', sym: 'MRise', label: 'طلوعِ قمر',         mode: 'output', dataType: 'time' },
            { name: 'fmoon', sym: 'UpT',   label: 'غایتِ ارتفاع قمر',  mode: 'output', dataType: 'time' },
            { name: 'mset',  sym: 'MSet',  label: 'غروبِ قمر',         mode: 'output', dataType: 'time' },
            { name: 'ssetm', sym: 'SSet',  label: 'غروبِ شمس',         mode: 'output', dataType: 'time' },
            { name: 'fset',  sym: 'Lag',   label: 'فصلِ غروبین (مکث)', mode: 'output', dataType: 'time' }
          ]
        },
        {
          title: 'رویتِ ہلال (بہ وقتِ غروبِ شمس)',
          secCol: true,
          fields: [
            { name: 'dirs',   sym: 'AzS',   label: 'سمتِ شمس',          mode: 'output', dataType: 'angle' },
            { name: 'dirm',   sym: 'AzM',   label: 'سمتِ قمر',          mode: 'output', dataType: 'angle' },
            { name: 'dirp',   sym: 'dAz/P', label: 'فرقِ سمت و زاویہ ہلال', mode: 'output', spanFull: true },
            { name: 'emoons', sym: 'AltM',  label: 'ارتفاعِ قمر',       mode: 'output', dataType: 'angle' },
            { name: 'LDists', sym: 'Elong', label: 'فصلِ نیرین',        mode: 'output', dataType: 'angle' },
            { name: 'millum', sym: 'Illum', label: 'روشنیِ قمر',        mode: 'output' },
            { name: 'dirm2',  sym: 'AzMR',  label: 'سمتِ طلوعِ قمر',    mode: 'output', dataType: 'angle' }
          ]
        }
      ]
    },

    /* -------------------- 3. سورج (شمس) -------------------- */
    sun: {
      autoRender: true,
      theme: { color: '#d97706', tint: 'rgba(217,119,6,0.08)', border: 'rgba(217,119,6,0.28)' },
      sections: [
        {
          title: 'احداثیات و حرکاتِ شمس',
          secCol: true,
          fields: [
            { name: 'tmdt',   sym: 'Time', label: 'تاریخ و وقت',      mode: 'output', urdu: true, spanFull: true },
            { name: 'SunGHA', sym: 'GHA',  label: 'گرینوچ زاویہ ساعتی', mode: 'output', dataType: 'angle' },
            { name: 'SunSHA', sym: 'SHA',  label: 'زاویہ نجمی (SHA)',  mode: 'output', dataType: 'angle' },
            { name: 'SunDEC', sym: 'DEC',  label: 'میلِ شمس',          mode: 'output', dataType: 'angle' },
            { name: 'Ls',     sym: 'Lon',  label: 'طولِ شمس (تقویم)',  mode: 'output', dataType: 'angle', burjId: 'burj-Ls' },
            { name: 'EOT',    sym: 'EOT',  label: 'تعدیلِ ایام',       mode: 'output' },
            { name: 'EOTc',   sym: 'EOTc', label: 'تعدیل مع کیفیت',    mode: 'output', urdu: true },
            { name: 'SunSD',  sym: 'SD',   label: 'نصف قطرِ شمس',      mode: 'output', dataType: 'angle' },
            { name: 'SunHP',  sym: 'HP',   label: 'اختلافِ منظر افقی', mode: 'output', dataType: 'angle' },
            { name: 'dirsun', sym: 'Az',   label: 'سمتِ شمس',          mode: 'output', dataType: 'angle' },
            { name: 'esun',   sym: 'Alt',  label: 'ارتفاعِ شمس',       mode: 'output', dataType: 'angle' },
            { name: 'ars',    sym: 'RA',   label: 'مطلعِ مستقیم شمس',  mode: 'output', dataType: 'time' },
            { name: 'sea',    sym: 'Eps',  label: 'میلِ کلی حقیقی',    mode: 'output', dataType: 'angle' },
            { name: 'R',      sym: 'Dist', label: 'فاصلہ زمین تا شمس', mode: 'output', spanFull: true },
            { name: 'tdists', sym: 'Surf', label: 'سطحی فاصلہ شمس',    mode: 'output', spanFull: true }
          ]
        }
      ]
    },

    /* -------------------- 4. چاند (قمر) -------------------- */
    moon: {
      autoRender: true,
      theme: { color: '#4f46e5', tint: 'rgba(79,70,229,0.08)', border: 'rgba(79,70,229,0.28)' },
      sections: [
        {
          title: 'احداثیات و حرکاتِ قمر',
          secCol: true,
          fields: [
            { name: 'nm',        sym: 'NewM',  label: 'اگلا نیا چاند',    mode: 'output', urdu: true, spanFull: true },
            { name: 'MoonGHA',   sym: 'GHA',   label: 'گرینوچ زاویہ ساعتی', mode: 'output', dataType: 'angle' },
            { name: 'MoonSHA',   sym: 'SHA',   label: 'زاویہ نجمی (SHA)',  mode: 'output', dataType: 'angle' },
            { name: 'MoonDEC',   sym: 'DEC',   label: 'میلِ قمر',          mode: 'output', dataType: 'angle' },
            { name: 'Lm',        sym: 'Lon',   label: 'طولِ قمر (تقویم)',  mode: 'output', dataType: 'angle', burjId: 'burj-Lm' },
            { name: 'Moonillum', sym: 'Illum', label: 'روشنیِ قمر',        mode: 'output' },
            { name: 'mea',       sym: 'Lat',   label: 'عرضِ قمر',          mode: 'output', dataType: 'angle' },
            { name: 'MoonSD',    sym: 'SD',    label: 'نصف قطرِ قمر',      mode: 'output', dataType: 'angle' },
            { name: 'MoonHP',    sym: 'HP',    label: 'اختلافِ منظر افقی', mode: 'output', dataType: 'angle' },
            { name: 'dirmoon',   sym: 'Az',    label: 'سمتِ قمر',          mode: 'output', dataType: 'angle' },
            { name: 'emoon',     sym: 'Alt',   label: 'ارتفاعِ قمر',       mode: 'output', dataType: 'angle' },
            { name: 'arm',       sym: 'RA(h)', label: 'مطلعِ مستقیم (وقت)', mode: 'output', dataType: 'time' },
            { name: 'mtqwm',     sym: 'RA(°)', label: 'مطلعِ مستقیم (درجہ)', mode: 'output', dataType: 'angle' },
            { name: 'EOTm3',     sym: 'EOTm',  label: 'تعدیلِ قمر (علوی)', mode: 'output', urdu: true },
            { name: 'EOTm4',     sym: 'EOTm2', label: 'تعدیلِ قمر (سفلی)', mode: 'output', dataType: 'time' },
            { name: 'mppa',      sym: 'PA',    label: 'زاویہ ہلال قمر',    mode: 'output', dataType: 'angle' },
            { name: 'dEM',       sym: 'Dist',  label: 'فاصلہ زمین تا قمر', mode: 'output', spanFull: true },
            { name: 'tdistm',    sym: 'Surf',  label: 'سطحی فاصلہ قمر',    mode: 'output', spanFull: true }
          ]
        }
      ]
    },

    /* -------------------- 5. اولِ حمل و مطلوبہ ستارہ -------------------- */
    aries: {
      autoRender: true,
      theme: { color: '#059669', tint: 'rgba(5,150,105,0.08)', border: 'rgba(5,150,105,0.28)' },
      sections: [
        {
          title: 'اولِ حمل (Aries)',
          secCol: true,
          fields: [
            { name: 'Aries', sym: 'GHA♈', label: 'گرینوچ زاویہ حمل', mode: 'output', dataType: 'angle' },
            { name: 'tqwm',  sym: 'RAs',  label: 'مطلعِ شمس (درجہ)', mode: 'output', dataType: 'angle' },
            { name: 'teot',  sym: 'EOT♈', label: 'تعدیلِ حمل',       mode: 'output', urdu: true, spanFull: true }
          ]
        },
        {
          title: 'مطلوبہ ستارہ (ان پٹ و نتائج)',
          secCol: true,
          fields: [
            { name: 'arzs',  sym: 'DEC★', label: 'میلِ ستارہ (ڈگری)', mode: 'input', form: 'OutForm', kind: 'angle', dataType: 'angle', inputMode: 'text', defaultValue: '-16.713055555556', placeholder: '-16°42′47″' },
            { name: 'tools', sym: 'RA★',  label: 'مطلعِ ستارہ (گھنٹہ)', mode: 'input', form: 'OutForm', kind: 'time', dataType: 'time', inputMode: 'text', defaultValue: '6.7525', placeholder: '06:45:09' },
            { name: 'sGHA',  sym: 'GHA★', label: 'زاویہ ساعتی ستارہ', mode: 'output', dataType: 'angle' },
            { name: 'seot',  sym: 'EOT★', label: 'تعدیلِ ستارہ',      mode: 'output', urdu: true },
            { name: 'dirst', sym: 'Az★',  label: 'سمتِ ستارہ',        mode: 'output', dataType: 'angle' },
            { name: 'estar', sym: 'Alt★', label: 'ارتفاعِ ستارہ',     mode: 'output', dataType: 'angle' },
            { name: 'rises', sym: 'Rise', label: 'طلوعِ ستارہ',       mode: 'output', dataType: 'time' },
            { name: 'fst',   sym: 'UpT',  label: 'غایتِ ارتفاع',      mode: 'output', dataType: 'time' },
            { name: 'sets',  sym: 'Set',  label: 'غروبِ ستارہ',       mode: 'output', dataType: 'time' },
            { name: 'tst',   sym: 'LowT', label: 'غایتِ انحطاط',      mode: 'output', dataType: 'time' },
            { name: 'dtst',  sym: 'Dur',  label: 'دورانیہ ستارہ',     mode: 'output', dataType: 'time', spanFull: true }
          ]
        }
      ]
    },

    /* -------------------- 6. قطبی تارا (Polaris) -------------------- */
    polaris: {
      autoRender: true,
      theme: { color: '#0284c7', tint: 'rgba(2,132,199,0.08)', border: 'rgba(2,132,199,0.28)' },
      sections: [
        {
          title: 'قطبی تارا (Polaris)',
          secCol: false,
          fields: [
            { name: 'PolarisGHA', sym: 'GHA', label: 'گرینوچ زاویہ ساعتی قطبی', mode: 'output', dataType: 'angle' },
            { name: 'PolarisSHA', sym: 'SHA', label: 'زاویہ نجمی قطبی (SHA)',   mode: 'output', dataType: 'angle' },
            { name: 'PolarisDEC', sym: 'DEC', label: 'میلِ قطبی تارا',          mode: 'output', dataType: 'angle' }
          ]
        }
      ]
    },

    /* -------------------- 7. متفرق فلکیاتی اقدار -------------------- */
    misc: {
      autoRender: true,
      theme: { color: '#7c3aed', tint: 'rgba(124,58,237,0.08)', border: 'rgba(124,58,237,0.28)' },
      sections: [
        {
          title: 'وقتِ نجمی، ترنح و جولین ڈے',
          secCol: true,
          fields: [
            { name: 'SidTapp',        sym: 'GAST',  label: 'ظاہری وقتِ نجمی',  mode: 'output' },
            { name: 'SidTmean',       sym: 'GMST',  label: 'اوسط وقتِ نجمی',   mode: 'output' },
            { name: 'EoEquin',        sym: 'EoE',   label: 'تعدیلِ اعتدالین',  mode: 'output' },
            { name: 'DayOfWeek',      sym: 'DoW',   label: 'دن (ہفتہ)',        mode: 'output' },
            { name: 'dpsi',           sym: 'Δψ',    label: 'ترنح در طول',      mode: 'output' },
            { name: 'deps',           sym: 'Δε',    label: 'ترنح در میل',      mode: 'output' },
            { name: 'obliq',          sym: 'ε₀',    label: 'اوسط میلِ کلی',    mode: 'output', dataType: 'angle' },
            { name: 'trueobliq',      sym: 'ε',     label: 'حقیقی میلِ کلی',   mode: 'output', dataType: 'angle' },
            { name: 'JulianDay',      sym: 'JD',    label: 'جولین ڈے (UT)',    mode: 'output' },
            { name: 'JulianEphemDay', sym: 'JDE',   label: 'جولین ڈے (TT)',    mode: 'output' },
            { name: 'LunarDist',      sym: 'LDist', label: 'بعدِ نیرین (کروی)', mode: 'output', dataType: 'angle', spanFull: true }
          ]
        }
      ]
    },

    /* -------------------- 8. تفصیلی تعدیلِ ایام (EOT Log) -------------------- */
    eot: {
      autoRender: true,
      theme: { color: '#c2410c', tint: 'rgba(194,65,12,0.08)', border: 'rgba(194,65,12,0.28)' },
      sections: [
        {
          title: 'تفصیلی تعدیلِ ایام (EOT لاگ)',
          secCol: false,
          fields: [
            { kind: 'textarea', id: 'eotd', name: 'eotd', label: 'تعدیل لاگ', rows: 16, readonly: true, dir: 'ltr', placeholder: 'تفصیلی تعدیلِ ایام یہاں ظاہر ہوگی...' }
          ]
        }
      ]
    },

    /* -------------------- 9. تفصیلی رپورٹ -------------------- */
    report: {
      autoRender: true,
      theme: { color: '#be123c', tint: 'rgba(190,18,60,0.08)', border: 'rgba(190,18,60,0.28)' },
      sections: [
        {
          title: 'جامع فلکیاتی و ہلال رپورٹ',
          secCol: false,
          fields: [
            { kind: 'textarea', id: 'message', name: 'message', label: 'تفصیلی رپورٹ', rows: 18, readonly: true, urdu: true, placeholder: 'تفصیلی رپورٹ یہاں ظاہر ہوگی...' }
          ]
        }
      ]
    },

    /* -------------------- مخصوص وجٹس والے صفحات (تھیم حوالہ) -------------------- */
    qibla:    { autoRender: false, theme: { color: '#1d4ed8', tint: 'rgba(29,78,216,0.08)',  border: 'rgba(29,78,216,0.28)' } },
    annual:   { autoRender: false, theme: { color: '#0d9488', tint: 'rgba(13,148,136,0.08)', border: 'rgba(13,148,136,0.28)' } },
    info:     { autoRender: false, theme: { color: '#475569', tint: 'rgba(71,85,105,0.08)',  border: 'rgba(71,85,105,0.28)' } },
    settings: { autoRender: false, theme: { color: '#2563eb', tint: 'rgba(37,99,235,0.08)',  border: 'rgba(37,99,235,0.28)' } }
  };

  window.ALMANAC_SCHEMA = SCHEMA;
})();
