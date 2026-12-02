/*
 * Vectura Studio - Bespoke editors for Roughen, Line filter and Image overlay (wave 2, effects lane B).
 *
 * Same layout engine and visual language as the other effects (category color, picture toggles where a drawing
 * explains the choice, paired sliders, info triggers). Image overlay adds a picture block (preview, Choose,
 * Clear) and a status line that shows the frequency-cap and point-budget notes.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.W2BEditors = UI.W2BEditors || {};

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const draw = (inner) => `<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  const COPY = {
    roughenHint: 'Pushes points sideways along the line by noise. Smooth fits curves through them; Corner joins them with straight edges. Use Seed to re-roll.',
    filterHint: 'Uses the order the plot draws in. Window shows a stretch of it; Every Nth shows one path in every N.',
    overlayHint: 'Lines wiggle harder where the picture is dark, so the picture appears through motion. Works best on hatch and grids.',
    picture: 'Picture',
    builtin: 'Built-in sphere. Choose a picture to replace it.',
    choose: 'Choose…',
    clear: 'Clear',
    tooBig: 'That file could not be read as a picture.',
  };

  const DRAWINGS = {
    'roughen.mode.smooth': draw('<path d="M3 12c3-6 5 6 8 0s5-6 8 0 5 6 8 0 3-3 6-1" />'),
    'roughen.mode.corner': draw('<path d="M3 12l4-6 4 8 4-9 4 10 4-8 4 7 4-4" />'),
    'linefilter.mode.window': draw('<path d="M3 4h30M3 8h30M3 12h30M3 16h30M3 20h30" opacity=".3"/><path d="M3 8h30M3 12h30M3 16h30" stroke-width="2"/>'),
    'linefilter.mode.nth': draw('<path d="M3 4h30M3 8h30M3 12h30M3 16h30M3 20h30" opacity=".3"/><path d="M3 4h30M3 12h30M3 20h30" stroke-width="2"/>'),
    'linefilter.show.inside': draw('<path d="M3 5h30M3 17h30" opacity=".3"/><path d="M3 9h30M3 13h30" stroke-width="2"/>'),
    'linefilter.show.outside': draw('<path d="M3 9h30M3 13h30" opacity=".3"/><path d="M3 5h30M3 17h30" stroke-width="2"/>'),
    'imageoverlay.shape.sine': draw('<path d="M3 11c3-9 6-9 9 0s6 9 9 0 6-9 9 0 2 4 3 3" />'),
    'imageoverlay.shape.zigzag': draw('<path d="M3 11l4-7 5 14 5-14 5 14 5-14 4 7" />'),
    'imageoverlay.invert.false': draw('<rect x="4" y="3" width="28" height="16" rx="2" opacity=".35"/><path d="M4 3h14v16H4z" fill="currentColor" opacity=".8"/>'),
    'imageoverlay.invert.true': draw('<rect x="4" y="3" width="28" height="16" rx="2" opacity=".35"/><path d="M18 3h14v16H18z" fill="currentColor" opacity=".8"/>'),
    'imageoverlay.fit.fit': draw('<rect x="3" y="2" width="30" height="18" rx="1.5" opacity=".4"/><rect x="9" y="5" width="18" height="12" rx="1"/>'),
    'imageoverlay.fit.fill': draw('<rect x="3" y="2" width="30" height="18" rx="1.5"/><path d="M0 11h36M18 0v22" opacity=".35"/>'),
    'imageoverlay.fit.stretch': draw('<rect x="3" y="2" width="30" height="18" rx="1.5" opacity=".4"/><path d="M6 11h24M9 8l-3 3 3 3M27 8l3 3-3 3"/>'),
  };

  const LAYOUTS = {
    roughen: [
      { type: 'seed' },
      { type: 'range', key: 'size' },
      { type: 'picture', key: 'sizeUnit', variant: 'side' },
      { type: 'range', key: 'detail' },
      { type: 'picture', key: 'mode', variant: 'side' },
      { type: 'note', text: COPY.roughenHint },
    ],
    linefilter: [
      { type: 'picture', key: 'mode', variant: 'side' },
      { type: 'pair', keys: ['start', 'end'] },
      { type: 'range', key: 'offset' },
      { type: 'pair', keys: ['every', 'phase'] },
      { type: 'picture', key: 'show', variant: 'side' },
      { type: 'note', text: COPY.filterHint },
    ],
    imageoverlay: [
      { type: 'pair', keys: ['amplitude', 'frequency'] },
      { type: 'picture', key: 'shape', variant: 'side' },
      { type: 'picture', key: 'invert', variant: 'side' },
      { type: 'range', key: 'contrast' },
      { type: 'picture', key: 'fit', variant: 'mode' },
    ],
  };

  // Shrink a chosen file to the stored long side. Returns the pixels (kept in the shared image store, which the
  // project file saves) and a small preview URL for the panel; the effect params hold only the id and the preview,
  // so cache keys and undo snapshots stay small.
  const shrink = (img, maxSide) => {
    const IS = Vectura.ImageSource;
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    const size = IS && IS.cappedSize ? IS.cappedSize(w0, h0, maxSide) : { w: w0, h: h0, scale: 1 };
    const cv = document.createElement('canvas');
    cv.width = size.w;
    cv.height = size.h;
    const cx = cv.getContext('2d');
    if (!cx) return null;
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, size.w, size.h);
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(img, 0, 0, size.w, size.h);
    const px = cx.getImageData(0, 0, size.w, size.h);
    const t = document.createElement('canvas');
    const k = Math.min(1, 96 / Math.max(size.w, size.h));
    t.width = Math.max(1, Math.round(size.w * k));
    t.height = Math.max(1, Math.round(size.h * k));
    const tx = t.getContext('2d');
    if (tx) tx.drawImage(cv, 0, 0, t.width, t.height);
    return { raster: { width: px.width, height: px.height, data: px.data }, thumb: tx ? t.toDataURL('image/jpeg', 0.8) : '' };
  };
  // A stable id from the pixels, so choosing the same picture again reuses one stored copy.
  const rasterId = (raster) => {
    let h = 2166136261 >>> 0;
    const d = raster.data;
    const step = Math.max(1, Math.floor(d.length / 8192));
    for (let i = 0; i < d.length; i += step) { h ^= d[i]; h = Math.imul(h, 16777619); }
    return `fxo-${raster.width}x${raster.height}-${(h >>> 0).toString(36)}`;
  };

  const overlayEditor = {
    ownsSeed: false,
    mount(host, ctx) {
      const ED = UI.EffectEditor;
      const schema = (ctx.def && ctx.def.schema) || [];
      const CFG = Vectura.EFFECTS_CONFIG || {};
      const maxSide = (CFG.imageOverlay && CFG.imageOverlay.storedLongSide) || 1024;
      const main = document.createElement('div');
      main.className = 'fx-overlay-main';
      const pic = document.createElement('div');
      pic.className = 'fx-ctl fx-overlay-pic';
      pic.setAttribute('data-fx-keys', 'imageSrc');
      pic.setAttribute('data-fx-kind', 'image');
      const notice = document.createElement('p');
      notice.className = 'fx-hint fx-dash-notice';
      notice.setAttribute('role', 'status');
      notice.setAttribute('data-fx-overlay-notice', '');
      notice.hidden = true;
      const hint = document.createElement('p');
      hint.className = 'fx-hint';
      hint.textContent = COPY.overlayHint;
      host.appendChild(main);
      host.appendChild(pic);
      host.appendChild(notice);
      host.appendChild(hint);
      const base = ED.mountGroups(main, ctx, ED.groupsFromLayout(schema, LAYOUTS.imageoverlay), schema);

      const renderPic = () => {
        const p = ctx.liveParams();
        const has = Boolean(p.imageId || p.imageSrc);
        const thumbUrl = p.imageThumb || p.imageSrc || '';
        pic.innerHTML = `<div class="mp-ctrl-lbl vx-field-lbl">${esc(COPY.picture)}</div>`
          + `<div class="fx-overlay-row"><div class="fx-overlay-thumb">${thumbUrl ? `<img src="${esc(thumbUrl)}" alt="">` : ''}</div>`
          + `<div class="fx-overlay-meta"><div class="fx-overlay-name">${esc(has ? (p.imageName || 'Picture') : COPY.builtin)}</div>`
          + `<div class="fx-overlay-btns"><button type="button" class="fx-overlay-btn" data-act="choose">${esc(COPY.choose)}</button>`
          + `<button type="button" class="fx-overlay-btn" data-act="clear"${has ? '' : ' disabled'}>${esc(COPY.clear)}</button></div></div></div>`
          + '<input type="file" accept="image/*" data-act="file" hidden>';
        const file = pic.querySelector('[data-act="file"]');
        pic.querySelector('[data-act="choose"]').onclick = () => file.click();
        pic.querySelector('[data-act="clear"]').onclick = () => ctx.commit((pr) => {
          pr.imageSrc = ''; pr.imageId = ''; pr.imageThumb = ''; pr.imageName = ''; pr.imageSourceKind = 'builtin';
        }, { gestureKey: `${ctx.ownerId}:${ctx.effectId}:image` });
        file.onchange = () => {
          const f = file.files && file.files[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            const im = new Image();
            im.onload = () => {
              const shrunk = shrink(im, maxSide);
              if (!shrunk) { notice.textContent = COPY.tooBig; notice.hidden = false; return; }
              const id = rasterId(shrunk.raster);
              const shared = (Vectura.NOISE_IMAGES = Vectura.NOISE_IMAGES || {});
              if (!shared[id]) shared[id] = shrunk.raster;
              ctx.commit((pr) => {
                pr.imageSrc = ''; pr.imageId = id; pr.imageThumb = shrunk.thumb; pr.imageName = f.name || 'Picture'; pr.imageSourceKind = 'imported';
              }, { gestureKey: `${ctx.ownerId}:${ctx.effectId}:image` });
              renderPic();
            };
            im.onerror = () => { notice.textContent = COPY.tooBig; notice.hidden = false; };
            im.src = String(reader.result || '');
          };
          reader.readAsDataURL(f);
        };
      };
      renderPic();

      const showNotice = () => {
        const E = Vectura.Effects;
        const msg = E && typeof E.notice === 'function' ? E.notice(ctx.effectId) : '';
        if (notice.textContent === COPY.tooBig && !msg) return;
        notice.textContent = msg || '';
        notice.hidden = !msg;
      };
      const later = () => {
        showNotice();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(showNotice));
        setTimeout(showNotice, 300);
      };
      host.addEventListener('input', later);
      host.addEventListener('change', later);
      host.addEventListener('click', later);
      showNotice();
      return {
        unmount() {
          if (base && base.unmount) base.unmount();
          host.innerHTML = '';
        },
        syncParams(next) {
          if (base && base.syncParams) base.syncParams(next);
          renderPic();
          showNotice();
        },
      };
    },
  };

  // The Size slider's unit follows the Size unit toggle (mm, or % of the art): shown beside the label, kept in sync.
  const sizeUnitText = (p) => (p && p.sizeUnit === 'pct' ? '%' : 'mm');
  const showSizeUnit = (host, p) => {
    const lbl = host.querySelector('[data-fx-keys="size"] .vx-field-lbl');
    if (!lbl) return;
    let u = lbl.querySelector('.fx-unit');
    if (!u) {
      u = document.createElement('span');
      u.className = 'fx-unit';
      const before = lbl.querySelector('.fx-info');
      lbl.insertBefore(document.createTextNode(' '), before);
      lbl.insertBefore(u, before);
    }
    u.textContent = sizeUnitText(p);
  };
  const roughenEditor = (base) => ({
    ...base,
    mount(host, ctx) {
      const inner = base.mount(host, ctx);
      showSizeUnit(host, ctx.liveParams());
      return {
        ...inner,
        syncParams(next) {
          if (inner && inner.syncParams) inner.syncParams(next);
          showSizeUnit(host, next);
        },
      };
    },
  });

  const register = () => {
    const ED = UI.EffectEditor;
    const REG = UI.EffectEditors;
    if (!ED || !ED.layoutEditor || !REG || typeof REG.register !== 'function') return;
    Object.keys(DRAWINGS).forEach((k) => { if (ED.DRAWINGS && !ED.DRAWINGS[k]) ED.DRAWINGS[k] = DRAWINGS[k]; });
    REG.register('roughen', roughenEditor(ED.layoutEditor(LAYOUTS.roughen, { ownsSeed: true })));
    REG.register('linefilter', ED.layoutEditor(LAYOUTS.linefilter));
    REG.register('imageoverlay', overlayEditor);
  };
  register();

  UI.W2BEditors = Object.assign(UI.W2BEditors, { LAYOUTS, COPY, DRAWINGS, register });
})();
