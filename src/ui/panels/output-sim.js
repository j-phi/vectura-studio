/**
 * Plot simulation panel: plays the planned route over the paper with a timeline scrubber.
 *
 * Exposes window.Vectura.UI.OutputSim. Pure playback of a PlotJob schedule from PlotEstimate: it never
 * touches a serial port or the plotter controller, so nothing here can move the machine.
 *
 *   const sim = OutputSim.open({ parent, job, profile, firmware, toPaper, area, sheet, onClose, safetyKey });
 *   sim.play(); sim.seek(12.5); sim.setSpeed(10); sim.destroy();
 *
 * The simulated clock is the PlotEstimate timeline, so the end time equals the estimate shown elsewhere.
 * Own canvas, no renderer.js involvement. CSS lives in the w1-output block of components.css.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const SPEEDS = [1, 2, 5, 10, 20, 50];
  const SCRUB_MAX = 10000;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const PE = () => Vectura.PlotEstimate || (typeof require === 'function' ? require('../../core/plot-estimate.js') : null);

  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    const a = attrs || {};
    Object.keys(a).forEach((k) => {
      const v = a[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'dataset') Object.keys(v).forEach((d) => { el.dataset[d] = v[d]; });
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    kids.flat().forEach((c) => { if (c != null && c !== false) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  };
  const safeColor = (c) => (typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#222222');

  const fmtLen = (mm) => {
    if (!isNum(mm)) return '–';
    if (mm >= 1000) return `${(mm / 1000).toFixed(2)} m`;
    return `${mm.toFixed(mm >= 100 ? 0 : 1)} mm`;
  };

  function open(opts) {
    const o = opts || {};
    const PEst = PE();
    const job = o.job;
    if (!PEst || !job) return null;
    const tl = PEst.timelineFor(job, o.profile || {}, { firmware: o.firmware || null });
    const cols = tl.cols;
    const total = tl.totalSeconds;
    const map = typeof o.toPaper === 'function' ? o.toPaper : (p) => p;

    // cumulative lengths so the readouts can say "drawn so far" without a scan
    const cumDraw = new Float64Array(cols.t0.length + 1);
    const cumTravel = new Float64Array(cols.t0.length + 1);
    for (let i = 0; i < cols.t0.length; i += 1) {
      const L = Math.hypot(cols.x1[i] - cols.x0[i], cols.y1[i] - cols.y0[i]);
      cumDraw[i + 1] = cumDraw[i] + (cols.kind[i] === PEst.KIND.DRAW ? L : 0);
      cumTravel[i + 1] = cumTravel[i] + (cols.kind[i] === PEst.KIND.TRAVEL ? L : 0);
    }

    const state = { heat: null, heatOn: false, heatBusy: false, t: 0, speed: 1, playing: false, raf: 0, last: 0, destroyed: false, cachedPaths: 0, cacheKey: '' };

    // ---- DOM ----
    const q = {};
    const closeBtn = h('button', { type: 'button', class: 'stp-btn ops-close', id: 'ops-close', text: 'Close' });
    const playBtn = h('button', { type: 'button', class: 'stp-btn is-primary ops-play', id: 'ops-play', 'aria-label': 'Play', text: 'Play' });
    const restartBtn = h('button', { type: 'button', class: 'stp-btn ops-restart', id: 'ops-restart', text: 'Restart' });
    const speedBtns = SPEEDS.map((s) => h('button', { type: 'button', class: 'stp-btn ops-speed', id: `ops-speed-${s}`, dataset: { speed: String(s) }, 'aria-pressed': s === 1 ? 'true' : 'false', text: `${s}x` }));
    /* w4-heatmap */
    const heatBtn = h('button', { type: 'button', class: 'stp-btn ops-heat-toggle', id: 'ops-heat', 'aria-pressed': 'false', title: 'Show how many passes hit each region. View only; never exported.', text: 'Ink heat map' });
    /* end w4-heatmap */
    const scrub = h('input', { type: 'range', class: 'ops-scrub', id: 'ops-scrub', min: '0', max: String(SCRUB_MAX), step: '1', value: '0', 'aria-label': 'Timeline position' });
    const canvas = h('canvas', { class: 'ops-canvas', role: 'img', 'aria-label': 'Plot simulation: the pen route drawn over the paper' });
    const canvasWrap = h('div', { class: 'ops-canvas-wrap' }, canvas, h('strong', { class: 'ops-title', text: 'Plot simulation' }));
    const cell = (id, label) => {
      const v = h('span', { class: 'ops-val', id, text: '–' });
      q[id] = v;
      return h('div', { class: 'ops-cell' }, h('span', { class: 'ops-lbl', text: label }), v);
    };
    const readouts = h('div', { class: 'ops-readouts', 'aria-live': 'off' },
      cell('ops-time', 'Time'), cell('ops-lifts', 'Pen lifts'), cell('ops-drawn', 'Drawn'), cell('ops-travel', 'Pen-up travel'), cell('ops-pen', 'Pen'));
    const actionsTrack = h('canvas', { class: 'ops-track', id: 'ops-track-actions', role: 'img', 'aria-label': 'Timeline of actions: drawing, pen-up travel and pen up/down' });
    const pensTrack = h('canvas', { class: 'ops-track', id: 'ops-track-pens', role: 'img', 'aria-label': 'Timeline of pens' });
    const playheadA = h('i', { class: 'ops-playhead' });
    const playheadP = h('i', { class: 'ops-playhead' });
    const legend = h('div', { class: 'ops-legend' },
      h('span', {}, h('i', { class: 'ops-key is-draw' }), 'Drawing'),
      h('span', {}, h('i', { class: 'ops-key is-travel' }), 'Pen-up travel'),
      h('span', {}, h('i', { class: 'ops-key is-pen' }), 'Pen down / up'),
      tl.waitSeconds > 0 ? h('span', {}, h('i', { class: 'ops-key is-wait' }), 'Drying wait') : null, // w3-output-a
      h('span', { class: 'ops-heat-legend', id: 'ops-heat-legend', hidden: true }, h('i', { class: 'ops-key is-heat' }), h('span', { id: 'ops-heat-legend-text', text: '' }))); // w4-heatmap
    const tracks = h('div', { class: 'ops-tracks' },
      h('div', { class: 'ops-trackrow' }, h('span', { class: 'ops-tracklbl', text: 'Actions' }), h('div', { class: 'ops-trackbox' }, actionsTrack, playheadA)),
      h('div', { class: 'ops-trackrow' }, h('span', { class: 'ops-tracklbl', text: 'Pens' }), h('div', { class: 'ops-trackbox' }, pensTrack, playheadP)),
      legend);
    const note = h('p', { class: 'ops-note', id: 'ops-note' },
      h('strong', { text: 'Simulation only: nothing is sent to the plotter. ' }),
      `Total time ${PEst.formatDuration(total)}. ${tl.excludedNote}`);
    const el = h('div', { class: 'ops-root', id: 'ops-root', role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Plot simulation', tabindex: '-1' },
      canvasWrap,
      readouts,
      h('div', { class: 'ops-transport' }, playBtn, restartBtn, h('div', { class: 'ops-speeds', role: 'group', 'aria-label': 'Playback speed' }, speedBtns), heatBtn /* w4-heatmap */, closeBtn),
      scrub,
      tracks,
      note);
    (o.parent || document.body).appendChild(el);

    // ---- geometry / view ----
    const bounds = () => {
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      const add = (x, y) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
      if (o.area && !(o.sheet && o.sheet.length > 2)) { add(o.area.x, o.area.y); add(o.area.x + o.area.w, o.area.y + o.area.h); }
      (o.sheet || []).forEach((p) => add(p.x, p.y));
      (job.pens || []).forEach((pen) => (pen.paths || []).forEach((path) => path.forEach((pt) => { const m = map(pt); add(m.x, m.y); })));
      add(0, 0);
      if (minX === Infinity) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
      const m = Math.max(2, 0.02 * Math.max(maxX - minX, maxY - minY));
      return { minX: minX - m, minY: minY - m, maxX: maxX + m, maxY: maxY + m };
    };
    const B = bounds();
    let view = null; // { w, h, dpr, sc, ox, oy }
    const cache = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    const tok = (name, fb) => {
      const cs = G.getComputedStyle ? G.getComputedStyle(el) : null;
      return (cs && cs.getPropertyValue(name).trim()) || fb;
    };

    const layout = () => {
      const cssW = canvasWrap.clientWidth; const cssH = canvasWrap.clientHeight;
      if (!cssW || !cssH) return false;
      const dpr = Math.max(1, G.devicePixelRatio || 1);
      const pw = Math.round(cssW * dpr); const ph = Math.round(cssH * dpr);
      const pad = 12;
      const sc = Math.min((cssW - pad * 2) / Math.max(1, B.maxX - B.minX), (cssH - pad * 2) / Math.max(1, B.maxY - B.minY));
      const ox = pad + ((cssW - pad * 2) - (B.maxX - B.minX) * sc) / 2 - B.minX * sc;
      const oy = pad + ((cssH - pad * 2) - (B.maxY - B.minY) * sc) / 2 - B.minY * sc;
      const key = `${pw}x${ph}`;
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`;
      if (cache && (cache.width !== pw || cache.height !== ph)) { cache.width = pw; cache.height = ph; }
      if (state.cacheKey !== key) { state.cacheKey = key; state.cachedPaths = -1; }
      view = { w: cssW, h: cssH, dpr, sc, ox, oy };
      return true;
    };

    const colorOfPen = (i) => safeColor((job.pens[i] && job.pens[i].pen && job.pens[i].pen.color) || '#000000');
    const accent = () => tok('--ui-accent', '#4aa3ff');

    // Draw segments [from, to) (job coordinates mapped to paper) onto ctx. upTo: position for a partial last segment.
    const drawRange = (ctx, from, to, pos) => {
      const X = (x) => view.ox + x * view.sc; const Y = (y) => view.oy + y * view.sc;
      let solid = null; let solidColor = null;
      const flush = () => { if (solid) { ctx.stroke(); solid = null; } };
      for (let i = from; i < to; i += 1) {
        const kind = cols.kind[i];
        if (kind !== PEst.KIND.DRAW && kind !== PEst.KIND.TRAVEL) continue;
        let a = map({ x: cols.x0[i], y: cols.y0[i] });
        let b = map({ x: cols.x1[i], y: cols.y1[i] });
        if (pos && i === pos.seg) { b = map({ x: pos.rx, y: pos.ry }); }
        if (kind === PEst.KIND.TRAVEL) {
          flush();
          ctx.save();
          ctx.setLineDash([5, 5]); ctx.lineWidth = 1; ctx.strokeStyle = accent(); ctx.globalAlpha = 0.9;
          ctx.beginPath(); ctx.moveTo(X(a.x), Y(a.y)); ctx.lineTo(X(b.x), Y(b.y)); ctx.stroke();
          ctx.restore();
        } else {
          const col = colorOfPen(cols.pen[i]);
          if (!solid || solidColor !== col) {
            flush();
            ctx.setLineDash([]); ctx.lineWidth = Math.max(1.2, 0.35 * view.sc); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.globalAlpha = 1;
            ctx.beginPath(); ctx.moveTo(X(a.x), Y(a.y));
            solid = true; solidColor = col;
          }
          ctx.lineTo(X(b.x), Y(b.y));
        }
      }
      flush();
    };

    const completedPaths = (t) => {
      let lo = 0; let hi = tl.paths.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (tl.paths[mid].tDraw1 <= t) lo = mid + 1; else hi = mid; }
      return lo;
    };

    const stats = (t) => {
      const pos = PEst.positionAt(tl, t);
      let dDone = 0; let tDone = 0;
      if (pos.seg >= 0) {
        const L = Math.hypot(cols.x1[pos.seg] - cols.x0[pos.seg], cols.y1[pos.seg] - cols.y0[pos.seg]);
        const part = L * pos.frac;
        dDone = cumDraw[pos.seg] + (pos.kind === PEst.KIND.DRAW ? part : 0);
        tDone = cumTravel[pos.seg] + (pos.kind === PEst.KIND.TRAVEL ? part : 0);
      }
      // a pen lift counts once the pen has come back up after drawing a path
      const lifts = tl.paths.reduce((n, p) => n + (p.t1 <= t + 1e-9 ? 1 : 0), 0);
      return { pos, drawn: dDone, travel: tDone, lifts };
    };

    const render = () => {
      if (state.destroyed) return;
      const t = state.t;
      const st = stats(t);
      // readouts (also run without a canvas, e.g. in tests)
      q['ops-time'].textContent = `${PEst.formatClock(t)} / ${PEst.formatClock(total)}`;
      q['ops-lifts'].textContent = `${st.lifts} / ${tl.pathCount}`;
      q['ops-drawn'].textContent = `${fmtLen(st.drawn)} / ${fmtLen(tl.drawLength)}`;
      q['ops-travel'].textContent = `${fmtLen(st.travel)} / ${fmtLen(tl.travelLength)}`;
      const pen = tl.pens[st.pos.pen] || tl.pens[tl.pens.length - 1];
      q['ops-pen'].textContent = pen ? pen.name : '–';
      scrub.value = String(total > 0 ? Math.round((t / total) * SCRUB_MAX) : 0);
      const pct = total > 0 ? (t / total) * 100 : 0;
      playheadA.style.left = `${pct}%`; playheadP.style.left = `${pct}%`;
      playBtn.textContent = state.playing ? 'Pause' : (t >= total && total > 0 ? 'Replay' : 'Play');
      playBtn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
      playBtn.dataset.playing = state.playing ? 'true' : 'false';
      drawCanvas(st);
    };

    const drawCanvas = (st) => {
      const ctx = canvas.getContext && canvas.getContext('2d');
      if (!ctx || !layout()) return;
      const { dpr, sc, ox, oy, w, h: hh } = view;
      const X = (x) => ox + x * sc; const Y = (y) => oy + y * sc;
      const t = state.t;
      const k = completedPaths(t);
      // completed paths live in the cache; going backwards (or a resize) rebuilds it
      const cctx = cache && cache.getContext && cache.getContext('2d');
      if (cctx) {
        if (state.cachedPaths < 0 || k < state.cachedPaths) {
          cctx.setTransform(1, 0, 0, 1, 0, 0); cctx.clearRect(0, 0, cache.width, cache.height);
          state.cachedPaths = 0;
        }
        cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (let i = state.cachedPaths; i < k; i += 1) {
          const p = tl.paths[i];
          drawRange(cctx, p.segT0, p.seg1, null);
        }
        state.cachedPaths = k;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, hh);
      // work area, then the sheet
      const area = o.area;
      if (area) {
        ctx.fillStyle = 'rgba(127,127,127,0.08)'; ctx.fillRect(X(area.x), Y(area.y), area.w * sc, area.h * sc);
        ctx.setLineDash([]); ctx.lineWidth = 1; ctx.strokeStyle = tok('--ui-border-hi', '#3f3f46');
        ctx.strokeRect(X(area.x) + 0.5, Y(area.y) + 0.5, area.w * sc, area.h * sc);
      }
      if (o.sheet && o.sheet.length > 2) {
        ctx.beginPath();
        o.sheet.forEach((p, i) => { if (i) ctx.lineTo(X(p.x), Y(p.y)); else ctx.moveTo(X(p.x), Y(p.y)); });
        ctx.closePath(); ctx.fillStyle = (typeof o.paperColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(o.paperColor)) ? o.paperColor : '#f7f5ef'; ctx.fill();
        ctx.setLineDash([]); ctx.lineWidth = 1; ctx.strokeStyle = tok('--ui-border-hi', '#3f3f46'); ctx.stroke();
      }
      if (cctx) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cache, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
      else for (let i = 0; i < k; i += 1) drawRange(ctx, tl.paths[i].segT0, tl.paths[i].seg1, null);
      /* w4-heatmap: grey-to-purple build-up over the drawn ink; never exported */
      if (state.heatOn && state.heat && state.heat.ok && UI.InkHeatmapView && UI.InkHeatmapView.paint) {
        ctx.save(); ctx.transform(sc, 0, 0, sc, ox, oy);
        UI.InkHeatmapView.paint(ctx, state.heat);
        ctx.restore();
      }
      /* end w4-heatmap */
      // the path in progress (or the return move after the last path)
      const pos = st.pos;
      if (pos.seg >= 0) {
        const cur = k < tl.paths.length ? tl.paths[k] : null;
        const from = cur ? cur.segT0 : tl.tailSeg;
        const rp = { seg: pos.seg, rx: pos.x, ry: pos.y };
        drawRange(ctx, from, Math.min(pos.seg + 1, cols.t0.length), rp);
      }
      // ring at the pen tip
      const tip = map({ x: pos.x, y: pos.y });
      ctx.setLineDash([]);
      ctx.lineWidth = 3; ctx.strokeStyle = accent();
      ctx.beginPath(); ctx.arc(X(tip.x), Y(tip.y), 9, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = pos.down ? colorOfPen(Math.max(0, pos.pen)) : 'rgba(255,255,255,0.0)';
      if (pos.down) { ctx.beginPath(); ctx.arc(X(tip.x), Y(tip.y), 3.5, 0, Math.PI * 2); ctx.fill(); }
    };

    const drawTracks = () => {
      const paint = (cv, fn) => {
        const cssW = cv.parentElement ? cv.parentElement.clientWidth : 0;
        if (!cssW) return;
        const dpr = Math.max(1, G.devicePixelRatio || 1);
        const cssH = 16;
        cv.width = Math.round(cssW * dpr); cv.height = Math.round(cssH * dpr);
        cv.style.width = `${cssW}px`; cv.style.height = `${cssH}px`;
        const ctx = cv.getContext && cv.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);
        fn(ctx, cssW, cssH);
      };
      const cDraw = tok('--ui-accent', '#4aa3ff'); const cTravel = tok('--ui-text-2', '#9a9aa5'); const cPen = tok('--ui-warn', '#e8a33d'); const cWait = tok('--ui-info', '#7a5cff'); /* w3-output-a */
      paint(actionsTrack, (ctx, w, hh) => {
        const px = (t) => (total > 0 ? (t / total) * w : 0);
        [[PEst.KIND.DRAW, cDraw], [PEst.KIND.TRAVEL, cTravel], [PEst.KIND.PEN_DOWN, cPen], [PEst.KIND.PEN_UP, cPen], [PEst.KIND.DIP, cPen], [PEst.KIND.WAIT, cWait]].forEach /* w3-output-a */(([kind, col]) => {
          ctx.fillStyle = col;
          for (let i = 0; i < cols.t0.length; i += 1) {
            if (cols.kind[i] !== kind) continue;
            ctx.fillRect(px(cols.t0[i]), 0, Math.max(1, px(cols.dur[i])), hh);
          }
        });
      });
      paint(pensTrack, (ctx, w, hh) => {
        tl.pens.forEach((p) => {
          ctx.fillStyle = safeColor(p.color);
          ctx.fillRect(total > 0 ? (p.t0 / total) * w : 0, 0, Math.max(2, total > 0 ? ((p.t1 - p.t0) / total) * w : w), hh);
        });
      });
    };

    /* w4-heatmap */
    const setHeat = (on) => {
      const IH = Vectura.InkHeatmap;
      state.heatOn = Boolean(on) && Boolean(IH);
      heatBtn.setAttribute('aria-pressed', String(state.heatOn));
      const lg = legend.querySelector('#ops-heat-legend');
      if (lg) lg.hidden = !state.heatOn;
      if (state.heatOn && !state.heat && !state.heatBusy && IH) {
        state.heatBusy = true;
        const paths = IH.fromJob(job).map((p) => ({ points: p.points.map((pt) => map(pt)), width: p.width }));
        IH.computeAsync({ paths }).then((heat) => {
          state.heatBusy = false;
          if (state.destroyed) return;
          state.heat = heat;
          const txt = legend.querySelector('#ops-heat-legend-text');
          const L = UI.InkHeatmapView && UI.InkHeatmapView.legend ? UI.InkHeatmapView.legend(heat && heat.max) : null;
          const T = Vectura.INK_HEATMAP_TEXT || {};
          if (txt) txt.textContent = heat && heat.ok ? (L ? `${L.low} to ${L.high}` : 'Ink build-up') : String(T.TOO_MANY || 'Too many line segments for the heat map. Lower the Density or Resolution slider.').replace('{n}', heat && heat.segments != null ? heat.segments : '');
          render();
        });
      }
      render();
      return state.heatOn;
    };
    heatBtn.addEventListener('click', () => setHeat(!state.heatOn));
    /* end w4-heatmap */

    // ---- control ----
    const seek = (sec) => { state.t = Math.min(Math.max(0, isNum(sec) ? sec : 0), total); render(); return state.t; };
    const advance = (dtSec) => {
      state.t = Math.min(total, state.t + dtSec * state.speed);
      if (state.t >= total) state.playing = false;
      render();
    };
    const frame = (now) => {
      if (state.destroyed || !state.playing) return;
      const dt = state.last ? Math.min(0.25, (now - state.last) / 1000) : 0;
      state.last = now;
      advance(dt);
      if (state.playing) state.raf = G.requestAnimationFrame(frame);
    };
    const play = () => {
      if (state.destroyed) return;
      if (state.t >= total) state.t = 0;
      state.playing = true; state.last = 0;
      render();
      if (typeof G.requestAnimationFrame === 'function') state.raf = G.requestAnimationFrame(frame);
    };
    const pause = () => {
      state.playing = false;
      if (state.raf && typeof G.cancelAnimationFrame === 'function') G.cancelAnimationFrame(state.raf);
      state.raf = 0; render();
    };
    const toggle = () => (state.playing ? pause() : play());
    const setSpeed = (s) => {
      if (!SPEEDS.includes(s)) return state.speed;
      state.speed = s;
      speedBtns.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === s)));
      return s;
    };
    const destroy = () => {
      if (state.destroyed) return;
      pause();
      state.destroyed = true;
      if (ro) ro.disconnect();
      el.removeEventListener('keydown', onKey);
      if (el.parentNode) el.parentNode.removeChild(el);
    };
    const close = () => { destroy(); if (typeof o.onClose === 'function') o.onClose(); };

    playBtn.addEventListener('click', toggle);
    restartBtn.addEventListener('click', () => { const was = state.playing; seek(0); if (was) { state.last = 0; } });
    closeBtn.addEventListener('click', close);
    speedBtns.forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.speed))));
    scrub.addEventListener('input', () => seek((Number(scrub.value) / SCRUB_MAX) * total));
    const onKey = (e) => {
      // Motion safety first: when a plotter is connected the panel's own handler owns Space and Escape.
      if (typeof o.safetyKey === 'function' && o.safetyKey(e)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if ((e.key === ' ' || e.code === 'Space') && e.target === el) { e.preventDefault(); toggle(); }
    };
    el.addEventListener('keydown', onKey);
    let ro = null;
    if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => { state.cachedPaths = -1; drawTracks(); render(); }); ro.observe(canvasWrap); }

    drawTracks();
    render();
    try { closeBtn.focus(); } catch (e) { /* ignore */ }

    const api = {
      el, timeline: tl, total, play, pause, toggle, seek, advance, setSpeed, close, destroy,
      setHeat, heatmap: () => state.heat, /* w4-heatmap */
      redraw: () => { state.cachedPaths = -1; drawTracks(); render(); },
      getState: () => Object.assign({ total }, state, stats(state.t)),
    };
    return api;
  }

  UI.OutputSim = { open, SPEEDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = UI.OutputSim;
})();
