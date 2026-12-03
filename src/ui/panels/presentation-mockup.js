/*
 * Mockup studio panel (w3-presentation). window.Vectura.UI.Mockup
 *
 * View > Mockup Studio opens a dialog. The drawing is rasterised once (export SVG -> image -> canvas) and placed on a
 * scene by Vectura.MockupRender. Controls: scene, backdrop, mat colour, wall colour, curl (loose paper), and a key
 * light you drag over the preview. Export PNG renders the same scene at the export size.
 *
 *   init(app)  wire the menu item
 *   open() / close() / isOpen()
 *   state()    current options (scene, backdrop, light, colours, curl)
 *   buildTexture() -> Promise<canvas|null>   rasterise the current drawing
 *   exportPng()    -> Promise<boolean>
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => Vectura.MOCKUP_CONFIG;
  let app = null;
  let root = null;
  let canvas = null;
  let handle = null;
  let tex = null;
  let opts = null;
  let controls = {};
  let open = false;
  let rafId = 0;
  let building = 0;
  let prevFocus = null;

  const el = (tag, cls, text) => {
    const n = G.document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const toast = (msg, kind) => {
    try { (UI.toast || Vectura.UI.showToast || (() => {}))(msg, kind); } catch (_) { /* */ }
  };
  const freshOptions = () => {
    const d = cfg().defaults;
    return { ...d, light: { ...d.light } };
  };

  // ── texture ───────────────────────────────────────────────────────────
  const buildTexture = () => new Promise((resolve) => {
    try {
      const ui = app && app.ui;
      if (!ui || typeof ui.buildSvgDocument !== 'function') { resolve(null); return; }
      const { svg } = ui.buildSvgDocument();
      const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
      const vw = m ? Number(m[1]) : 0;
      const vh = m ? Number(m[2]) : 0;
      if (!(vw > 0 && vh > 0)) { resolve(null); return; }
      const side = cfg().textureLongSide;
      const scale = side / Math.max(vw, vh);
      const w = Math.max(1, Math.round(vw * scale));
      const h = Math.max(1, Math.round(vh * scale));
      const out = G.document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) { resolve(null); return; }
      ctx.fillStyle = (Vectura.SETTINGS && Vectura.SETTINGS.bgColor) || '#ffffff';
      ctx.fillRect(0, 0, w, h);
      const img = new G.Image();
      const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      img.onload = () => { try { ctx.drawImage(img, 0, 0, w, h); } catch (_) { /* keep blank paper */ } resolve(out); };
      img.onerror = () => resolve(out); // paper only: still a usable mockup
      img.src = url;
    } catch (_) { resolve(null); }
  });

  // ── drawing ───────────────────────────────────────────────────────────
  const paint = (target, W, H) => {
    const ctx = target.getContext('2d');
    if (!ctx || !Vectura.MockupRender) return null;
    return Vectura.MockupRender.render(ctx, W, H, tex, opts);
  };
  const schedule = () => {
    if (rafId || !open) return;
    const raf = G.requestAnimationFrame || ((fn) => G.setTimeout(fn, 16));
    rafId = raf(() => { rafId = 0; redraw(); });
  };
  const redraw = () => {
    if (!open || !canvas) return;
    paint(canvas, canvas.width, canvas.height);
    placeHandle();
    syncVisibility();
  };
  const placeHandle = () => {
    if (!handle) return;
    handle.style.left = `${opts.light.x * 100}%`;
    handle.style.top = `${opts.light.y * 100}%`;
    handle.setAttribute('aria-valuetext', `Light at ${Math.round(opts.light.x * 100)} percent across, ${Math.round(opts.light.y * 100)} percent down`);
  };
  const syncVisibility = () => {
    const sc = cfg().scenes.find((s) => s.value === opts.scene);
    const bd = cfg().backdrops.find((b) => b.value === opts.backdrop);
    if (controls.matRow) controls.matRow.hidden = !(sc && sc.usesMat);
    if (controls.curlRow) controls.curlRow.hidden = opts.scene !== 'paper';
    if (controls.wallRow) controls.wallRow.hidden = !(bd && bd.usesWall);
  };

  // ── ui ────────────────────────────────────────────────────────────────
  const field = (label, input) => {
    const row = el('label', 'mock-row');
    row.appendChild(el('span', 'mock-lbl', label));
    row.appendChild(input);
    return row;
  };
  const select = (list, key) => {
    const s = el('select', 'mock-select');
    list.forEach((o) => { const op = el('option', '', o.label); op.value = o.value; s.appendChild(op); });
    s.value = opts[key];
    s.addEventListener('change', () => { opts[key] = s.value; schedule(); });
    return s;
  };
  const color = (key) => {
    const i = el('input', 'mock-color');
    i.type = 'color';
    i.value = opts[key];
    i.addEventListener('input', () => { opts[key] = i.value; schedule(); });
    return i;
  };

  const build = () => {
    root = el('div', 'mock-overlay');
    root.id = 'mockup-studio';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Mockup studio');
    const box = el('div', 'mock-box');
    const head = el('div', 'mock-head');
    head.appendChild(el('span', 'mock-title', 'Mockup studio'));
    const x = el('button', 'mock-btn', 'Close');
    x.type = 'button';
    x.id = 'mockup-close';
    x.addEventListener('click', () => close());
    head.appendChild(x);
    box.appendChild(head);

    const body = el('div', 'mock-body');
    const stage = el('div', 'mock-stage');
    canvas = el('canvas', 'mock-canvas');
    canvas.id = 'mockup-canvas';
    canvas.width = cfg().previewSize.width;
    canvas.height = cfg().previewSize.height;
    stage.appendChild(canvas);
    handle = el('button', 'mock-light');
    handle.type = 'button';
    handle.id = 'mockup-light';
    handle.title = 'Key light: drag, or use the arrow keys';
    handle.setAttribute('role', 'slider');
    handle.setAttribute('aria-label', 'Key light position');
    handle.textContent = '☀';
    stage.appendChild(handle);
    body.appendChild(stage);

    const side = el('div', 'mock-side');
    controls.scene = select(cfg().scenes, 'scene');
    controls.scene.id = 'mockup-scene';
    side.appendChild(field('Scene', controls.scene));
    controls.backdrop = select(cfg().backdrops, 'backdrop');
    controls.backdrop.id = 'mockup-backdrop';
    side.appendChild(field('Backdrop', controls.backdrop));
    controls.matRow = field('Mat colour', color('matColor'));
    side.appendChild(controls.matRow);
    controls.wallRow = field('Wall colour', color('wallColor'));
    side.appendChild(controls.wallRow);
    const curl = el('input', 'mock-range');
    curl.type = 'range'; curl.min = '0'; curl.max = '1'; curl.step = '0.01'; curl.value = String(opts.curl);
    curl.addEventListener('input', () => { opts.curl = Number(curl.value); schedule(); });
    controls.curl = curl;
    controls.curlRow = field('Paper curl', curl);
    side.appendChild(controls.curlRow);
    side.appendChild(el('p', 'mock-hint', 'Drag the sun over the picture to move the key light. Shadows, shading and glare follow it.'));
    const exp = el('button', 'mock-btn mock-primary', 'Export PNG');
    exp.type = 'button';
    exp.id = 'mockup-export';
    exp.addEventListener('click', () => { exportPng(); });
    side.appendChild(exp);
    controls.status = el('p', 'mock-status', '');
    controls.status.setAttribute('role', 'status');
    side.appendChild(controls.status);
    body.appendChild(side);
    box.appendChild(body);
    root.appendChild(box);
    G.document.body.appendChild(root);

    // Key light drag (mouse, pen, touch share pointer events) and arrows.
    const move = (e) => {
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      opts.light = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
      schedule();
    };
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { handle.setPointerCapture(e.pointerId); } catch (_) { /* */ }
      handle._drag = true;
      move(e);
    });
    handle.addEventListener('pointermove', (e) => { if (handle._drag) move(e); });
    const end = () => { handle._drag = false; };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    stage.addEventListener('pointerdown', (e) => { if (e.target === canvas) { handle._drag = true; try { handle.setPointerCapture(e.pointerId); } catch (_) { /* */ } move(e); } });
    handle.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.1 : 0.02;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (!d) return;
      e.preventDefault();
      opts.light = { x: Math.min(1, Math.max(0, opts.light.x + d[0])), y: Math.min(1, Math.max(0, opts.light.y + d[1])) };
      schedule();
    });
    root.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keep canvas shortcuts out of the dialog
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    root.addEventListener('pointerdown', (e) => { if (e.target === root) close(); });
  };

  const setStatus = (msg) => { if (controls.status) controls.status.textContent = msg || ''; };

  async function openStudio() {
    if (open || !app) return false;
    if (!root) build();
    prevFocus = G.document.activeElement;
    open = true;
    root.hidden = false;
    G.document.body.classList.add('mockup-open');
    setStatus('Rasterising the drawing…');
    const my = ++building;
    redraw();
    const t = await buildTexture();
    if (my !== building || !open) return true;
    tex = t;
    setStatus(t ? '' : 'Could not rasterise the drawing. Showing blank paper.');
    redraw();
    if (controls.scene) controls.scene.focus();
    return true;
  }
  function close() {
    if (!open) return;
    open = false;
    building += 1;
    root.hidden = true;
    G.document.body.classList.remove('mockup-open');
    tex = null; // a stale texture must not outlive the document
    if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (_) { /* */ } }
  }

  async function exportPng() {
    if (!open) return false;
    const E = cfg().export;
    const out = G.document.createElement('canvas');
    out.width = E.width;
    out.height = E.height;
    if (!paint(out, E.width, E.height)) { toast('Mockup export unavailable', 'danger'); return false; }
    const blob = await new Promise((res) => { try { out.toBlob((b) => res(b), 'image/png'); } catch (_) { res(null); } });
    if (!blob) { setStatus('Could not make the PNG. Try a smaller drawing or another browser.'); return false; }
    const a = G.document.createElement('a');
    a.href = G.URL.createObjectURL(blob);
    a.download = `vectura-mockup-${opts.scene}.png`;
    G.document.body.appendChild(a);
    a.click();
    a.remove();
    G.setTimeout(() => G.URL.revokeObjectURL(a.href), 4000);
    setStatus(`Saved ${a.download}`);
    return true;
  }

  function init(application) {
    if (!Vectura.MockupRender || !cfg()) return null;
    app = application;
    opts = opts || freshOptions();
    const b = G.document.getElementById('btn-view-mockup-studio');
    if (b && !b._mockWired) { b._mockWired = true; b.addEventListener('click', () => { openStudio(); }); }
    return UI.Mockup;
  }

  UI.Mockup = {
    init,
    open: openStudio,
    close,
    isOpen: () => open,
    state: () => opts,
    set: (patch) => { opts = { ...(opts || freshOptions()), ...patch }; if (patch && patch.light) opts.light = { ...patch.light }; schedule(); return opts; },
    buildTexture,
    exportPng,
    _dispose: () => { if (root) root.remove(); root = null; canvas = null; handle = null; tex = null; open = false; opts = null; app = null; controls = {}; },
  };
})();
