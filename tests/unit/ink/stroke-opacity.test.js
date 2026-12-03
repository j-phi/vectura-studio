import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const loadRuntime = (files) => {
  const win = { performance: { now: () => 0 } };
  win.window = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  files.forEach((rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel }));
  return win;
};

const fakeCtx = () => {
  const log = [];
  const state = {};
  const ctx = new Proxy({}, {
    get(_t, k) {
      if (k === 'log') return log;
      if (k === 'canvas') return { width: 400, height: 200 };
      if (k in state) return state[k];
      return (...a) => { log.push([String(k), ...a]); };
    },
    set(_t, k, v) { state[k] = v; log.push(['set', String(k), v]); return true; },
  });
  return ctx;
};

describe('StrokeOpacity maths', () => {
  let SO;
  beforeAll(() => { SO = loadRuntime(['src/config/stroke-opacity.js', 'src/core/stroke-opacity.js']).Vectura.StrokeOpacity; });

  it('off and junk normalize to null (no profile)', () => {
    expect(SO.normalize(null)).toBeNull();
    expect(SO.normalize({ kind: 'off' })).toBeNull();
    expect(SO.normalize({ kind: 'bogus' })).toBeNull();
    expect(SO.sample(null, 0.5)).toBe(1);
  });

  it('linear runs low to high and reverse flips it', () => {
    const p = SO.normalize({ kind: 'linear', low: 0.2, high: 1 });
    expect(SO.sample(p, 0)).toBeCloseTo(0.2, 6);
    expect(SO.sample(p, 1)).toBeCloseTo(1, 6);
    expect(SO.sample(p, 0.5)).toBeCloseTo(0.6, 6);
    const r = SO.normalize({ kind: 'linear', low: 0.2, high: 1, reverse: true });
    expect(SO.sample(r, 0)).toBeCloseTo(1, 6);
    expect(SO.sample(r, 1)).toBeCloseTo(0.2, 6);
  });

  it('middle peak is low at both ends and high in the middle', () => {
    const p = SO.normalize({ kind: 'middle', low: 0.1, high: 0.9 });
    expect(SO.sample(p, 0)).toBeCloseTo(0.1, 6);
    expect(SO.sample(p, 1)).toBeCloseTo(0.1, 6);
    expect(SO.sample(p, 0.5)).toBeCloseTo(0.9, 6);
    expect(p.reverse).toBeUndefined();
  });

  it('wave starts at low and peaks once per cycle', () => {
    const p = SO.normalize({ kind: 'wave', low: 0, high: 1, cycles: 4 });
    expect(SO.sample(p, 0)).toBeCloseTo(0, 6);
    expect(SO.sample(p, 0.125)).toBeCloseTo(1, 6);
    expect(SO.sample(p, 0.25)).toBeCloseTo(0, 6);
    expect(p.cycles).toBe(4);
  });

  it('clamps values and resolves path meta before the layer', () => {
    const p = SO.normalize({ kind: 'linear', low: -3, high: 9 });
    expect([p.low, p.high]).toEqual([0, 1]);
    const path1 = []; path1.meta = { opacityProfile: { kind: 'middle' } };
    expect(SO.resolve(path1, { opacityProfile: { kind: 'linear' } }).kind).toBe('middle');
    expect(SO.resolve([], { opacityProfile: { kind: 'linear' } }).kind).toBe('linear');
    expect(SO.resolve([], { opacityProfile: { kind: 'off' } })).toBeNull();
  });

  it('stamps stroke metadata for machine output and describes it', () => {
    const paths = [[{ x: 0, y: 0 }, { x: 1, y: 0 }], []];
    SO.stamp(paths, { kind: 'wave', cycles: 2, low: 0.3, high: 0.8 });
    expect(paths[0].meta.opacityProfile).toEqual({ kind: 'wave', low: 0.3, high: 0.8, cycles: 2 });
    expect(SO.describe(paths[0].meta.opacityProfile)).toBe('wave:0.3-0.8x2');
    SO.stamp(paths, null);
    expect(paths[0].meta.opacityProfile).toBeUndefined();
  });
});

describe('ink renderer previews the opacity profile', () => {
  let V;
  beforeAll(() => {
    V = loadRuntime(['src/config/papers.js', 'src/core/paper.js', 'src/config/pen-models.js', 'src/core/pen-model.js',
      'src/config/stroke-opacity.js', 'src/core/stroke-opacity.js', 'src/render/ink-renderer.js']).Vectura;
  });
  const traits = () => {
    const pen = V.PenModel.applyModel({ id: 'p1', color: '#222222', width: 0.3 }, 'sakura-pigma-micron', '05');
    const t = V.PenModel.resolveTraits(pen, V.Paper.forType('cold-press'), V.PAPERS.TYPES['cold-press'] || {});
    t.tier = 2;
    return t;
  };
  const line = () => { const p = []; for (let k = 0; k <= 40; k++) p.push({ x: 5 + k, y: 10 }); return p; };
  const draw = (items) => {
    const ctx = fakeCtx();
    V.InkRenderer.beginFrame();
    V.InkRenderer.drawRun(ctx, items, traits(), { pxPerMm: 8, view: { x: 0, y: 0, w: 60, h: 30 }, runKey: 'k' }, { op: 'source-over', alpha: 1, darken: 0 });
    V.InkRenderer.endFrame();
    return ctx.log;
  };
  const alphasAtStroke = (log) => {
    const out = []; let alpha = 1;
    log.forEach((e) => { if (e[0] === 'set' && e[1] === 'globalAlpha') alpha = e[2]; if (e[0] === 'stroke') out.push(alpha); });
    return out;
  };

  it('a middle-peak stroke is drawn in several alpha steps, faint at the ends and strongest in the middle', () => {
    const p = line(); p.meta = { opacityProfile: { kind: 'middle', low: 0.2, high: 1 } };
    const a = alphasAtStroke(draw([{ path: p, layer: {}, weightScale: 1 }]));
    expect(a.length).toBeGreaterThan(4);
    expect(a[0]).toBeLessThan(0.45);
    expect(a[a.length - 1]).toBeLessThan(0.45);
    expect(Math.max(...a)).toBeGreaterThan(0.95);
    expect(a.indexOf(Math.max(...a))).toBeGreaterThan(1);
    expect(a.indexOf(Math.max(...a))).toBeLessThan(a.length - 2);
  });

  it('a layer-level profile applies to paths without their own', () => {
    const a = alphasAtStroke(draw([{ path: line(), layer: { opacityProfile: { kind: 'linear', low: 0.1, high: 1 } }, weightScale: 1 }]));
    expect(a.length).toBeGreaterThan(4);
    expect(a[0]).toBeLessThan(a[a.length - 1]);
    for (let i = 1; i < a.length; i += 1) expect(a[i]).toBeGreaterThanOrEqual(a[i - 1] - 1e-9);
  });

  it('drawSample paths accept a profile', () => {
    const ctx = fakeCtx();
    const canvas = { width: 200, height: 40, getContext: () => ctx };
    const pen = V.PenModel.applyModel({ id: 'p1', color: '#222222', width: 0.3 }, 'sakura-pigma-micron', '05');
    V.InkRenderer.drawSample(canvas, pen, V.Paper.forType('cold-press'), { widthMm: 25, paths: [{ pts: line().map((q) => ({ x: q.x - 5, y: 2 })), profile: { kind: 'linear', low: 0.1, high: 1 } }] });
    const a = alphasAtStroke(ctx.log);
    expect(a.length).toBeGreaterThan(3);
    expect(a[0]).toBeLessThan(a[a.length - 1]);
  });
});
