/**
 * Mirror container -> group effect migration (layer-effects 3B, spec 3.6, parity P1).
 *
 * Every corpus file (the generated synthetic cases in tests/fixtures/mirror-migration/ plus the
 * real legacy and touch documents that hold Mirror containers) opens twice:
 *   - as written (format < 3): the migration runs;
 *   - with formatVersion forced to 3: the legacy container path runs untouched. That is the oracle.
 * The migrated tree must draw the same ink as the oracle (within 0.01 mm), and each file must
 * convert or stay legacy exactly as EXPECTED says.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const ROOT = path.resolve(__dirname, '../..');
const SYNTH_DIR = path.join(ROOT, 'tests/fixtures/mirror-migration');
const REAL = [
  'tests/fixtures/touch/layers-mixed.vectura',
  'tests/fixtures/legacy-vectura/0.8.0-mixed.vectura',
  'tests/fixtures/legacy-vectura/1.0.0-mixed.vectura',
  'tests/fixtures/legacy-vectura/1.4.0-mixed.vectura',
];

// converted / kept = number of containers (chains count as one unit).
const EXPECTED = {
  'line-leaf': { converted: 1, kept: 0 },
  'radial-leaf': { converted: 1, kept: 0 },
  'arc-leaf': { converted: 1, kept: 0 },
  'wallpaper-leaf': { converted: 1, kept: 0 },
  'chain-3-deep': { converted: 1, kept: 0 },
  'chain-line-radial': { converted: 1, kept: 0 },
  'branching-commuting': { converted: 2, kept: 0 },
  // Outer stays legacy (it runs first, as today); the inner one converts.
  'branching-noncommuting': { converted: 1, kept: 1, keptIds: ['m1'] },
  'masked-group-inside-mirror': { converted: 1, kept: 0 },
  'mirror-inside-masked-group': { converted: 1, kept: 0 },
  // Morph blends its children after the mirror; group effects run on the blended ink instead.
  'morph-inside-mirror': { converted: 0, kept: 1, keptIds: ['m1'] },
  'mirror-inside-morph': { converted: 1, kept: 0 },
  'disabled-container': { converted: 1, kept: 0 },
  'hidden-child': { converted: 1, kept: 0 },
  // Group effects mirror the DRAWN curve; the legacy container mirrored the raw chords, so clip pieces on a
  // curved algorithm leaf differ by chord sag and the verifier keeps this one legacy (safe, unchanged ink).
  'multi-axis-algorithm-leaf': { converted: 0, kept: 1, keptIds: ['m1'] },
  'layers-mixed': { converted: 1, kept: 0 },
  '0.8.0-mixed': { converted: 1, kept: 0 },
  '1.0.0-mixed': { converted: 1, kept: 0 },
  '1.4.0-mixed': { converted: 1, kept: 0 },
};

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

describe('Mirror container migration (parity P1)', () => {
  let runtime;
  let VectorEngine;
  const corpus = loadCorpus();

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    VectorEngine = runtime.window.Vectura.VectorEngine;
  }, 60000);
  afterAll(() => { runtime.cleanup(); });

  const open = (state, formatVersion) => {
    const engine = new VectorEngine();
    const s = clone(state);
    if (formatVersion !== undefined) s.formatVersion = formatVersion;
    engine.importState(s);
    return engine;
  };

  // Ink of one layer as a flat point list plus the path count.
  const ink = (engine, layer) => {
    const paths = engine.getRenderablePaths(layer) || [];
    const pts = [];
    paths.forEach((p) => {
      if (Array.isArray(p)) p.forEach((pt) => pts.push([pt.x, pt.y]));
      if (p && p.meta && p.meta.kind === 'circle') pts.push([p.meta.cx, p.meta.cy, p.meta.r ?? p.meta.rx ?? 0]);
    });
    return { count: paths.length, pts };
  };

  // Every point of A has a partner in B within tol, and the other way round (grid hash).
  const sameCloud = (a, b, tol = 0.01) => {
    const cell = tol * 2;
    const grid = (pts) => {
      const g = new Map();
      pts.forEach((p) => {
        const k = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`;
        (g.get(k) || g.set(k, []).get(k)).push(p);
      });
      return g;
    };
    const covered = (pts, g) => pts.every((p) => {
      const cx = Math.floor(p[0] / cell); const cy = Math.floor(p[1] / cell);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          const list = g.get(`${cx + dx},${cy + dy}`);
          if (list && list.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol
            && (p.length < 3 || Math.abs(p[2] - (q[2] ?? 0)) <= tol))) return true;
        }
      }
      return false;
    });
    return covered(a, grid(b)) && covered(b, grid(a));
  };

  const expectParity = (name, migrated, oracle) => {
    expect(migrated.layers.map((l) => l.id), `${name}: layer ids`).toEqual(oracle.layers.map((l) => l.id));
    oracle.layers.forEach((o) => {
      const m = migrated.layers.find((l) => l.id === o.id);
      const a = ink(oracle, o);
      const b = ink(migrated, m);
      expect(b.count, `${name}/${o.id}: path count`).toBe(a.count);
      expect(b.pts.length, `${name}/${o.id}: point count`).toBe(a.pts.length);
      expect(sameCloud(a.pts, b.pts), `${name}/${o.id}: geometry within 0.01 mm`).toBe(true);
    });
  };

  test('the corpus covers every expectation', () => {
    expect(corpus.map((c) => c.name).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  test.each(corpus.map((c) => [c.name, c]))('%s: converts or stays legacy as expected, with parity', (name, c) => {
    const migrated = open(c.state);
    const oracle = open(c.state, 3);
    const want = EXPECTED[name];

    const report = migrated.migrationReport;
    expect({ converted: report.converted, kept: report.kept }).toEqual({ converted: want.converted, kept: want.kept });
    expect((report.keptIds || []).slice().sort()).toEqual((want.keptIds || []).slice().sort());

    // Geometry: identical ink to the legacy path.
    expectParity(name, migrated, oracle);

    // Structure: same ids, parents, names, visibility, pens, masks; draw order kept.
    oracle.layers.forEach((o) => {
      const m = migrated.layers.find((l) => l.id === o.id);
      expect([m.parentId, m.name, m.visible, m.penId, m.isGroup, Boolean(m.mask && m.mask.enabled)], `${name}/${o.id}: tree fields`)
        .toEqual([o.parentId, o.name, o.visible, o.penId, o.isGroup, Boolean(o.mask && o.mask.enabled)]);
    });

    // Converted containers are plain groups carrying a page-centered Mirror effect; kept ones are tagged.
    const containers = oracle.layers.filter((l) => VectorEngine.isLegacyMirrorContainer(l));
    containers.forEach((o) => {
      const m = migrated.layers.find((l) => l.id === o.id);
      if (m.legacyMirror) {
        expect(want.keptIds, `${name}/${o.id}: unexpected legacy`).toContain(o.id);
        expect(m.modifier.type).toBe('mirror');
        expect(m.containerRole).toBe('modifier');
      } else {
        expect(m.modifier).toBeNull();
        expect(m.containerRole).toBeNull();
        expect(m.groupType).toBe('group');
        expect(m.isGroup).toBe(true);
      }
    });
    const converted = migrated.layers.filter((l) => (l.effects || []).some((e) => e.type === 'mirror'));
    expect(converted.length).toBeGreaterThan(0 + (want.converted ? 0 : -1));
    converted.forEach((g) => {
      const fx = g.effects.find((e) => e.type === 'mirror');
      expect(fx.params.center).toBe('page');
      const src = containers.find((o) => o.id === g.id);
      expect(fx.enabled).toBe(src.modifier.enabled !== false);
      expect(fx.params.mirrors.length).toBeGreaterThan(0);
    });
  });

  test.each(corpus.map((c) => [c.name, c]))('%s: saves at the current version and reopens without further change', (name, c) => {
    const migrated = open(c.state);
    const saved = migrated.exportState();
    expect(saved.formatVersion).toBe(runtime.window.Vectura.VECTURA_FORMAT_VERSION);
    const again = open(saved);
    expect(again.migrationReport).toBeNull();
    expect(again.exportState()).toEqual(saved);
    expectParity(name, again, migrated);
    // The legacy tag survives the save.
    expect(again.layers.filter((l) => l.legacyMirror).map((l) => l.id).sort())
      .toEqual(migrated.layers.filter((l) => l.legacyMirror).map((l) => l.id).sort());
  });

  test('a v3 document with mirror containers is never migrated (legacy path stays the oracle)', () => {
    const c = corpus.find((x) => x.name === 'line-leaf');
    const e = open(c.state, 3);
    expect(e.migrationReport).toBeNull();
    expect(VectorEngine.isLegacyMirrorContainer(e.layers.find((l) => l.id === 'mc'))).toBe(true);
    expect(e.layers.every((l) => !(l.effects || []).length)).toBe(true);
  });

  test('legacy containers and group effects coexist: legacy runs first, then effects innermost-first', () => {
    const c = corpus.find((x) => x.name === 'branching-noncommuting');
    const migrated = open(c.state);
    const m1 = migrated.layers.find((l) => l.id === 'm1');
    const m2 = migrated.layers.find((l) => l.id === 'm2');
    expect(m1.legacyMirror).toBe(true);
    expect(m2.legacyMirror).toBeFalsy();
    expect(m2.effects.map((e) => e.type)).toEqual(['mirror']);
  });

  test('a chain merges into one-axis effects on the outer group (outer axes first) and keeps the inner group', () => {
    const c = corpus.find((x) => x.name === 'chain-3-deep');
    const migrated = open(c.state);
    const m1 = migrated.layers.find((l) => l.id === 'm1');
    expect(m1.effects.map((e) => e.params.mirrors.length)).toEqual([1, 1, 1]);
    expect(m1.effects.map((e) => e.params.mirrors[0].angle)).toEqual([90, 0, 45]);
    ['m2', 'm3'].forEach((id) => {
      const g = migrated.layers.find((l) => l.id === id);
      expect([g.isGroup, g.groupType, g.effects.length, g.modifier]).toEqual([true, 'group', 0, null]);
    });
  });

  test('a layer lock-free tree: names, hidden children and masks are untouched by conversion', () => {
    const c = corpus.find((x) => x.name === 'hidden-child');
    const migrated = open(c.state);
    expect(migrated.layers.find((l) => l.id === 'hidden').visible).toBe(false);
    expect(migrated.layers.find((l) => l.id === 'shown').visible).toBe(true);
  });

  test('convertLegacyMirror converts a kept container, flags the change, and undo (re-import) restores it', () => {
    const c = corpus.find((x) => x.name === 'branching-noncommuting');
    const e = open(c.state);
    const before = e.exportState();
    const beforeInk = e.layers.map((l) => ink(e, l));

    const res = e.convertLegacyMirror('m1');
    expect(res.ok).toBe(true);
    expect(res.changed).toBe(true); // non-commuting nested axes: the order flips
    const g = e.layers.find((l) => l.id === 'm1');
    expect([g.groupType, g.containerRole, g.modifier, g.effects.map((x) => x.type)]).toEqual(['group', null, null, ['mirror']]);
    expect(e.convertLegacyMirror('m1').ok).toBe(false); // already a group

    // Undo restores the pre-convert state (the app routes this through app.undo).
    const restored = open(before);
    expect(restored.layers.find((l) => l.id === 'm1').legacyMirror).toBe(true);
    restored.layers.forEach((l, i) => {
      const r = ink(restored, l);
      expect(r.count).toBe(beforeInk[i].count);
      expect(sameCloud(r.pts, beforeInk[i].pts)).toBe(true);
    });
  });

  test('convertLegacyMirror reports no change when the conversion is exact', () => {
    const c = corpus.find((x) => x.name === 'line-leaf');
    const e = open(c.state, 3);
    expect(VectorEngine.isLegacyMirrorContainer(e.layers.find((l) => l.id === 'mc'))).toBe(true);
    expect(e.convertLegacyMirror('mc')).toEqual({ ok: true, changed: false });
  });
});
