/*
 * w3 ink-a: with coverage compensation and the stroke opacity profile OFF, rendering and generation are byte-identical.
 * The hashes were recorded on the base commit (502d4f94), before any w3 ink-a change.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const sha = (v) => crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');

const loadRuntime = (files) => {
  const win = { performance: { now: () => 0 } };
  win.window = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  files.forEach((rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel }));
  return win;
};

const fakeCtx = () => {
  const log = [];
  const rnd = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  const state = {};
  return new Proxy({}, {
    get(_t, k) {
      if (k === 'log') return log;
      if (k === 'canvas') return { width: 400, height: 200 };
      if (k in state) return state[k];
      return (...a) => { log.push([String(k), ...a.map(rnd)]); };
    },
    set(_t, k, v) { state[k] = v; log.push(['set', String(k), rnd(v)]); return true; },
  });
};

describe('w3 ink-a options off = identical', () => {
  it('ink renderer drawRun call log is unchanged for plain paths', () => {
    const win = loadRuntime(['src/config/papers.js', 'src/core/paper.js', 'src/config/pen-models.js', 'src/core/pen-model.js', 'src/render/ink-renderer.js']);
    const V = win.Vectura;
    const pen = V.PenModel.applyModel({ id: 'p1', color: '#222222', width: 0.3 }, 'sakura-pigma-micron', '05');
    const paper = V.Paper.forType('cold-press');
    const t = V.PenModel.resolveTraits(pen, paper, V.PAPERS.TYPES['cold-press'] || {});
    t.tier = 2;
    const mk = (i) => { const p = []; for (let k = 0; k <= 20; k++) p.push({ x: 5 + k * 2, y: 10 + i * 3 + Math.sin(k / 3 + i) }); return p; };
    const items = [0, 1, 2, 3].map((i) => ({ path: mk(i), layer: { id: 'L' }, weightScale: 1 }));
    const ctx = fakeCtx();
    V.InkRenderer.beginFrame();
    V.InkRenderer.drawRun(ctx, items, t, { pxPerMm: 8, view: { x: 0, y: 0, w: 50, h: 30 }, runKey: 'k' }, { op: 'source-over', alpha: 0.9, darken: 0 });
    V.InkRenderer.endFrame();
    expect(ctx.log.length).toBeGreaterThan(10);
    expect(sha(ctx.log)).toBe('b2f778b3ae5c0a49c0d8631ab4f559cd4fb689a07375ae5d0c8bd5837d2acb24');
  });

  it('Image Trace output is unchanged with compensation off', () => {
    const win = loadRuntime([
      'src/config/fields.js', 'src/core/fields/field-map.js', 'src/core/algorithms/image-source-util.js', 'src/config/tone.js',
      'src/core/tone/tone-map.js', 'src/core/tone/stroke-styles.js', 'src/core/tone/line-style-util.js', 'src/core/tone/contour-trace.js',
      'src/core/tone/styles/hatch.js', 'src/core/algorithms/image-trace.js',
    ]);
    const V = win.Vectura;
    const w = 64; const h = 48; const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.round(255 * (x / (w - 1))); const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; }
    V.IMAGE_SOURCES['t-grad'] = { width: w, height: h, data };
    const p = { imageId: 't-grad', imageSrc: '', brightness: 0, contrast: 0, gamma: 1, blackPoint: 0, whitePoint: 100,
      stack: [{ id: 's1', style: 'hatch', visible: true, mask: 'all', maskLo: 0.3, maskHi: 1, penId: '', params: { angleDeg: 45, spacingMm: 0.5 } }] };
    const paths = V.AlgorithmRegistry.imageTrace.generate(p, null, null, { width: 297, height: 210, m: 20, dW: 257, dH: 170, penWidth: 0.3 });
    expect(paths.length).toBeGreaterThan(50);
    expect(sha(paths.map((q) => ({ m: q.meta, pts: Array.from(q).map((pt) => [Math.round(pt.x * 1e4), Math.round(pt.y * 1e4)]) })))).toBe('4ebb28c727ac33b5ea1befe6c52033bbdab80d311535b50b977710752610c518');
  });
});
