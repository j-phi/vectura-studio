/**
 * Weave "Engraved Ribbon" engine (w2-image-e).
 *
 * Used by imageWeave when `weaveStyle` is 'ribbon' or 'block'. 100-250 parallel lines whose
 * thickness swells in shadow and vanishes in light, like an engraving. A plotter pen has one
 * fixed width, so a line's thickness is built from several parallel offset passes inside a
 * ribbon whose half-width comes from the tone (width = darkness^gamma). Lines can bow with the
 * picture's relief (tone, or a blurred copy of it), ripple with a carrier wave, step into bars
 * ('block'), quantize to posterize levels, and print a second offset copy for a second pen.
 * Output strokes are dense curve samples (left fit-able to beziers) or, in block mode, straight stepped bars.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

  // Total points across every pass of every line. Past it the sample step is widened (the art
  // gets coarser, never empty) and a note names the control to lower.
  const POINT_BUDGET = 900000;

  // Blurred darkness grid for the "blurred mask" relief source.
  const buildMask = (darkAt, rectW, rectH, blurMm) => {
    const G = 160;
    const gw = rectW >= rectH ? G : Math.max(8, Math.round((G * rectW) / rectH));
    const gh = rectW >= rectH ? Math.max(8, Math.round((G * rectH) / rectW)) : G;
    let a = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) a[y * gw + x] = darkAt((x + 0.5) / gw, (y + 0.5) / gh);
    const radius = Math.max(0, Math.round((num(blurMm, 6) / Math.max(rectW, rectH)) * G));
    const box = (src, horizontal) => {
      const out = new Float32Array(src.length);
      const len = horizontal ? gw : gh;
      const lines = horizontal ? gh : gw;
      for (let l = 0; l < lines; l++) {
        for (let i = 0; i < len; i++) {
          let sum = 0; let n = 0;
          for (let k = -radius; k <= radius; k++) {
            const j = i + k;
            if (j < 0 || j >= len) continue;
            sum += horizontal ? src[l * gw + j] : src[j * gw + l];
            n++;
          }
          if (horizontal) out[l * gw + i] = sum / n; else out[i * gw + l] = sum / n;
        }
      }
      return out;
    };
    if (radius > 0) { for (let pass = 0; pass < 2; pass++) { a = box(a, true); a = box(a, false); } }
    return (u, v) => {
      const fx = clamp(u * gw - 0.5, 0, gw - 1); const fy = clamp(v * gh - 0.5, 0, gh - 1);
      const x0 = Math.floor(fx); const y0 = Math.floor(fy);
      const x1 = Math.min(gw - 1, x0 + 1); const y1 = Math.min(gh - 1, y0 + 1);
      const tx = fx - x0; const ty = fy - y0;
      const top = a[y0 * gw + x0] * (1 - tx) + a[y0 * gw + x1] * tx;
      const bot = a[y1 * gw + x0] * (1 - tx) + a[y1 * gw + x1] * tx;
      return top * (1 - ty) + bot * ty;
    };
  };

  // Interval of the along-row coordinate `a` that stays inside the rect for row offset `b`.
  const rowInterval = (cos, sin, b, hw, hh) => {
    let lo = -Infinity; let hi = Infinity;
    const axis = (c, d, h) => { // |a*c - d| <= h
      if (Math.abs(c) < 1e-9) return Math.abs(d) <= h ? null : [1, -1];
      const t0 = (d - h) / c; const t1 = (d + h) / c;
      return [Math.min(t0, t1), Math.max(t0, t1)];
    };
    const ix = axis(cos, b * sin, hw); // x - cx = a*cos - b*sin
    const iy = axis(sin, -b * cos, hh); // y - cy = a*sin + b*cos
    [ix, iy].forEach((iv) => { if (iv) { lo = Math.max(lo, iv[0]); hi = Math.min(hi, iv[1]); } });
    return lo < hi ? [lo, hi] : null;
  };

  const resolvePens = () => {
    const pens = Vectura.SETTINGS && Array.isArray(Vectura.SETTINGS.pens) ? Vectura.SETTINGS.pens : [];
    return pens.filter((pen) => pen && pen.id);
  };

  // `opts.luma` swaps the tone sampler and `opts.keepCenter` guarantees one pen line wherever there is ink
  // (an even Width Passes count with a ribbon narrower than half the Pen Gap would otherwise draw nothing).
  const build = (p, ctx, opts = {}) => {
    const { rectW, rectH, cx, cy } = ctx;
    const luma = opts.luma || ctx.luma;
    const block = p.weaveStyle === 'block';
    const lines = clamp(Math.round(num(p.lineCount, 160)), 10, 1000);
    const angle = (num(p.lineAngle, 0) * Math.PI) / 180;
    const cos = Math.cos(angle); const sin = Math.sin(angle);
    const extent = Math.abs(rectW * sin) + Math.abs(rectH * cos);
    const chord = Math.hypot(rectW, rectH);
    const pitch = extent / (lines - 1);
    const maxHalf = (pitch * clamp(num(p.ribbonWidth, 95), 10, 300)) / 200;
    const gamma = clamp(num(p.widthGamma, 1), 0.2, 4);
    const cutoff = clamp(num(p.ribbonCutoff, 6) / 100, 0, 0.9);
    const poster = Math.round(clamp(num(p.posterLevels, 0), 0, 16));
    const passes = Math.round(clamp(num(p.widthPasses, 3), 1, 9));
    const tc = Vectura.TONE_CONFIG || {};
    const penWidth = num(ctx.penWidth, num(tc.defaultPenWidthMm, 0.3));
    const minGap = (num(tc.minGapPenFactor, 1.45)) * penWidth;
    const passGap = Math.max(0.1, minGap, num(p.passGap, 0.4)); // never closer than 1.45 x pen width
    const reliefSource = ['tone', 'mask', 'none'].includes(p.reliefSource) ? p.reliefSource : 'tone';
    const reliefAmount = clamp(num(p.reliefAmount, 2), -20, 20);
    const carrierAmp = Math.max(0, num(p.carrierAmp, 0));
    const carrierLen = Math.max(0.5, num(p.carrierLength, 9));
    const carrierShift = (num(p.carrierShift, 0) * Math.PI) / 180;
    const blockW = Math.max(0.5, num(p.blockWidth, 4));
    const secondOffset = num(p.secondPenOffset, 0);
    const detail = clamp(num(p.detail, 72) / 100, 0.01, 1);

    const darkAt = (u, v) => 1 - luma(u, v);
    const relief = reliefSource === 'none' || reliefAmount === 0
      ? null
      : (reliefSource === 'mask' ? buildMask(darkAt, rectW, rectH, p.reliefBlur) : darkAt);

    const notes = [];
    const copies = secondOffset !== 0 ? 2 : 1;
    let step = block ? blockW : 2.4 - detail * 2.1;
    const estimate = (st) => lines * passes * copies * (chord / st);
    if (!block && estimate(step) > POINT_BUDGET) {
      step = (lines * passes * copies * chord) / POINT_BUDGET;
      notes.push({ control: 'Lines', message: 'Ribbon sampling was coarsened to stay within the point budget. Lower Lines or Width Passes for finer curves.' });
    }
    if (block && estimate(step) > POINT_BUDGET) {
      notes.push({ control: 'Cell Width', message: 'Block mode would exceed the point budget. Raise Cell Width or lower Lines.' });
      step = (lines * passes * copies * chord) / POINT_BUDGET;
    }

    const pens = resolvePens();
    const penFor = (copy) => (pens.length > 1 ? pens[copy % pens.length].id : null);
    const toUV = (a, b) => ({ u: 0.5 + (a * cos - b * sin) / rectW, v: 0.5 + (a * sin + b * cos) / rectH });
    const toneAt = (u, v) => {
      let t = darkAt(u, v);
      if (t <= cutoff) return 0;
      t = (t - cutoff) / Math.max(1e-6, 1 - cutoff);
      if (poster >= 2) t = Math.round(t * (poster - 1)) / (poster - 1);
      return t;
    };

    const paths = [];
    const centered = []; // pass indices centered on 0
    for (let j = 0; j < passes; j++) centered.push(j - (passes - 1) / 2);

    for (let r = 0; r < lines; r++) {
      const b = (r / (lines - 1) - 0.5) * extent;
      const iv = rowInterval(cos, sin, b, rectW / 2, rectH / 2);
      if (!iv) continue;
      const [a0, a1] = iv;
      // Sample positions along the row. Block mode: [cellStart, cellEnd] pairs at one tone.
      const samples = [];
      if (block) {
        const base = -chord / 2;
        for (let k = Math.floor((a0 - base) / blockW); base + k * blockW < a1; k++) {
          const s = Math.max(a0, base + k * blockW); const e = Math.min(a1, base + (k + 1) * blockW);
          if (e - s < 1e-6) continue;
          samples.push({ a: (s + e) / 2, s, e });
        }
      } else {
        const n = Math.max(2, Math.ceil((a1 - a0) / step));
        for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; samples.push({ a, s: a, e: a }); }
      }
      for (let copy = 0; copy < copies; copy++) {
        const copyShift = copy * secondOffset;
        const runs = centered.map(() => []);
        const done = centered.map(() => []);
        const flush = (j) => { if (runs[j].length > 1) done[j].push(runs[j]); runs[j] = []; };
        samples.forEach((sm) => {
          const { u, v } = toUV(sm.a, b);
          const tone = toneAt(u, v);
          let hw = -1;
          if (tone > 0) hw = maxHalf * Math.pow(tone, gamma);
          let disp = 0;
          if (relief) disp += (relief(u, v) - 0.5) * 2 * reliefAmount;
          if (carrierAmp > 0) disp += Math.sin((sm.a / carrierLen) * Math.PI * 2 + r * carrierShift) * carrierAmp;
          const s = Math.max(passGap, passes > 1 ? (2 * Math.max(hw, 0)) / (passes - 1) : 0);
          const rescue = opts.keepCenter && hw >= 0 && !centered.some((j) => Math.abs(j * s) <= hw + 1e-9);
          const rescueIdx = Math.floor(passes / 2);
          centered.forEach((j, idx) => {
            const off = rescue && idx === rescueIdx ? 0 : j * s;
            if (hw < 0 || (rescue ? idx !== rescueIdx : Math.abs(off) > hw + 1e-9)) { flush(idx); return; }
            const bb = b + disp + off + copyShift;
            const push = (a) => runs[idx].push({ x: cx + a * cos - bb * sin, y: cy + a * sin + bb * cos });
            if (block) { push(sm.s); push(sm.e); } else push(sm.a);
          });
        });
        centered.forEach((_, idx) => flush(idx));
        const penId = penFor(copy);
        done.forEach((list, idx) => list.forEach((run) => {
          run.meta = { algorithm: 'imageWeave', ribbon: true, line: r, pass: idx, copy };
          // Only true 2-point segments and stepped bars are straight; dense curve samples must stay
          // fit-able so the layer's Curves toggle can turn them into beziers.
          if (block || run.length <= 2) run.meta.straight = true;
          if (penId) run.meta.penId = penId;
          paths.push(run);
        }));
      }
    }
    Object.defineProperty(paths, 'notes', { value: notes, enumerable: false, configurable: true });
    return paths;
  };

  const generate = (p, ctx) => {
    const paths = build(p, ctx);
    if (paths.length) return paths;
    // Nothing came out. Retry with the cheapest repairs, in order, and name the slider to move.
    const repairs = [
      { opts: { keepCenter: true }, note: { control: 'Width Passes', message: 'The ribbons were too narrow for an even Width Passes count to draw any line, so one centre line is kept. Raise Max Width or set Width Passes to an odd number.' } },
    ];
    if (ctx.lumaRaw) {
      repairs.push({
        opts: { keepCenter: true, luma: ctx.lumaRaw },
        note: { control: 'Brightness', message: 'Brightness, Contrast and the black and white points left the picture entirely white, so the untouched picture is woven. Lower Brightness or raise White Point to adjust it.' },
      });
    }
    for (const repair of repairs) {
      const out = build(p, ctx, repair.opts);
      if (out.length) {
        out.notes.push(repair.note);
        return out;
      }
    }
    return paths;
  };

  Vectura.ImageWeaveRibbon = { generate, buildMask, rowInterval };
})();
