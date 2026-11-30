/**
 * Vectura Studio — Help > About panel.
 *
 * Exposes window.Vectura.UI.Modals.About:
 *   open()          — opens the panel on the native (skin) variant.
 *   close()         — closes and tears it down (stops the header animation).
 *   isOpen()        — boolean.
 *   toggleVariant() — swaps native <-> retro.
 *   variant()       — 'native' | 'retro'.
 *
 * Native: a skin-token modal with a drifting wavetable "rolling hills" header, the wordmark
 * VECTURA.STUDIO, version / developer / source rows, View on GitHub and Copy version info.
 * Retro (easter egg): Shift+Click the wordmark for a late-90s splash box; Shift+Click its
 * "Vectura Studio" wordmark to come back.
 *
 * Copy lives in src/config/about.js (Vectura.ABOUT). The version is Vectura.APP_VERSION, which
 * `npm run version:sync` keeps equal to package.json — the version on GitHub main.
 * Built on the UI.overlays.Modal primitive (focus trap, Esc to close, backdrop dismiss).
 * Tests: tests/unit/modals/about.test.js, tests/e2e/about-panel.spec.js.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  const Modals = UI.Modals = UI.Modals || {};

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HILL_ROWS = 22;
  const HILL_STEPS = 92;
  const HILL_W = 460;
  const HILL_H = 170;

  let modal = null;
  let current = 'native';
  let raf = 0;
  let hillT = 0;
  let hillPaths = [];

  const cfg = () => Object.assign({
    name: 'Vectura Studio',
    tagline: '',
    developer: '',
    credit: '',
    repoUrl: '',
    repoLabel: '',
    branch: 'main',
    highlights: [],
  }, Vectura.ABOUT || {});
  const version = () => String(Vectura.APP_VERSION || '');
  const reducedMotion = () => {
    try { return !!(G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; }
  };

  // Element helper: string children become text nodes (never markup).
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    kids.flat(Infinity).forEach((kid) => { if (kid != null) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid))); });
    return el;
  };
  const extLink = (cls, label) => h('a', { class: cls, href: cfg().repoUrl, target: '_blank', rel: 'noopener noreferrer' }, label);

  // ── Native variant ────────────────────────────────────────────────────────
  const hillD = (k, t) => {
    const base = 40 + k * 6.2;
    let d = `M0 ${HILL_H}`;
    for (let i = 0; i <= HILL_STEPS; i += 1) {
      const x = (i / HILL_STEPS) * HILL_W;
      const n = Math.sin(x * 0.018 + k * 0.55 + t) * Math.cos(x * 0.007 - k * 0.2) + Math.sin(x * 0.041 + t * 1.7) * 0.35;
      d += `L${x.toFixed(1)} ${(base - Math.max(0, n) * (18 + k * 1.3)).toFixed(1)}`;
    }
    return `${d}L${HILL_W} ${HILL_H}Z`;
  };
  const drawHills = () => { hillPaths.forEach((p, k) => p.setAttribute('d', hillD(k, hillT))); };
  const stopAnim = () => { if (raf && G.cancelAnimationFrame) G.cancelAnimationFrame(raf); raf = 0; };
  const startAnim = () => {
    stopAnim();
    drawHills();
    if (reducedMotion() || typeof G.requestAnimationFrame !== 'function') return;
    const step = () => { hillT += 0.006; drawHills(); raf = G.requestAnimationFrame(step); };
    raf = G.requestAnimationFrame(step);
  };

  const buildNative = () => {
    const c = cfg();
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'about-hills');
    svg.setAttribute('viewBox', `0 0 ${HILL_W} ${HILL_H}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    svg.setAttribute('aria-hidden', 'true');
    hillPaths = [];
    for (let k = 0; k < HILL_ROWS; k += 1) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('class', k % 5 === 4 ? 'about-hill is-accent' : 'about-hill');
      svg.appendChild(p);
      hillPaths.push(p);
    }
    const wordmark = h('button', { class: 'about-wordmark', type: 'button', 'data-about-wordmark': true, 'aria-label': `${c.name}` },
      'VECTURA', h('span', { class: 'about-wordmark-tail' }, '.STUDIO'));
    const hero = h('div', { class: 'about-hero' }, svg, h('div', { class: 'about-hero-scrim', 'aria-hidden': 'true' }),
      h('div', { class: 'about-brand' }, h('i', { class: 'about-mark', 'aria-hidden': 'true' }), wordmark),
      h('button', { class: 'about-close', type: 'button', 'aria-label': 'Close', 'data-about-close': true }, '×'));
    const rows = [['Version', [version(), h('span', { class: 'about-pill' }, c.branch)]]];
    rows.push(['Developer', c.developer], ['Source', extLink('about-kv-link', c.repoLabel)]);
    const kv = h('dl', { class: 'about-kv' }, rows.map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
    const copyBtn = h('button', { class: 'about-btn', type: 'button', 'data-about-copy': true }, 'Copy version info');
    const body = h('div', { class: 'about-body' },
      h('p', { class: 'about-lede' }, `${c.tagline} ${c.credit}`.trim()),
      kv,
      h('div', { class: 'about-actions' },
        extLink('about-btn is-primary', 'View on GitHub ↗'),
        copyBtn,
        h('button', { class: 'about-btn', type: 'button', 'data-about-close': true }, 'Close')));
    return h('div', { class: 'about-native' }, hero, body);
  };

  // ── Retro variant (easter egg) ────────────────────────────────────────────
  const drawAttractor = (canvas) => {
    const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return;
    const r = canvas.getBoundingClientRect();
    const dpr = G.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round((r.width || 540) * dpr));
    canvas.height = Math.max(1, Math.round((r.height || 304) * dpr));
    const W = canvas.width;
    const H = canvas.height;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#04121c');
    g.addColorStop(1, '#0b2a3a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    let px = 0.1;
    let py = 0.1;
    for (let i = 0; i < 90000; i += 1) { // Clifford attractor
      const nx = Math.sin(-1.7 * py) - 1.9 * Math.cos(-1.7 * px);
      const ny = Math.sin(1.8 * px) - 0.4 * Math.cos(1.8 * py);
      px = nx; py = ny;
      ctx.fillStyle = `hsla(${190 + ((i % 600) / 600) * 40},80%,${55 + py * 10}%,0.07)`;
      ctx.fillRect(W * 0.68 + px * W * 0.12, H * 0.46 + py * H * 0.27, dpr, dpr);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < H; y += 3 * dpr) ctx.fillRect(0, y, W, dpr);
  };

  const buildRetro = () => {
    const c = cfg();
    const algos = (c.highlights || []).join(', ');
    const canvas = h('canvas', { class: 'about-retro-canvas', 'aria-hidden': 'true' });
    const credits = h('div', { class: 'about-retro-roll' },
      h('p', null, h('b', null, `${c.name} ${version()}`)),
      h('p', null, `Design, code & plotting: ${c.developer}`),
      algos ? h('p', null, `Algorithms: ${algos}, and more`) : null,
      h('p', null, 'Noise Rack · Masking · Layer Effects'),
      h('p', null, 'Built for one pen plotter and a lot of paper.'),
      h('p', null, c.repoLabel));
    const root = h('div', { class: 'about-retro' },
      h('div', { class: 'about-retro-title' }, h('span', null, `About ${c.name}`),
        h('button', { class: 'about-retro-x', type: 'button', 'aria-label': 'Close', 'data-about-close': true }, '×')),
      h('div', { class: 'about-retro-body' },
        h('div', { class: 'about-retro-art' }, canvas,
          h('button', { class: 'about-retro-name', type: 'button', 'data-about-wordmark': true }, c.name),
          h('div', { class: 'about-retro-ver' }, `Version ${version()}`)),
        h('div', { class: 'about-retro-row' },
          h('div', { class: 'about-retro-credits', 'aria-label': 'Credits' }, credits),
          h('div', { class: 'about-retro-btns' },
            h('button', { class: 'about-retro-btn is-default', type: 'button', 'data-about-close': true }, 'OK'),
            extLink('about-retro-btn', 'GitHub…'))),
        h('div', { class: 'about-retro-lic' }, `Licensed to: ${c.developer} — personal use only.`)));
    return { root, canvas };
  };

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  const render = () => {
    if (!modal) return;
    stopAnim();
    const dialog = modal.dialog;
    dialog.dataset.variant = current;
    if (current === 'retro') {
      const { root, canvas } = buildRetro();
      hillPaths = [];
      modal.body.replaceChildren(root);
      drawAttractor(canvas);
    } else {
      modal.body.replaceChildren(buildNative());
      startAnim();
    }
  };

  const onClick = (e) => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest('[data-about-wordmark]')) {
      // Shift via the shared reader (TUX-045), so the touch modifier bar's Constrain counts as Shift.
      const mods = Vectura.InputModifiers && Vectura.InputModifiers.readModifiers ? Vectura.InputModifiers.readModifiers(e) : null;
      if (mods && mods.shift) {
        e.preventDefault();
        toggleVariant();
        // Keep keyboard users on the wordmark (detail 0 = keyboard-activated click).
        const wm = e.detail === 0 && modal && modal.dialog.querySelector('[data-about-wordmark]');
        if (wm && wm.focus) wm.focus();
      }
      return;
    }
    if (t.closest('[data-about-close]')) { close(); return; }
    const copy = t.closest('[data-about-copy]');
    if (copy) {
      const c = cfg();
      const text = `${c.name} ${version()} (${c.branch}) · ${c.repoLabel}`;
      const done = (label) => { copy.textContent = label; G.setTimeout(() => { copy.textContent = 'Copy version info'; }, 1600); };
      try {
        const p = G.navigator && G.navigator.clipboard && G.navigator.clipboard.writeText(text);
        if (p && p.then) p.then(() => done('Copied'), () => done(version()));
        else done(version());
      } catch (_) { done(version()); }
    }
  };

  function open() {
    if (modal) return;
    const make = UI.overlays && UI.overlays.Modal;
    if (typeof make !== 'function') return;
    current = 'native';
    modal = make(document.body, {
      ariaLabel: `About ${cfg().name}`,
      dismissOnBackdrop: true,
      onClose: () => {
        stopAnim();
        const m = modal;
        modal = null;
        hillPaths = [];
        if (m) m.destroy(); // close() already ran; this just unbinds and removes the nodes
      },
    });
    modal.dialog.classList.add('about-panel');
    modal.el.classList.add('about-backdrop');
    modal.dialog.addEventListener('click', onClick);
    render();
    modal.open();
  }

  function close() { if (modal) modal.close(); }
  function isOpen() { return !!(modal && modal.isOpen()); }
  function toggleVariant() { current = current === 'native' ? 'retro' : 'native'; render(); }

  Modals.About = {
    open,
    close,
    isOpen,
    toggleVariant,
    variant: () => current,
    _isAnimating: () => raf !== 0,
  };
})();
