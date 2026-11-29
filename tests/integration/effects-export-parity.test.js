/**
 * Layer Effects: SVG export parity (layer-effects W3 fix, review P1-1).
 *
 * File > Export SVG must draw what the canvas draws. Group effects (Mirror groups, migrated
 * Mirror containers, a group Twist) used to be dropped from the export. The oracle for the
 * migration corpus is the same document opened as format 3: legacy Mirror containers stay
 * containers there and export exactly as the base app does.
 */
const fs = require('fs');
const path = require('path');
const { bootPresetCorpusApp } = require('../helpers/preset-corpus');
const { extractElements, resample } = require('../helpers/svg-geometry-compare');

const ROOT = path.resolve(__dirname, '../..');
const SYNTH_DIR = path.join(ROOT, 'tests/fixtures/mirror-migration');
const REAL = [
  'tests/fixtures/touch/layers-mixed.vectura',
  'tests/fixtures/legacy-vectura/0.8.0-mixed.vectura',
  'tests/fixtures/legacy-vectura/1.0.0-mixed.vectura',
  'tests/fixtures/legacy-vectura/1.4.0-mixed.vectura',
];
const clone = (v) => JSON.parse(JSON.stringify(v));

const loadCorpus = () => {
  const out = [];
  fs.readdirSync(SYNTH_DIR).filter((f) => f.endsWith('.json')).sort().forEach((f) => {
    out.push({ name: f.replace(/\.json$/, ''), state: JSON.parse(fs.readFileSync(path.join(SYNTH_DIR, f), 'utf8')) });
  });
  REAL.forEach((rel) => {
    const parsed = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    const state = (parsed.state && parsed.state.engine) || parsed.engine || parsed.state;
    out.push({ name: path.basename(rel).replace(/\.vectura$/, ''), state });
  });
  return out;
};

// Every drawn element as an arc-length resampled polyline; the multiset is what is compared (draw order may differ).
const bag = (svg) => extractElements(svg).map((e) => resample(e.points, 24));
const dist = (a, b) => {
  let worst = 0;
  for (let i = 0; i < a.length; i += 1) worst = Math.max(worst, Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y));
  return worst;
};
// A path and its reverse are the same stroke.
const pathDist = (a, b) => Math.min(dist(a, b), dist(a, b.slice().reverse()));
const sameBag = (actual, oracle, tol = 0.05) => {
  const A = bag(actual); const B = bag(oracle);
  if (A.length !== B.length) return { ok: false, reason: `path count ${A.length} vs ${B.length}` };
  const used = new Set();
  for (const a of A) {
    let hit = -1;
    for (let j = 0; j < B.length; j += 1) {
      if (!used.has(j) && pathDist(a, B[j]) <= tol) { hit = j; break; }
    }
    if (hit < 0) return { ok: false, reason: 'a path has no partner within tolerance' };
    used.add(hit);
  }
  return { ok: true, reason: '' };
};

describe('SVG export carries group effects', () => {
  let ctx;
  const corpus = loadCorpus();
  beforeAll(async () => { ctx = await bootPresetCorpusApp(); }, 60000);
  afterAll(() => { ctx?.cleanup(); });

  const openState = async (state, formatVersion) => {
    ctx.reset();
    const doc = JSON.parse(await ctx.saveProject());
    const s = clone(state);
    if (formatVersion !== undefined) s.formatVersion = formatVersion;
    doc.state.engine = s;
    await ctx.openProject(JSON.stringify(doc));
    ctx.app.computeDisplayGeometry();
  };

  test.each(corpus.map((c) => [c.name, c]))('%s: migrated export equals the legacy-container export', async (name, c) => {
    await openState(c.state, 3);
    const oracle = (await ctx.exportSvg()).svg;
    await openState(c.state);
    const migrated = (await ctx.exportSvg()).svg;
    const res = sameBag(migrated, oracle);
    expect(res.reason, name).toBe('');
    expect(res.ok).toBe(true);
  }, 60000);

  const rendered = (e) => {
    const out = [];
    e.layers.filter((l) => !l.isGroup && l.visible).forEach((l) => (e.getRenderablePaths(l) || []).forEach((p) => out.push(p)));
    return out;
  };

  test('a Mirror group made by wrapping two layers exports mirrored, as drawn', async () => {
    ctx.reset();
    const { app, window } = ctx;
    const e = app.engine;
    e.layers.length = 0;
    const a = e.addShapeLayer('A', [[{ x: 60, y: 60 }, { x: 100, y: 80 }, { x: 130, y: 65 }]]);
    const b = e.addShapeLayer('B', [[{ x: 70, y: 120 }, { x: 110, y: 110 }]]);
    e.generate(a); e.generate(b);
    app.computeDisplayGeometry();
    const plain = (await ctx.exportSvg()).svg;
    const res = window.Vectura.EffectsOps.wrapInMirrorGroup(e, [a, b], 'line');
    expect(res.groupId).toBeTruthy();
    app.computeDisplayGeometry();
    const mirrored = (await ctx.exportSvg()).svg;
    expect(bag(mirrored).length).toBeGreaterThan(bag(plain).length);
    expect(bag(mirrored).length).toBe(rendered(e).length);
  }, 60000);

  test('a group Twist reaches the export exactly as rendered', async () => {
    ctx.reset();
    const { app, window } = ctx;
    const e = app.engine;
    e.layers.length = 0;
    const a = e.addShapeLayer('A', [[{ x: 90, y: 90 }, { x: 150, y: 90 }], [{ x: 90, y: 110 }, { x: 150, y: 110 }]]);
    e.generate(a);
    const gid = e.addGroupLayer();
    e.layers.find((l) => l.id === a).parentId = gid;
    const g = e.layers.find((l) => l.id === gid);
    const tw = window.Vectura.Effects.create('twist');
    tw.params = { ...tw.params, angle: 40 };
    g.effects = [tw];
    app.computeDisplayGeometry();
    const svg = (await ctx.exportSvg()).svg;
    const want = rendered(e);
    const straight = want.every((p) => p.length === 2);
    expect(straight).toBe(false); // the twist bent the lines
    expect(bag(svg).length).toBe(want.length);
    // the exported polylines are the rendered ones
    const wantBag = want.map((p) => resample(p.map((pt) => ({ x: pt.x, y: pt.y })), 24));
    const got = bag(svg);
    wantBag.forEach((w) => expect(got.some((x) => pathDist(w, x) < 0.05)).toBe(true));
  }, 60000);
});
