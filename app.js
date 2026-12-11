/* מחולל פוסטרים – גבעות נדל"ן
   כל העיבוד מתבצע בדפדפן. שום קובץ לא נשלח לשרת. */
(() => {
  'use strict';

  // ---------- sizes (cm, portrait) ----------
  const SIZES = [
    { id: 'A4', label: 'A4 · 21×29.7 ס"מ', w: 21, h: 29.7 },
    { id: '30x40', label: '30×40 ס"מ', w: 30, h: 40 },
    { id: 'A3', label: 'A3 · 29.7×42 ס"מ', w: 29.7, h: 42 },
    { id: '40x50', label: '40×50 ס"מ', w: 40, h: 50 },
    { id: '40x60', label: '40×60 ס"מ', w: 40, h: 60 },
    { id: 'A2', label: 'A2 · 42×59.4 ס"מ', w: 42, h: 59.4 },
    { id: '50x70', label: '50×70 ס"מ', w: 50, h: 70 },
    { id: 'A1', label: 'A1 · 59.4×84.1 ס"מ', w: 59.4, h: 84.1 },
    { id: '60x90', label: '60×90 ס"מ', w: 60, h: 90 },
    { id: '70x100', label: '70×100 ס"מ', w: 70, h: 100 },
    { id: 'A0', label: 'A0 · 84.1×118.9 ס"מ', w: 84.1, h: 118.9 },
    { id: 'custom', label: 'מידה מותאמת אישית…', w: 0, h: 0 },
  ];
  const BLEED_CM = 0.3;
  const MAX_PIXELS = 100e6;   // safety cap for export canvas
  const MAX_SIDE = 16000;
  const LS_KEY = 'givot-poster-settings-v1';

  const $ = (id) => document.getElementById(id);
  const els = {};
  ['size','customRow','customW','customH','bleed','mainImg','dropMain','quality','zoomPct',
   'devImg','dropDev','devQ',
   'title','subtitle','exportInfo','status','spec','copySpec','toolbox','tip',
   'preview','canvasWrap','empty','stageLabel','legend','btnReset'].forEach(k => els[k] = $(k));

  // Fixed design palette for the banner – deliberately limited
  const SWATCHES = [
    { v: '#ffffff', n: 'לבן' },
    { v: '#f7f6f4', n: 'אוף-וויט' },
    { v: '#283d9a', n: 'כחול גבעות' },
    { v: '#1d2421', n: 'כהה' },
  ];
  const FONT = 'Birzia, "Segoe UI", Arial, sans-serif';

  const state = {
    sizeId: '50x70', orient: 'portrait', customW: 50, customH: 70,
    bleed: true, guides: true,
    main: null, mainName: '', zoom: 1, ox: 0, oy: 0,   // ox/oy in [-1,1]
    bannerPct: 14, logoPad: 12,
    officeBg: '#ffffff', officeLogoColor: 'auto',
    dev: null, devBg: '#ffffff', devFit: 'contain',
    divider: true,
    title: '', subtitle: '', titleColor: '#ffffff',
    dpi: 'auto',
  };

  // ---------- persistence (office defaults only) ----------
  const PERSIST = ['sizeId','orient','customW','customH','bleed','guides','bannerPct','logoPad','officeBg','officeLogoColor','devBg','devFit','divider','titleColor'];
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
    PERSIST.forEach(k => { if (k in saved) state[k] = saved[k]; });
    // keep only values the toolbox offers (older versions allowed free values)
    const snap = (v, opts) => opts.includes(v) ? v : opts.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a);
    state.bannerPct = snap(+state.bannerPct, [11, 14, 18]);
    state.logoPad = snap(+state.logoPad, [24, 12, 3]);
    if (!['auto', 'blue', 'white', 'dark'].includes(state.officeLogoColor)) state.officeLogoColor = 'auto';
    if (!SWATCHES.some(s => s.v === state.officeBg)) state.officeBg = '#ffffff';
    if (!SWATCHES.some(s => s.v === state.devBg)) state.devBg = '#ffffff';
    if (!['#ffffff', '#1d2421'].includes(state.titleColor)) state.titleColor = '#ffffff';
  } catch (_) {}
  const persist = () => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(Object.fromEntries(PERSIST.map(k => [k, state[k]])))); } catch (_) {}
  };

  // ---------- geometry ----------
  function trimSize() {
    let w, h;
    if (state.sizeId === 'custom') { w = +state.customW || 50; h = +state.customH || 70; }
    else { const s = SIZES.find(s => s.id === state.sizeId); w = s.w; h = s.h; }
    const portraitW = Math.min(w, h), portraitH = Math.max(w, h);
    return state.orient === 'portrait' ? { w: portraitW, h: portraitH } : { w: portraitH, h: portraitW };
  }
  function geom() {
    const t = trimSize();
    const b = state.bleed ? BLEED_CM : 0;
    const W = t.w + 2 * b, H = t.h + 2 * b;
    const bh = t.h * state.bannerPct / 100;
    const bannerTop = H - b - bh;
    const safe = Math.max(0.5, Math.min(t.w, t.h) * 0.03);          // safe margin from trim, cm
    // logo zones: inside the safe area, with the same inset on every side so logos stay centred
    const ins = Math.min(safe, bh * 0.2);
    const zw = W / 2 - b - 2 * ins, zh = bh - 2 * ins;
    return {
      trimW: t.w, trimH: t.h, b, W, H, bh,
      img: { x: 0, y: 0, w: W, h: bannerTop },                        // extends into bleed top/sides
      banner: { x: 0, y: bannerTop, w: W, h: H - bannerTop },         // extends into bleed bottom/sides
      right: { x: W / 2 + ins, y: bannerTop + ins, w: zw, h: zh },   // office logo zone (inside safe area)
      left: { x: b + ins, y: bannerTop + ins, w: zw, h: zh },        // developer logo zone (inside safe area)
      safe,
    };
  }
  function autoDpi(g) {
    const longest = Math.max(g.trimW, g.trimH);
    if (longest <= 45) return 300;
    if (longest <= 90) return 200;
    return 150;
  }
  function exportDpi(g) {
    let dpi = state.dpi === 'auto' ? autoDpi(g) : +state.dpi;
    const px = (cm, d) => Math.round(cm / 2.54 * d);
    while (dpi > 72 && (px(g.W, dpi) * px(g.H, dpi) > MAX_PIXELS || px(g.W, dpi) > MAX_SIDE || px(g.H, dpi) > MAX_SIDE)) dpi -= 10;
    return dpi;
  }

  // ---------- image placement ----------
  function imagePlacement(g) {
    const im = state.main; if (!im) return null;
    const a = g.img;
    const k = Math.max(a.w / im.width, a.h / im.height) * state.zoom; // cm per image px
    const dw = im.width * k, dh = im.height * k;
    const x = a.x + (a.w - dw) / 2 + state.ox * (dw - a.w) / 2;
    const y = a.y + (a.h - dh) / 2 + state.oy * (dh - a.h) / 2;
    return { x, y, w: dw, h: dh, effDpi: 2.54 / k };
  }
  function logoPlacement(img, zone, fit, padPct) {
    if (fit === 'cover') {
      const k = Math.max(zone.w / img.width, zone.h / img.height);
      return { x: zone.x + (zone.w - img.width * k) / 2, y: zone.y + (zone.h - img.height * k) / 2, w: img.width * k, h: img.height * k, effDpi: 2.54 / k, clip: true };
    }
    const pad = Math.min(zone.w, zone.h) * padPct / 100;
    const iw = zone.w - 2 * pad, ih = zone.h - 2 * pad;
    const k = Math.min(iw / img.width, ih / img.height);
    return { x: zone.x + (zone.w - img.width * k) / 2, y: zone.y + (zone.h - img.height * k) / 2, w: img.width * k, h: img.height * k, effDpi: 2.54 / k };
  }

  // ---------- rendering (cm -> px with scale s) ----------
  function render(ctx, s, opts = {}) {
    const g = geom();
    const S = v => v * s;
    ctx.save();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';

    // image area
    ctx.fillStyle = '#d9d6cf';
    ctx.fillRect(0, 0, S(g.W), S(g.img.h));
    const p = imagePlacement(g);
    if (p) {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, S(g.W), S(g.img.h)); ctx.clip();
      ctx.drawImage(state.main, S(p.x), S(p.y), S(p.w), S(p.h));
      ctx.restore();
    } else if (opts.preview) {
      ctx.fillStyle = '#8a8f8b';
      ctx.font = `400 ${S(g.trimW * 0.04)}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('תמונת הפרויקט', S(g.W / 2), S(g.img.h / 2));
    }

    // title overlay
    if (state.title || state.subtitle) drawTitle(ctx, g, s);

    // banner halves (backgrounds extend into bleed)
    ctx.fillStyle = state.devBg;
    ctx.fillRect(0, S(g.banner.y), S(g.W / 2), S(g.banner.h) + 1);
    ctx.fillStyle = state.officeBg;
    ctx.fillRect(S(g.W / 2), S(g.banner.y), S(g.W / 2) + 1, S(g.banner.h) + 1);

    drawLogo(ctx, s, officeLogo(), { x: g.W / 2, y: g.banner.y, w: g.W / 2, h: g.banner.h }, g.right, 'contain', opts.preview ? 'לוגו גבעות נדל"ן' : null, g);
    drawLogo(ctx, s, state.dev, { x: 0, y: g.banner.y, w: g.W / 2, h: g.banner.h }, g.left, state.devFit, opts.preview ? 'לוגו חברת הפרויקט' : null, g);

    if (state.divider) {
      ctx.strokeStyle = dividerColor();
      ctx.lineWidth = Math.max(1, S(0.08));
      const inset = g.bh * 0.18;
      ctx.beginPath();
      ctx.moveTo(S(g.W / 2), S(g.banner.y + inset));
      ctx.lineTo(S(g.W / 2), S(g.banner.y + g.bh - inset));
      ctx.stroke();
    }
    ctx.restore();

    if (opts.preview && state.guides) drawGuides(ctx, g, s);
  }

  // divider colour follows the banner: soft grey on light, soft white on dark
  function lum(hex) { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; }
  function dividerColor() {
    const dark = (lum(state.officeBg) + lum(state.devBg)) / 2 < 0.5;
    return dark ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.16)';
  }

  function drawLogo(ctx, s, img, fullZone, trimZone, fit, placeholder, g) {
    const S = v => v * s;
    if (!img) {
      if (placeholder) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.font = `400 ${S(g.bh * 0.14)}px ${FONT}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(placeholder, S(trimZone.x + trimZone.w / 2), S(trimZone.y + trimZone.h / 2));
        ctx.restore();
      }
      return;
    }
    // "cover" fills the whole half incl. bleed; "contain" stays inside the trim
    const zone = fit === 'cover' ? fullZone : trimZone;
    const p = logoPlacement(img, zone, fit, state.logoPad);
    ctx.save();
    ctx.beginPath(); ctx.rect(S(fullZone.x), S(fullZone.y), S(fullZone.w), S(fullZone.h)); ctx.clip();
    ctx.drawImage(img, S(p.x), S(p.y), S(p.w), S(p.h));
    ctx.restore();
  }

  function drawTitle(ctx, g, s) {
    const S = v => v * s;
    const base = Math.min(g.trimW, g.trimH);
    const tSize = base * 0.075, sSize = base * 0.032;
    const margin = g.b + base * 0.06;
    const bottom = g.img.h - base * 0.05;
    if (state.titleColor === '#ffffff') {
      const top = bottom - (tSize + sSize) * 2.6;
      const grd = ctx.createLinearGradient(0, S(top), 0, S(g.img.h));
      grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.55)');
      ctx.fillStyle = grd; ctx.fillRect(0, S(top), S(g.W), S(g.img.h - top));
    }
    ctx.save();
    ctx.fillStyle = state.titleColor;
    ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    const x = S(g.W - margin);
    let y = bottom;
    if (state.subtitle) {
      ctx.font = `400 ${S(sSize)}px ${FONT}`;
      ctx.fillText(state.subtitle, x, S(y), S(g.W - 2 * margin));
      y -= sSize * 1.5;
    }
    if (state.title) {
      ctx.font = `900 ${S(tSize)}px ${FONT}`;
      ctx.fillText(state.title, x, S(y), S(g.W - 2 * margin));
    }
    ctx.restore();
  }

  function drawGuides(ctx, g, s) {
    const S = v => v * s;
    ctx.save();
    if (g.b > 0) {
      // dim bleed
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.beginPath();
      ctx.rect(0, 0, S(g.W), S(g.H));
      ctx.rect(S(g.b), S(g.b), S(g.trimW), S(g.trimH));
      ctx.fill('evenodd');
      ctx.strokeStyle = '#e0457b'; ctx.lineWidth = 1.5;
      ctx.strokeRect(S(g.b), S(g.b), S(g.trimW), S(g.trimH));
    }
    ctx.setLineDash([6, 5]); ctx.strokeStyle = '#2b8cff'; ctx.lineWidth = 1;
    ctx.strokeRect(S(g.b + g.safe), S(g.b + g.safe), S(g.trimW - 2 * g.safe), S(g.trimH - 2 * g.safe));
    ctx.restore();
  }

  // ---------- preview ----------
  let previewScale = 1;
  function drawPreview() {
    const g = geom();
    const wrap = els.canvasWrap.getBoundingClientRect();
    const maxW = wrap.width - 48, maxH = wrap.height - 48 - 64; // room for the toolbox
    const cssScale = Math.min(maxW / g.W, maxH / g.H);
    const dpr = window.devicePixelRatio || 1;
    const c = els.preview;
    c.style.width = (g.W * cssScale) + 'px';
    c.style.height = (g.H * cssScale) + 'px';
    c.width = Math.round(g.W * cssScale * dpr);
    c.height = Math.round(g.H * cssScale * dpr);
    previewScale = cssScale;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    render(ctx, cssScale * dpr, { preview: true });
    els.empty.hidden = !!state.main;
    els.legend.style.visibility = state.guides ? 'visible' : 'hidden';
    els.stageLabel.textContent = `${fmt(g.trimW)}×${fmt(g.trimH)} ס"מ${g.b ? ' + 3 מ"מ בליד' : ''}`;
  }
  const fmt = n => (Math.round(n * 10) / 10).toString();

  let raf = 0;
  function update() {
    persist();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { $('logoWarn').hidden = logoContrastOk(); drawPreview(); updateQuality(); updateExportInfo(); updateSpec(); });
  }

  // ---------- quality ----------
  function rateDpi(d) {
    if (d >= 200) return { cls: 'q-ok', t: 'איכות מצוינת' };
    if (d >= 150) return { cls: 'q-ok', t: 'איכות טובה להדפסה' };
    if (d >= 100) return { cls: 'q-warn', t: 'איכות גבולית' };
    return { cls: 'q-bad', t: 'רזולוציה נמוכה מדי' };
  }
  function largestGoodSize(img) {
    // largest standard size (current orientation & banner) where image would be >= 150 DPI at 100% zoom
    let best = null;
    const keep = { sizeId: state.sizeId, zoom: state.zoom };
    state.zoom = 1;
    for (const sz of SIZES) {
      if (sz.id === 'custom') continue;
      state.sizeId = sz.id;
      const p = imagePlacement(geom());
      if (p && p.effDpi >= 150) best = sz;
    }
    Object.assign(state, keep);
    return best;
  }
  function updateQuality() {
    const g = geom();
    const p = imagePlacement(g);
    const q = els.quality;
    if (!p) { q.hidden = true; } else {
      const d = Math.round(p.effDpi);
      const r = rateDpi(d);
      q.className = 'quality ' + r.cls;
      let msg = `<strong>${r.t} · ${d} DPI בגודל הנבחר</strong>התמונה: ${state.main.width.toLocaleString()}×${state.main.height.toLocaleString()} פיקסלים.`;
      if (d < 150) {
        const best = largestGoodSize(state.main);
        msg += d < 100
          ? ' בהדפסה בגודל הזה התמונה תיראה מטושטשת/מפוקסלת. מומלץ לבקש מהיזם קובץ מקורי ברזולוציה גבוהה'
          : ' מקובל לפוסטר שנצפה ממרחק, אבל עדיף קובץ גדול יותר';
        msg += best ? `, או להקטין לגודל ${best.label.split(' ·')[0]} ומטה.` : '.';
        if (state.zoom > 1) msg += ' הזום מקטין את האיכות. נסו להקטין אותו.';
      }
      q.innerHTML = msg;
      q.hidden = false;
    }
    logoQuality(els.devQ, state.dev, g.left, state.devFit, { x: 0, y: g.banner.y, w: g.W / 2, h: g.banner.h });
  }
  function logoQuality(el, img, trimZone, fit, fullZone) {
    if (!img) { el.hidden = true; return; }
    if (img.isVector) { el.className = 'quality small q-ok'; el.innerHTML = '<strong>קובץ וקטורי · חד בכל גודל</strong>'; el.hidden = false; return; }
    const p = logoPlacement(img, fit === 'cover' ? fullZone : trimZone, fit, state.logoPad);
    const d = Math.round(p.effDpi), r = rateDpi(d);
    el.className = 'quality small ' + r.cls;
    el.innerHTML = `<strong>${r.t} · ${d} DPI</strong>${d < 150 ? 'מומלץ לוגו גדול יותר או קובץ SVG' : ''}`;
    el.hidden = false;
  }

  function updateExportInfo() {
    const g = geom();
    const dpi = exportDpi(g);
    const w = Math.round(g.W / 2.54 * dpi), h = Math.round(g.H / 2.54 * dpi);
    const wanted = state.dpi === 'auto' ? autoDpi(g) : +state.dpi;
    els.exportInfo.textContent = `הקובץ ייוצא ב-${dpi} DPI · ${w.toLocaleString()}×${h.toLocaleString()} פיקסלים` +
      (dpi < wanted ? ` (הוגבל מ-${wanted} בגלל מגבלת זיכרון הדפדפן)` : '') + '.';
  }

  // ---------- print spec ----------
  function specText() {
    const g = geom();
    const dpi = exportDpi(g);
    const p = imagePlacement(g);
    const name = state.title ? `פרויקט: ${state.title}\n` : '';
    const w = Math.round(g.W / 2.54 * dpi), h = Math.round(g.H / 2.54 * dpi);
    const lines = [
      'הנחיות הדפסה · פוסטר גבעות נדל"ן',
      name.trim(),
      `גודל סופי (אחרי חיתוך): ${fmt(g.trimW)}×${fmt(g.trimH)} ס"מ, ${state.orient === 'portrait' ? 'לאורך' : 'לרוחב'}`,
      g.b
        ? `הקובץ כולל בליד של 3 מ"מ מכל צד (גודל הקובץ ${fmt(g.W)}×${fmt(g.H)} ס"מ). יש לחתוך לגודל הסופי.`
        : 'הקובץ ללא בליד: הגודל שלו הוא הגודל הסופי. אם בית הדפוס צריך בליד, ייצאו מחדש עם האפשרות מסומנת.',
      `רזולוציה: ${dpi} DPI (${w}×${h} פיקסלים)`,
      'פורמט: PDF (מומלץ) או JPG באיכות מקסימלית',
      'מרחב צבע: RGB (sRGB). נא להמיר ל-CMYK בבית הדפוס ולשמור על צבעי הלוגואים.',
      'נייר מומלץ: נייר פוטו/פוסטר מט או סאטן 200-250 גרם. אפשר להוסיף למינציה מט להגנה.',
      'אפשרויות נוספות: הדבקה על קאפה/פומקס 5 מ"מ, או מסגרת.',
      'אין להוסיף שוליים לבנים ואין להקטין או למתוח את הקובץ (Scale 100%).',
    ];
    if (p) lines.push(`איכות תמונת הפרויקט בגודל זה: כ-${Math.round(p.effDpi)} DPI אפקטיבי.`);
    return lines.filter(Boolean).join('\n');
  }
  function updateSpec() { els.spec.value = specText(); }

  // ---------- file loading ----------
  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) return reject(new Error('הקובץ אינו תמונה'));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        img.isVector = file.type === 'image/svg+xml';
        if (img.isVector) {
          // rasterize SVG at high resolution so it stays sharp
          const scale = 4000 / Math.max(img.width || 1000, img.height || 1000);
          const c = document.createElement('canvas');
          c.width = Math.round((img.width || 1000) * scale); c.height = Math.round((img.height || 1000) * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.isVector = true;
          return resolve(c);
        }
        resolve(img);
      };
      img.onerror = () => reject(new Error('לא ניתן לקרוא את התמונה (נסו JPG או PNG)'));
      img.src = url;
    });
  }
  function fileToDataURL(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  }

  async function setMain(file) {
    try {
      state.main = await loadImageFile(file);
      state.mainName = file.name.replace(/\.[^.]+$/, '');
      state.zoom = 1; state.ox = 0; state.oy = 0; setZoom(100);
      els.dropMain.classList.add('has');
      els.dropMain.querySelector('.drop-txt').innerHTML = `<strong>${escapeHtml(file.name)}</strong>`;
      els.dropMain.querySelector('.drop-sub').textContent = 'לחצו להחלפה';
      update();
    } catch (e) { flash(e.message, true); }
  }
  async function setDev(file) {
    try {
      state.dev = await loadImageFile(file);
      els.dropDev.classList.add('has');
      els.dropDev.querySelector('.drop-txt').innerHTML = `<strong>${escapeHtml(file.name)}</strong>`;
      update();
    } catch (e) { flash(e.message, true); }
  }
  const escapeHtml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- fixed Givot logo (vector, from the office's print file) ----------
  // Blue on light banner backgrounds, white on dark ones.
  const OFFICE_LOGO = { blue: null, white: null, dark: null };
  const LOGO_HEX = { blue: '#283d9a', white: '#ffffff', dark: '#1d2421' };
  function officeLogoColor() {
    if (state.officeLogoColor !== 'auto') return state.officeLogoColor;
    return lum(state.officeBg) < 0.5 ? 'white' : 'blue';
  }
  function officeLogo() { return OFFICE_LOGO[officeLogoColor()]; }
  // warn when the chosen logo colour would disappear into the background
  function logoContrastOk() {
    return Math.abs(lum(LOGO_HEX[officeLogoColor()]) - lum(state.officeBg)) > 0.25;
  }
  function loadSvgUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        // rasterize large enough for A0 at 300 DPI, so the logo stays sharp in print
        const k = 7000 / Math.max(img.naturalWidth, img.naturalHeight);
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.isVector = true;
        resolve(c);
      };
      img.onerror = reject;
      img.src = url;
    });
  }
  Promise.all(['', '-white', '-dark'].map(v => loadSvgUrl(`assets/givot-logo${v}.svg`)))
    .then(([blue, white, dark]) => Object.assign(OFFICE_LOGO, { blue, white, dark }) && update())
    .catch(() => flash('לא ניתן לטעון את לוגו גבעות', true));
  try { localStorage.removeItem('givot-poster-office-logo-v1'); } catch (_) {}

  function bindDrop(drop, input, handler) {
    input.addEventListener('change', () => { if (input.files[0]) handler(input.files[0]); input.value = ''; });
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
    drop.addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handler(f); });
  }

  // ---------- export ----------
  function canvasToBlob(c, type, q) { return new Promise(r => c.toBlob(r, type, q)); }
  function fileBase() {
    const g = geom();
    const nm = (state.title || state.mainName || 'poster').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 40) || 'poster';
    return `${nm}_${fmt(g.trimW)}x${fmt(g.trimH)}cm${g.b ? '_bleed3mm' : ''}`;
  }
  let lowResAck = null;
  async function doExport(kind) {
    if (!state.main) { flash('קודם העלו תמונת פרויקט', true); return; }
    const p = imagePlacement(geom());
    if (p && p.effDpi < 100 && lowResAck !== kind) {
      lowResAck = kind;
      flash(`שימו לב: רזולוציית התמונה נמוכה (${Math.round(p.effDpi)} DPI) לגודל הזה והיא עלולה להיראות מטושטשת בהדפסה. לחצו שוב כדי להוריד בכל זאת.`, true);
      return;
    }
    lowResAck = null;

    const btns = document.querySelectorAll('[data-export]');
    btns.forEach(b => b.disabled = true);
    flash('מייצר קובץ בגודל מלא…');
    await new Promise(r => setTimeout(r, 30));
    try {
      await Promise.all([document.fonts.load(`900 40px ${FONT}`), document.fonts.load(`400 40px ${FONT}`)]).catch(() => {});
      await document.fonts.ready;
      const g = geom();
      let dpi = exportDpi(g);
      let blob = null, c;
      for (let tries = 0; tries < 5 && !blob; tries++) {
        c = document.createElement('canvas');
        c.width = Math.round(g.W / 2.54 * dpi); c.height = Math.round(g.H / 2.54 * dpi);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        render(ctx, dpi / 2.54);
        blob = await canvasToBlob(c, kind === 'png' ? 'image/png' : 'image/jpeg', 0.95);
        if (!blob) dpi = Math.round(dpi * 0.75); // browser canvas limit (e.g. Safari) – retry smaller
      }
      if (!blob) throw new Error('הדפדפן לא הצליח לייצר קובץ בגודל הזה. נסו רזולוציה נמוכה יותר או דפדפן Chrome.');

      if (kind === 'pdf') {
        if (!window.jspdf) throw new Error('ספריית ה-PDF לא נטענה. בדקו חיבור לאינטרנט, או הורידו JPG.');
        const wmm = g.W * 10, hmm = g.H * 10;
        const pdf = new window.jspdf.jsPDF({ orientation: wmm > hmm ? 'l' : 'p', unit: 'mm', format: [wmm, hmm], compress: true });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        pdf.addImage(bytes, 'JPEG', 0, 0, wmm, hmm, undefined, 'NONE');
        pdf.setProperties({ title: fileBase(), creator: 'גבעות נדל"ן · מחולל פוסטרים' });
        await download(pdf.output('blob'), fileBase() + '.pdf');
      } else if (kind === 'jpg') {
        await download(await setJpegDpi(blob, dpi), fileBase() + '.jpg');
      } else {
        await download(blob, fileBase() + '.png');
      }
      flash(`הקובץ ירד ✓ (${dpi} DPI, ${c.width.toLocaleString()}×${c.height.toLocaleString()} פיקסלים)`);
      c.width = c.height = 0;
    } catch (e) {
      console.error(e); flash(e.message || 'שגיאה ביצירת הקובץ', true);
    } finally { btns.forEach(b => b.disabled = false); }
  }
  // write DPI into the JFIF header so print software reads the right physical size
  async function setJpegDpi(blob, dpi) {
    const b = new Uint8Array(await blob.arrayBuffer());
    if (b[2] === 0xFF && b[3] === 0xE0 && String.fromCharCode(b[6], b[7], b[8], b[9]) === 'JFIF') {
      b[13] = 1; b[14] = dpi >> 8; b[15] = dpi & 255; b[16] = dpi >> 8; b[17] = dpi & 255;
    }
    return new Blob([b], { type: 'image/jpeg' });
  }
  // Inside Claude the page runs sandboxed: use the platform's downloads capability there.
  let claudeDl = null;
  if (window.claude && typeof window.claude.use === 'function') {
    window.claude.use('downloads').then(d => { claudeDl = d; }).catch(() => {});
  }
  async function download(blob, name) {
    if (claudeDl) {
      try { await claudeDl.save({ filename: name, data: blob }); }
      catch (e) { if (e && e.code !== 'declined') flash('ההורדה נכשלה: ' + (e.message || e.code), true); }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  let flashT;
  function flash(msg, err) {
    els.status.textContent = msg; els.status.style.color = err ? 'var(--bad)' : 'var(--accent)';
    clearTimeout(flashT); flashT = setTimeout(() => els.status.textContent = '', 9000);
  }

  // ---------- drag to pan ----------
  let drag = null;
  els.preview.addEventListener('pointerdown', e => {
    if (!state.main) return;
    const g = geom(), p = imagePlacement(g);
    const r = els.preview.getBoundingClientRect();
    if ((e.clientY - r.top) / previewScale > g.img.h) return; // only on image area
    drag = { x: e.clientX, y: e.clientY, ox: state.ox, oy: state.oy, ow: (p.w - g.img.w) * previewScale, oh: (p.h - g.img.h) * previewScale };
    els.preview.setPointerCapture(e.pointerId); els.preview.classList.add('dragging');
  });
  els.preview.addEventListener('pointermove', e => {
    if (!drag) return;
    const clamp = v => Math.max(-1, Math.min(1, v));
    if (drag.ow > 0.5) state.ox = clamp(drag.ox + 2 * (e.clientX - drag.x) / drag.ow);
    if (drag.oh > 0.5) state.oy = clamp(drag.oy + 2 * (e.clientY - drag.y) / drag.oh);
    update();
  });
  const endDrag = () => { drag = null; els.preview.classList.remove('dragging'); };
  els.preview.addEventListener('pointerup', endDrag);
  els.preview.addEventListener('pointercancel', endDrag);
  els.preview.addEventListener('wheel', e => {
    if (!state.main) return;
    e.preventDefault();
    setZoom(Math.round(state.zoom * 100) - Math.sign(e.deltaY) * 5);
  }, { passive: false });

  // ---------- controls: sidebar ----------
  SIZES.forEach(s => els.size.add(new Option(s.label, s.id)));
  els.size.value = state.sizeId;
  els.customRow.hidden = state.sizeId !== 'custom';
  els.customW.value = state.customW; els.customH.value = state.customH;
  document.querySelectorAll('[data-orient]').forEach(b => b.classList.toggle('active', b.dataset.orient === state.orient));
  els.bleed.checked = state.bleed;

  const on = (el, ev, fn) => el.addEventListener(ev, () => { fn(); update(); });
  on(els.size, 'change', () => { state.sizeId = els.size.value; els.customRow.hidden = state.sizeId !== 'custom'; });
  on(els.customW, 'input', () => state.customW = Math.max(10, Math.min(300, +els.customW.value || 10)));
  on(els.customH, 'input', () => state.customH = Math.max(10, Math.min(300, +els.customH.value || 10)));
  document.querySelectorAll('[data-orient]').forEach(b => on(b, 'click', () => {
    state.orient = b.dataset.orient;
    document.querySelectorAll('[data-orient]').forEach(x => x.classList.toggle('active', x === b));
  }));
  on(els.bleed, 'change', () => state.bleed = els.bleed.checked);
  on(els.title, 'input', () => state.title = els.title.value.trim());
  on(els.subtitle, 'input', () => state.subtitle = els.subtitle.value.trim());

  // ---------- controls: toolbox ----------
  function setZoom(pct) {
    pct = Math.max(100, Math.min(300, pct));
    state.zoom = pct / 100; els.zoomPct.textContent = pct + '%';
    update();
  }
  document.querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => {
    const z = Math.round(state.zoom * 100);
    if (b.dataset.zoom === 'in') setZoom(z + 20);
    else if (b.dataset.zoom === 'out') setZoom(z - 20);
    else { state.ox = state.oy = 0; setZoom(100); }
  }));

  // swatches
  document.querySelectorAll('.swatches').forEach(box => {
    box.innerHTML = SWATCHES.map(s => `<button type="button" data-val="${s.v}" style="background:${s.v}" aria-label="${s.n}" data-tip="${s.n}"></button>`).join('');
  });
  // preset groups (chips + swatches): data-set = state key
  function syncPresets() {
    document.querySelectorAll('[data-set]').forEach(g => {
      g.querySelectorAll('[data-val]').forEach(b => {
        const on = String(state[g.dataset.set]) === b.dataset.val;
        b.classList.toggle('active', on); b.setAttribute('aria-pressed', on);
      });
    });
    document.querySelectorAll('[data-toggle]').forEach(b => {
      b.classList.toggle('on', !!state[b.dataset.toggle]); b.setAttribute('aria-pressed', !!state[b.dataset.toggle]);
    });
  }
  document.querySelectorAll('[data-set]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('[data-val]'); if (!b) return;
    const k = g.dataset.set;
    state[k] = typeof state[k] === 'number' ? +b.dataset.val : b.dataset.val;
    syncPresets(); update();
  }));
  document.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', () => {
    state[b.dataset.toggle] = !state[b.dataset.toggle]; syncPresets(); update();
  }));
  syncPresets();

  // popovers
  let openPop = null;
  function closePop() {
    if (!openPop) return;
    openPop.pop.hidden = true; openPop.btn.classList.remove('open'); openPop.btn.setAttribute('aria-expanded', 'false');
    openPop = null;
  }
  function placePop(btn, pop) {
    const w = els.canvasWrap.getBoundingClientRect(), r = btn.getBoundingClientRect(), t = els.toolbox.getBoundingClientRect();
    pop.style.bottom = (w.bottom - t.top + 10) + 'px';
    const pw = pop.offsetWidth;
    let x = r.left + r.width / 2 - w.left - pw / 2;
    // if there is room beside the poster, open the popover there so it doesn't hide the banner being edited
    const c = els.preview.getBoundingClientRect();
    if (c.left - w.left >= pw + 24) x = c.left - w.left - pw - 16;
    else {
      // otherwise lift it above the banner, so the banner stays visible
      const bannerTop = c.top + geom().banner.y * previewScale;
      if (bannerTop - w.top >= pop.offsetHeight + 12) pop.style.bottom = (w.bottom - bannerTop + 10) + 'px';
    }
    x = Math.max(8, Math.min(w.width - pw - 8, x));
    pop.style.left = x + 'px';
  }
  document.querySelectorAll('[data-pop]').forEach(btn => {
    btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const pop = $(btn.dataset.pop);
      const same = openPop && openPop.pop === pop;
      closePop();
      if (same) return;
      pop.hidden = false; btn.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
      placePop(btn, pop);
      openPop = { pop, btn };
      hideTip();
    });
  });
  document.querySelectorAll('.pop').forEach(p => p.addEventListener('click', e => e.stopPropagation()));
  document.addEventListener('click', closePop);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });

  // tooltips (Figma-style, appear above the button)
  function hideTip() { els.tip.hidden = true; }
  document.addEventListener('pointerover', e => {
    const b = e.target.closest('.toolbox [data-tip], .pop [data-tip]');
    if (!b || (openPop && openPop.btn === b) || e.pointerType === 'touch') return hideTip();
    const w = els.canvasWrap.getBoundingClientRect(), r = b.getBoundingClientRect();
    els.tip.textContent = b.dataset.tip; els.tip.hidden = false;
    els.tip.style.top = (r.top - w.top - 8) + 'px';
    els.tip.style.left = (r.left + r.width / 2 - w.left - els.tip.offsetWidth / 2) + 'px';
    els.tip.style.transform = 'translateY(-100%)';
  });

  bindDrop(els.dropMain, els.mainImg, setMain);
  bindDrop(els.dropDev, els.devImg, setDev);

  document.querySelectorAll('[data-export]').forEach(b => b.addEventListener('click', () => doExport(b.dataset.export)));

  els.copySpec.addEventListener('click', async () => {
    const txt = els.spec.value;
    try { await navigator.clipboard.writeText(txt); }
    catch (_) { els.spec.select(); document.execCommand('copy'); }
    const t = els.copySpec.textContent; els.copySpec.textContent = 'הועתק ✓';
    setTimeout(() => els.copySpec.textContent = t, 1800);
  });

  els.btnReset.addEventListener('click', () => {
    state.main = null; state.dev = null; state.mainName = '';
    state.zoom = 1; state.ox = state.oy = 0; state.title = state.subtitle = '';
    els.title.value = els.subtitle.value = ''; els.zoomPct.textContent = '100%';
    for (const [d, t, s] of [[els.dropMain, 'בחרו תמונה', 'JPG / PNG באיכות הגבוהה ביותר שיש'], [els.dropDev, 'העלו לוגו של היזם', 'PNG שקוף או SVG · בצד שמאל של הבאנר. לוגו גבעות קבוע בצד ימין.']]) {
      d.classList.remove('has'); d.querySelector('.drop-txt').innerHTML = `<strong>${t}</strong>${d === els.dropMain ? ' או גררו לכאן' : ''}`;
      d.querySelector('.drop-sub').textContent = s;
    }
    update();
  });

  const ro = new ResizeObserver(() => { closePop(); update(); });
  ro.observe(els.canvasWrap);
  document.fonts && document.fonts.ready.then(update);
  update();
})();
