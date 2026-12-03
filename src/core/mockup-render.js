/*
 * Mockup studio renderer (w3-presentation). window.Vectura.MockupRender
 *
 * A small self-contained canvas 2D scene renderer: the drawing (a raster texture) is placed on one of a few
 * scenes (framed print, loose paper with curl, stretched canvas, acrylic panel, book cover) over one of four
 * backdrops. A key light at a normalised position sets the shadow direction, the shading and the glare.
 * No DOM, no Scene3D: `render` takes any CanvasRenderingContext2D, so unit tests drive it with a recording stub.
 *
 *   layoutScene(scene, W, H, aspect)         -> { art:{x,y,w,h}, outer:{x,y,w,h}, thickness }
 *   shadowOffset(light, W, H, elevation)     -> { dx, dy, blur }
 *   render(ctx, W, H, tex, opts)             opts: { scene, backdrop, light, matColor, wallColor, frameColor, curl }
 *   mix(hex, otherHex, t) / lighten / darken colour helpers
 */
(() => {
  'use strict';
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  const cfg = () => Vectura.MOCKUP_CONFIG || { defaults: {}, shadowReach: 0.06 };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const num = (v, d) => (Number.isFinite(v) ? v : d);

  // ── colour helpers ────────────────────────────────────────────────────
  const parseHex = (hex, fallback = [200, 200, 200]) => {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return fallback;
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const toHex = (rgb) => `#${rgb.map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0')).join('')}`;
  const mix = (a, b, t) => {
    const x = parseHex(a);
    const y = parseHex(b);
    return toHex(x.map((c, i) => c + (y[i] - c) * t));
  };
  const lighten = (hex, t) => mix(hex, '#ffffff', t);
  const darken = (hex, t) => mix(hex, '#000000', t);
  const rgba = (hex, a) => {
    const [r, g, b] = parseHex(hex);
    return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`;
  };

  // ── light ─────────────────────────────────────────────────────────────
  const normLight = (light) => {
    const d = cfg().defaults.light || { x: 0.2, y: 0.15 };
    return { x: clamp(num(light && light.x, d.x), 0, 1), y: clamp(num(light && light.y, d.y), 0, 1) };
  };

  // Shadow falls away from the light, through the picture centre. `elevation` 0..1 scales how far the object stands off.
  const shadowOffset = (light, W, H, elevation = 1) => {
    const l = normLight(light);
    const vx = 0.5 - l.x;
    const vy = 0.5 - l.y;
    const len = Math.hypot(vx, vy);
    const reach = cfg().shadowReach * Math.min(W, H) * clamp(elevation, 0, 2);
    if (len < 1e-6) return { dx: 0, dy: 0, blur: reach * 0.8 + 2 };
    const k = Math.min(1, len / 0.7);
    return { dx: (vx / len) * k * reach, dy: (vy / len) * k * reach, blur: reach * (0.9 + (1 - k) * 0.8) + 2 };
  };

  // ── layout ────────────────────────────────────────────────────────────
  const fit = (aspect, bw, bh) => {
    const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
    let w = bw;
    let h = w / a;
    if (h > bh) { h = bh; w = h * a; }
    return { w, h };
  };

  const layoutScene = (scene, W, H, aspect) => {
    const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
    const cx = W / 2;
    const cy = H / 2;
    if (scene === 'framed') {
      // Frame + mat add 10% of the picture height on every side.
      const ah = Math.min((H * 0.8) / 1.2, (W * 0.62) / (a + 0.2));
      const aw = ah * a;
      const k = ah * 0.1;
      const art = { x: cx - aw / 2, y: cy - ah / 2, w: aw, h: ah };
      return { art, outer: { x: art.x - k, y: art.y - k, w: aw + 2 * k, h: ah + 2 * k }, thickness: 0, border: k };
    }
    if (scene === 'book') {
      const h = H * 0.8;
      const w = Math.min(h * 0.72, W * 0.5);
      const art = { x: cx - w / 2 - h * 0.012, y: cy - h / 2 - h * 0.012, w, h };
      const t = h * 0.035;
      return { art, outer: { x: art.x, y: art.y, w: w + t, h: h + t * 0.5 }, thickness: t };
    }
    const f = fit(a, W * (scene === 'paper' ? 0.64 : 0.6), H * (scene === 'paper' ? 0.78 : 0.74));
    const art = { x: cx - f.w / 2, y: cy - f.h / 2, w: f.w, h: f.h };
    const t = scene === 'canvas' ? f.h * 0.035 : 0;
    return { art, outer: { x: art.x, y: art.y, w: f.w + t, h: f.h + t * 0.5 }, thickness: t };
  };

  // ── backdrops ─────────────────────────────────────────────────────────
  const lcg = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

  const lightWash = (ctx, W, H, l, strength = 1) => {
    const g = ctx.createRadialGradient(l.x * W, l.y * H, 0, l.x * W, l.y * H, Math.hypot(W, H) * 0.85);
    g.addColorStop(0, `rgba(255,255,255,${0.22 * strength})`);
    g.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.addColorStop(1, `rgba(0,0,0,${0.3 * strength})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };

  const drawBackdrop = (ctx, W, H, kind, wallColor, l) => {
    const wall = wallColor || '#d9d4cb';
    if (kind === 'wood') {
      const rnd = lcg(7);
      const rows = 7;
      const ph = H / rows;
      for (let i = 0; i < rows; i += 1) {
        const tone = mix('#8a5a34', '#b07c4c', rnd());
        ctx.fillStyle = tone;
        ctx.fillRect(0, i * ph, W, ph + 1);
        ctx.strokeStyle = rgba('#2a160a', 0.35);
        ctx.lineWidth = Math.max(1, H / 400);
        ctx.beginPath();
        ctx.moveTo(0, i * ph);
        ctx.lineTo(W, i * ph);
        ctx.stroke();
        // Grain: long thin wobbling lines.
        for (let g = 0; g < 9; g += 1) {
          const gy = i * ph + rnd() * ph;
          ctx.strokeStyle = rgba(rnd() > 0.5 ? '#3b2210' : '#d7a874', 0.1 + rnd() * 0.12);
          ctx.beginPath();
          ctx.moveTo(0, gy);
          const amp = ph * 0.05 * rnd();
          const ph0 = rnd() * 6;
          for (let x = 0; x <= W; x += W / 24) ctx.lineTo(x, gy + Math.sin(x / W * 9 + ph0) * amp);
          ctx.stroke();
        }
        // Plank end joints.
        const jx = rnd() * W;
        ctx.strokeStyle = rgba('#2a160a', 0.4);
        ctx.beginPath();
        ctx.moveTo(jx, i * ph);
        ctx.lineTo(jx, (i + 1) * ph);
        ctx.stroke();
      }
      lightWash(ctx, W, H, l, 1);
      return;
    }
    if (kind === 'studio') {
      const horizon = H * 0.64;
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, lighten(wall, 0.12));
      g.addColorStop(clamp((horizon - H * 0.12) / H, 0, 1), wall);
      g.addColorStop(clamp((horizon + H * 0.04) / H, 0, 1), darken(wall, 0.12));
      g.addColorStop(1, darken(wall, 0.22));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      lightWash(ctx, W, H, l, 0.9);
      return;
    }
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);
    if (kind === 'plaster') {
      const rnd = lcg(11);
      const dots = Math.min(9000, Math.round((W * H) / 180));
      for (let i = 0; i < dots; i += 1) {
        ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)';
        const s = 1 + rnd() * (W / 500);
        ctx.fillRect(rnd() * W, rnd() * H, s, s);
      }
      // Soft trowel clouds.
      for (let i = 0; i < 14; i += 1) {
        const x = rnd() * W;
        const y = rnd() * H;
        const r = (0.1 + rnd() * 0.25) * W;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, rnd() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    lightWash(ctx, W, H, l, 1);
  };

  // ── texture ───────────────────────────────────────────────────────────
  const drawTex = (ctx, tex, x, y, w, h, crop = false) => {
    if (!tex || !tex.width || !tex.height) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, w, h); return; }
    if (!crop) { ctx.drawImage(tex, 0, 0, tex.width, tex.height, x, y, w, h); return; }
    const ta = tex.width / tex.height;
    const ra = w / h;
    let sw = tex.width;
    let sh = tex.height;
    if (ta > ra) sw = tex.height * ra; else sh = tex.width / ra;
    ctx.drawImage(tex, (tex.width - sw) / 2, (tex.height - sh) / 2, sw, sh, x, y, w, h);
  };

  const withShadow = (ctx, sh, alpha, fn) => {
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${alpha})`;
    ctx.shadowBlur = sh.blur;
    ctx.shadowOffsetX = sh.dx;
    ctx.shadowOffsetY = sh.dy;
    fn();
    ctx.restore();
  };

  const poly = (ctx, pts) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
  };

  // A diagonal glare band whose position follows the key light.
  const glare = (ctx, r, l, alpha) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    const gx = r.x + r.w * clamp(1 - l.x, 0, 1);
    const g = ctx.createLinearGradient(gx - r.w * 0.35, r.y, gx + r.w * 0.35, r.y + r.h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  };

  // ── scenes ────────────────────────────────────────────────────────────
  const sceneFramed = (ctx, W, H, tex, o, L, l) => {
    const { art, outer, border } = L;
    const frameW = border * 0.34;
    const sh = shadowOffset(l, W, H, 0.8);
    withShadow(ctx, sh, 0.45, () => { ctx.fillStyle = o.frameColor; ctx.fillRect(outer.x, outer.y, outer.w, outer.h); });
    // Bevelled frame: the sides facing the light are brighter.
    const lightLeft = l.x < 0.5;
    const lightTop = l.y < 0.5;
    const hi = lighten(o.frameColor, 0.22);
    const lo = darken(o.frameColor, 0.3);
    const mid = o.frameColor;
    const ox = outer.x; const oy = outer.y; const ow = outer.w; const oh = outer.h;
    const ix = ox + frameW; const iy = oy + frameW; const iw = ow - 2 * frameW; const ih = oh - 2 * frameW;
    ctx.fillStyle = lightTop ? hi : lo; poly(ctx, [[ox, oy], [ox + ow, oy], [ix + iw, iy], [ix, iy]]); ctx.fill();
    ctx.fillStyle = lightTop ? lo : hi; poly(ctx, [[ox, oy + oh], [ox + ow, oy + oh], [ix + iw, iy + ih], [ix, iy + ih]]); ctx.fill();
    ctx.fillStyle = lightLeft ? hi : lo; poly(ctx, [[ox, oy], [ix, iy], [ix, iy + ih], [ox, oy + oh]]); ctx.fill();
    ctx.fillStyle = lightLeft ? lo : hi; poly(ctx, [[ox + ow, oy], [ix + iw, iy], [ix + iw, iy + ih], [ox + ow, oy + oh]]); ctx.fill();
    ctx.fillStyle = mid; ctx.globalAlpha = 0.35; ctx.fillRect(ix, iy, iw, ih); ctx.globalAlpha = 1;
    // Mat.
    ctx.fillStyle = o.matColor;
    ctx.fillRect(ix, iy, iw, ih);
    // Bevel cut of the mat opening.
    const bev = Math.max(1.5, border * 0.04);
    ctx.fillStyle = lighten(o.matColor, 0.35);
    ctx.fillRect(art.x - bev, art.y - bev, art.w + 2 * bev, art.h + 2 * bev);
    // Inner shadow cast by the mat onto the print.
    drawTex(ctx, tex, art.x, art.y, art.w, art.h);
    const inner = ctx.createLinearGradient(art.x, art.y, art.x + art.w * 0.04 * (lightLeft ? 1 : 0.2), art.y + art.h * 0.04 * (lightTop ? 1 : 0.2));
    inner.addColorStop(0, 'rgba(0,0,0,0.22)');
    inner.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = inner;
    ctx.fillRect(art.x, art.y, art.w, art.h);
    glare(ctx, { x: art.x, y: art.y, w: art.w, h: art.h }, l, 0.16);
  };

  const sceneBook = (ctx, W, H, tex, o, L, l) => {
    const { art, thickness: t } = L;
    const sh = shadowOffset(l, W, H, 0.7);
    // Page block (cream) right and bottom, drawn behind the cover.
    withShadow(ctx, sh, 0.5, () => { ctx.fillStyle = '#efe8d8'; ctx.fillRect(art.x + t, art.y + t * 0.5, art.w, art.h); });
    ctx.fillStyle = '#e4dcc9';
    ctx.fillRect(art.x + t * 0.5, art.y + t * 0.3, art.w, art.h);
    ctx.strokeStyle = 'rgba(120,105,80,0.35)';
    ctx.lineWidth = Math.max(0.6, t / 30);
    for (let i = 1; i < 6; i += 1) {
      const d = (t * i) / 6;
      ctx.beginPath(); ctx.moveTo(art.x + art.w + d, art.y + d * 0.5 + 2); ctx.lineTo(art.x + art.w + d, art.y + art.h + d * 0.5); ctx.stroke();
    }
    drawTex(ctx, tex, art.x, art.y, art.w, art.h, true);
    // Spine crease and hinge.
    const spine = art.w * 0.07;
    const g = ctx.createLinearGradient(art.x, 0, art.x + spine * 1.6, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.32)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.05)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(art.x, art.y, spine * 1.6, art.h);
    glare(ctx, art, l, 0.14);
  };

  const sceneCanvas = (ctx, W, H, tex, o, L, l) => {
    const { art, thickness: t } = L;
    const sh = shadowOffset(l, W, H, 0.7);
    const edge = '#e9e4d8';
    withShadow(ctx, sh, 0.5, () => {
      ctx.fillStyle = edge;
      poly(ctx, [[art.x, art.y], [art.x + art.w, art.y], [art.x + art.w + t, art.y + t * 0.5], [art.x + art.w + t, art.y + art.h + t * 0.5], [art.x + t, art.y + art.h + t * 0.5], [art.x, art.y + art.h]]);
      ctx.fill();
    });
    const lightRight = l.x > 0.5;
    ctx.fillStyle = darken(edge, lightRight ? 0.08 : 0.24);
    poly(ctx, [[art.x + art.w, art.y], [art.x + art.w + t, art.y + t * 0.5], [art.x + art.w + t, art.y + art.h + t * 0.5], [art.x + art.w, art.y + art.h]]); ctx.fill();
    ctx.fillStyle = darken(edge, l.y > 0.5 ? 0.04 : 0.18);
    poly(ctx, [[art.x, art.y + art.h], [art.x + art.w, art.y + art.h], [art.x + art.w + t, art.y + art.h + t * 0.5], [art.x + t, art.y + art.h + t * 0.5]]); ctx.fill();
    drawTex(ctx, tex, art.x, art.y, art.w, art.h);
    // Weave.
    ctx.save();
    ctx.beginPath(); ctx.rect(art.x, art.y, art.w, art.h); ctx.clip();
    const step = Math.max(2, art.h / 160);
    ctx.lineWidth = Math.max(0.5, step / 3);
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    ctx.beginPath();
    for (let y = art.y; y < art.y + art.h; y += step) { ctx.moveTo(art.x, y); ctx.lineTo(art.x + art.w, y); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    for (let x = art.x; x < art.x + art.w; x += step) { ctx.moveTo(x, art.y); ctx.lineTo(x, art.y + art.h); }
    ctx.stroke();
    ctx.restore();
    // Light falloff across the stretched surface.
    const g = ctx.createLinearGradient(art.x + art.w * l.x, art.y + art.h * l.y, art.x + art.w * (1 - l.x), art.y + art.h * (1 - l.y));
    g.addColorStop(0, 'rgba(255,255,255,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(art.x, art.y, art.w, art.h);
  };

  const sceneAcrylic = (ctx, W, H, tex, o, L, l) => {
    const { art } = L;
    const gap = Math.min(art.w, art.h) * 0.02;
    const far = shadowOffset(l, W, H, 1.5);
    const near = shadowOffset(l, W, H, 0.35);
    // The art on its own shadow plane, then a second, tighter contact shadow.
    withShadow(ctx, far, 0.28, () => { ctx.fillStyle = 'rgba(255,255,255,0.01)'; ctx.fillRect(art.x, art.y, art.w, art.h); });
    withShadow(ctx, near, 0.3, () => { ctx.fillStyle = 'rgba(255,255,255,0.01)'; ctx.fillRect(art.x, art.y, art.w, art.h); });
    drawTex(ctx, tex, art.x, art.y, art.w, art.h);
    // The clear slab: faint tint, bright cut edge on the sides facing the light.
    const e = gap * 0.8;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(art.x - e, art.y - e, art.w + 2 * e, art.h + 2 * e);
    ctx.lineWidth = Math.max(1.2, e);
    const edgeA = (side) => (side ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.28)');
    const rx = art.x - e / 2; const ry = art.y - e / 2; const rw = art.w + e; const rh = art.h + e;
    ctx.strokeStyle = edgeA(l.y < 0.5); ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + rw, ry); ctx.stroke();
    ctx.strokeStyle = edgeA(l.y >= 0.5); ctx.beginPath(); ctx.moveTo(rx, ry + rh); ctx.lineTo(rx + rw, ry + rh); ctx.stroke();
    ctx.strokeStyle = edgeA(l.x < 0.5); ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx, ry + rh); ctx.stroke();
    ctx.strokeStyle = edgeA(l.x >= 0.5); ctx.beginPath(); ctx.moveTo(rx + rw, ry); ctx.lineTo(rx + rw, ry + rh); ctx.stroke();
    // Standoff pins.
    const inset = Math.min(art.w, art.h) * 0.045;
    const pr = Math.max(3, Math.min(art.w, art.h) * 0.014);
    [[art.x + inset, art.y + inset], [art.x + art.w - inset, art.y + inset], [art.x + inset, art.y + art.h - inset], [art.x + art.w - inset, art.y + art.h - inset]].forEach(([px, py]) => {
      withShadow(ctx, { dx: near.dx * 0.5, dy: near.dy * 0.5, blur: pr * 1.2 }, 0.5, () => {
        const g = ctx.createRadialGradient(px - pr * 0.3, py - pr * 0.3, 0, px, py, pr);
        g.addColorStop(0, '#f2f2f2');
        g.addColorStop(1, '#8a8d92');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
      });
    });
    glare(ctx, art, l, 0.3);
  };

  const scenePaper = (ctx, W, H, tex, o, L, l) => {
    const { art } = L;
    const curl = clamp(num(o.curl, 0.6), 0, 1);
    const lift = curl * art.h * 0.07;
    const n = Math.max(8, Math.min(600, Math.ceil(art.w / 2)));
    const dy = (u) => -lift * Math.sin(Math.PI * u) * (0.35 + 0.65 * u);
    const sh = shadowOffset(l, W, H, 0.5 + curl);
    // Silhouette drives the shadow, so the lifted middle casts a longer one.
    const top = []; const bot = [];
    for (let i = 0; i <= n; i += 1) { const u = i / n; top.push([art.x + u * art.w, art.y + dy(u)]); bot.push([art.x + u * art.w, art.y + art.h + dy(u)]); }
    withShadow(ctx, sh, 0.5, () => { ctx.fillStyle = '#f7f5ef'; poly(ctx, top.concat(bot.reverse())); ctx.fill(); });
    const sw = art.w / n;
    for (let i = 0; i < n; i += 1) {
      const u0 = i / n;
      const u1 = (i + 1) / n;
      const y0 = dy(u0);
      const sx0 = (tex && tex.width ? tex.width : 1) * u0;
      const sw0 = (tex && tex.width ? tex.width : 1) / n;
      if (tex && tex.width) ctx.drawImage(tex, sx0, 0, Math.max(1, sw0), tex.height, art.x + u0 * art.w, art.y + y0, sw + 0.6, art.h);
      else { ctx.fillStyle = '#fff'; ctx.fillRect(art.x + u0 * art.w, art.y + y0, sw + 0.6, art.h); }
      // Shade by slope against the light side.
      const slope = (dy(u1) - y0) / sw;
      const facing = clamp(-slope * (l.x < 0.5 ? 1 : -1) * 1.6, -1, 1);
      ctx.fillStyle = facing > 0 ? `rgba(255,255,255,${0.16 * facing})` : `rgba(0,0,0,${0.2 * -facing})`;
      ctx.fillRect(art.x + u0 * art.w, art.y + y0, sw + 0.6, art.h);
    }
    // Bottom edge highlight.
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = Math.max(0.8, art.h / 600);
    ctx.beginPath();
    top.length = 0;
    for (let i = 0; i <= n; i += 1) { const u = i / n; i ? ctx.lineTo(art.x + u * art.w, art.y + art.h + dy(u)) : ctx.moveTo(art.x, art.y + art.h + dy(0)); }
    ctx.stroke();
  };

  const SCENES = { framed: sceneFramed, paper: scenePaper, canvas: sceneCanvas, acrylic: sceneAcrylic, book: sceneBook };

  const resolveOptions = (opts) => {
    const d = cfg().defaults || {};
    const o = opts || {};
    return {
      scene: SCENES[o.scene] ? o.scene : (SCENES[d.scene] ? d.scene : 'framed'),
      backdrop: ['wall', 'plaster', 'studio', 'wood'].includes(o.backdrop) ? o.backdrop : (d.backdrop || 'wall'),
      light: normLight(o.light),
      matColor: o.matColor || d.matColor || '#f4f1ea',
      wallColor: o.wallColor || d.wallColor || '#d9d4cb',
      frameColor: o.frameColor || d.frameColor || '#3a2b20',
      curl: num(o.curl, num(d.curl, 0.6)),
    };
  };

  const render = (ctx, W, H, tex, opts) => {
    const o = resolveOptions(opts);
    const aspect = tex && tex.width && tex.height ? tex.width / tex.height : 1;
    const L = layoutScene(o.scene, W, H, aspect);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    drawBackdrop(ctx, W, H, o.backdrop, o.wallColor, o.light);
    SCENES[o.scene](ctx, W, H, tex, o, L, o.light);
    ctx.restore();
    return L;
  };

  Vectura.MockupRender = { layoutScene, shadowOffset, render, resolveOptions, mix, lighten, darken, parseHex };
})();
