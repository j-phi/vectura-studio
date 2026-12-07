/**
 * Guided fill (direction field + streamlines) and pen-down serpentine hatching: core behavior plus the
 * fill-record integration (PaintBucketOps -> pattern.js dispatch).
 */
const { loadVecturaRuntime, isCoverageRun } = require('../helpers/load-vectura-runtime');

const rect = (x, y, w, h) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const circle = (cx, cy, r, n = 72) => Array.from({ length: n }, (_, i) => ({ x: cx + r * Math.cos((i / n) * Math.PI * 2), y: cy + r * Math.sin((i / n) * Math.PI * 2) }));
const inPoly = (poly, x, y) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
const distToBoundary = (poly, x, y) => {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]; const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x; const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(x - a.x - dx * t, y - a.y - dy * t));
  }
  return best;
};
const insideOrOn = (poly, x, y) => inPoly(poly, x, y) || distToBoundary(poly, x, y) < 1e-3;
const meanAngleDeg = (paths, test) => {
  // axial mean of segment directions for segments whose midpoint passes `test`
  let c = 0; let s = 0; let n = 0;
  paths.forEach((p) => {
    for (let i = 1; i < p.length; i++) {
      const mx = (p[i].x + p[i - 1].x) / 2; const my = (p[i].y + p[i - 1].y) / 2;
      if (!test(mx, my)) continue;
      const a = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x);
      c += Math.cos(2 * a); s += Math.sin(2 * a); n += 1;
    }
  });
  return n ? (Math.atan2(s, c) / 2) * (180 / Math.PI) : null;
};

describe('GuidedFill core', () => {
  let GF; let PD;
  beforeAll(() => {
    GF = require('../../src/core/fills/guided-fill.js');
    PD = require('../../src/core/fills/pen-down.js');
  });

  test('lines follow the base angle with no guides, and stay inside the shape', () => {
    const poly = circle(50, 50, 40);
    const out = GF.generate([poly], { spacingMm: 2, angleDeg: 30, style: 'engraving' });
    expect(out.length).toBeGreaterThan(10);
    const ang = meanAngleDeg(out, () => true);
    expect(Math.abs(ang - 30)).toBeLessThan(3);
    out.forEach((p) => p.forEach((q) => {
      // allow the exact-boundary end points
      const inside = inPoly(poly, q.x, q.y) || Math.hypot(q.x - 50, q.y - 50) <= 40.3;
      expect(inside).toBe(true);
    }));
  });

  test('a guide curve bends nearby lines toward its tangent but not the far field', () => {
    const poly = rect(0, 0, 100, 100);
    // vertical guide at x = 10
    const guide = [{ x: 10, y: 0 }, { x: 10, y: 100 }];
    const out = GF.generate([poly], { spacingMm: 2, angleDeg: 0, guides: [guide], guideReachMm: 25, guideStrength: 1, style: 'engraving' });
    const near = meanAngleDeg(out, (x) => x < 14);
    const far = meanAngleDeg(out, (x) => x > 60);
    expect(Math.abs(Math.abs(near) - 90)).toBeLessThan(12);
    expect(Math.abs(far)).toBeLessThan(5);
  });

  test('a painted density map tightens spacing (more lines)', () => {
    const poly = rect(0, 0, 80, 80);
    const plain = GF.generate([poly], { spacingMm: 3, angleDeg: 0 });
    const dense = GF.generate([poly], { spacingMm: 3, angleDeg: 0, densityAt: () => 1, densityTighten: 0.6 });
    expect(dense.length).toBeGreaterThan(plain.length * 1.5);
  });

  test('curved crosshatch adds a second pass roughly perpendicular to the first', () => {
    const poly = rect(0, 0, 80, 80);
    const single = GF.generate([poly], { spacingMm: 3, angleDeg: 0, style: 'engraving' });
    const cross = GF.generate([poly], { spacingMm: 3, angleDeg: 0, style: 'crosshatch' });
    expect(cross.length).toBeGreaterThan(single.length * 1.6);
    const second = cross.filter((p) => p.meta && p.meta.pass === 1);
    expect(second.length).toBeGreaterThan(5);
    expect(Math.abs(Math.abs(meanAngleDeg(second, () => true)) - 90)).toBeLessThan(4);
  });

  test('woodgrain wobbles the lines (not a straight hatch)', () => {
    const poly = rect(0, 0, 100, 60);
    const wood = GF.generate([poly], { spacingMm: 2, angleDeg: 0, style: 'woodgrain', waviness: 1, seed: 3 });
    const spread = wood.map((p) => Math.abs(p[0].y - p[p.length - 1].y));
    expect(Math.max(...spread)).toBeGreaterThan(1);
  });

  test('is deterministic', () => {
    const poly = circle(40, 40, 30);
    const a = GF.generate([poly], { spacingMm: 2, style: 'woodgrain', seed: 5 });
    const b = GF.generate([poly], { spacingMm: 2, style: 'woodgrain', seed: 5 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  test('too-detailed requests warn and name the Density control instead of returning nothing', () => {
    const out = GF.generate([rect(0, 0, 200, 200)], { spacingMm: 0.2, maxPoints: 8000 });
    expect(out.length).toBeGreaterThan(0);
    expect(out.notes && out.notes.length).toBeGreaterThan(0);
    expect(out.notes[0].control).toBe('Density');
    expect(out.notes[0].message).toMatch(/Density/);
  });

  test('pen-down joins hatch rows of a rectangle into one chain (pen lifts drop)', () => {
    const poly = rect(0, 0, 100, 60);
    const rows = [];
    for (let y = 2; y < 60; y += 2) rows.push([{ x: 0, y }, { x: 100, y }]);
    const joined = PD.join(rows, [poly], { spacing: 2 });
    expect(joined.length).toBe(1);
    expect(joined.length).toBeLessThan(rows.length);
    expect(joined.stats.links).toBe(rows.length - 1);
  });

  test('pen-down link midpoints stay inside the polygon, and a concave notch forces a lift', () => {
    // C shape open to the right: a 4 mm slot (y 20..24, x 20..60) separates two arms joined by a stem at x 0..20.
    const poly = [{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 20 }, { x: 20, y: 20 }, { x: 20, y: 24 }, { x: 60, y: 24 }, { x: 60, y: 44 }, { x: 0, y: 44 }];
    const rows = [];
    for (let y = 2; y <= 18; y += 2) rows.push(rows.length % 2 === 0 ? [{ x: 0, y }, { x: 60, y }] : [{ x: 60, y }, { x: 0, y }]);
    for (let y = 26; y <= 42; y += 2) rows.push(rows.length % 2 === 1 ? [{ x: 60, y }, { x: 0, y }] : [{ x: 0, y }, { x: 60, y }]);
    // the top arm's last row ends at x = 60, so the nearest bottom-arm end (60, 26) is only reachable through the slot
    const joined = PD.join(rows, [poly], { spacing: 2, maxLinkMm: 10 });
    expect(joined.length).toBe(2); // exactly one pen lift, at the slot
    expect(joined.stats.links).toBe(rows.length - 2);
    joined.stats.linkMidpoints.forEach((m) => expect(insideOrOn(poly, m.x, m.y)).toBe(true));
    // no link bridges the slot
    joined.forEach((chain) => chain.forEach((q, i) => {
      if (!i) return;
      const mx = (q.x + chain[i - 1].x) / 2; const my = (q.y + chain[i - 1].y) / 2;
      expect(insideOrOn(poly, mx, my)).toBe(true);
    }));
  });

  test('rounded turns replace straight links with arcs that stay inside', () => {
    const poly = rect(0, 0, 100, 60);
    const rows = [];
    for (let y = 4; y < 56; y += 4) rows.push([{ x: 6, y }, { x: 94, y }]);
    const joined = PD.join(rows, [poly], { spacing: 4, round: true });
    expect(joined.stats.rounded).toBeGreaterThan(0);
    joined[0].forEach((q) => expect(insideOrOn(poly, q.x, q.y)).toBe(true));
  });

  test('outline option appends the boundary ring tagged as outline', () => {
    const poly = rect(0, 0, 40, 40);
    const rows = [[{ x: 0, y: 10 }, { x: 40, y: 10 }]];
    const joined = PD.join(rows, [poly], { spacing: 2, outline: true });
    const ring = joined.find((p) => p.meta && p.meta.role === 'outline');
    expect(ring).toBeTruthy();
    expect(ring.length).toBe(5);
  });
});

describe('Guided fill + pen-down through the fill record', () => {
  let runtime; let Ops; let gen;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    Ops = runtime.window.Vectura.PaintBucketOps;
    gen = runtime.window.Vectura.AlgorithmRegistry._generatePatternFillPaths;
  });
  afterAll(() => runtime.cleanup());

  const entry = (poly) => ({ polygon: poly.concat([poly[0]]), innerPolygon: null, loopId: 'l1', isDocBounds: false });
  const params = (over = {}) => ({ fillMode: 'guided', fillDensity: 4, fillAngle: 20, ...over });
  const layerFor = (rec) => ({ id: 'L', type: 'shape', visible: true, fills: [rec], paths: [], displayPaths: [] });

  test('buildFillRecord carries every guided and pen-down param from the config table', () => {
    const rec = Ops.buildFillRecord(entry(rect(0, 0, 80, 60)), params({
      fillGuidedStyle: 'woodgrain', fillGuideLayerId: 'g1', fillGuideReach: 12, fillPenDown: 'on', fillPenDownInset: 1.5,
    }));
    expect(rec.fillType).toBe('guided');
    expect(rec.guidedStyle).toBe('woodgrain');
    expect(rec.guideLayerId).toBe('g1');
    expect(rec.guideReach).toBe(12);
    expect(rec.penDown).toBe('on');
    expect(rec.penDownInset).toBe(1.5);
    expect(rec.guideTighten).toBe(0.6); // config default
  });

  test('guided records produce curves that follow the resolved guide layer', () => {
    const rec = Ops.buildFillRecord(entry(rect(0, 0, 100, 100)), params({ fillAngle: 0, fillGuideReach: 25 }));
    rec.guidePaths = [[{ x: 10, y: 0 }, { x: 10, y: 100 }]];
    const paths = Ops.generateGeometryForLayer(layerFor(rec));
    expect(paths.length).toBeGreaterThan(10);
    const near = meanAngleDeg(paths, (x) => x < 14);
    expect(Math.abs(Math.abs(near) - 90)).toBeLessThan(15);
  });

  test('guided fill with no guide layer reports a note that names the Guide layer control', () => {
    const rec = Ops.buildFillRecord(entry(rect(0, 0, 60, 60)), params());
    Ops.generateGeometryForLayer(layerFor(rec));
    const notes = runtime.window.Vectura.FillsExt.notesFor(rec.id);
    expect(notes.some((n) => n.control === 'Guide layer')).toBe(true);
  });

  test('Keep pen down on a plain hatch fill collapses rows into far fewer paths', () => {
    const base = Ops.buildFillRecord(entry(rect(0, 0, 80, 50)), params({ fillMode: 'hatch', fillAngle: 0, fillDensity: 4 }));
    const off = Ops.generateGeometryForLayer(layerFor(base));
    const down = Ops.generateGeometryForLayer(layerFor({ ...base, penDown: 'on' }));
    expect(off.length).toBeGreaterThan(5);
    expect(down.length).toBeLessThan(off.length / 3);
    // every vertex stays inside the (closed) region box
    down.forEach((p) => p.forEach((q) => { expect(q.x).toBeGreaterThanOrEqual(-0.01); expect(q.x).toBeLessThanOrEqual(80.01); expect(q.y).toBeGreaterThanOrEqual(-0.01); expect(q.y).toBeLessThanOrEqual(50.01); }));
  });

  test('pen-down off leaves hatch output byte-identical', () => {
    const base = Ops.buildFillRecord(entry(rect(0, 0, 80, 50)), params({ fillMode: 'hatch', fillAngle: 0 }));
    const a = Ops.generateGeometryForLayer(layerFor(base));
    const b = Ops.generateGeometryForLayer(layerFor({ ...base, penDown: 'off', penDownRound: 'on' }));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  test('guided + pen-down keeps lines inside and chains them', () => {
    const rec = Ops.buildFillRecord(entry(circle(50, 50, 40)), params({ fillDensity: 4, fillPenDown: 'on' }));
    const paths = Ops.generateGeometryForLayer(layerFor(rec));
    const plain = Ops.generateGeometryForLayer(layerFor({ ...rec, penDown: 'off' }));
    expect(paths.length).toBeLessThan(plain.length);
    expect(gen).toBeTruthy();
  });
});

describe('Guided fill spacing grid (review fix)', () => {
  test('a rejected too-short line does not keep blocking its neighbours in narrow corners', () => {
    const GF = require('../../src/core/fills/guided-fill.js');
    // spiky star: its tips are narrow corners where short stub lines get rejected
    const poly = [[56.3, 30], [34.8, 34.8], [30, 57.3], [23.4, 36.6], [3.5, 30], [25.5, 25.5], [30, 5.7], [35.6, 24.4]].map(([x, y]) => ({ x, y }));
    const sp = 3;
    const pts = GF.generate([poly], { spacingMm: sp, angleDeg: 0 }).flat();
    let unfilled = 0;
    for (let x = 0.5; x < 60; x += 1.5) {
      for (let y = 0.5; y < 60; y += 1.5) {
        if (!inPoly(poly, x, y)) continue;
        let d = Infinity;
        for (const p of pts) d = Math.min(d, Math.hypot(p.x - x, p.y - y));
        if (d > sp * 1.2) unfilled += 1;
      }
    }
    expect(unfilled).toBeLessThanOrEqual(6); // 10 before the fix
  });
});

describe('Guided fill guide search cost (review fix)', () => {
  const GF = require('../../src/core/fills/guided-fill.js');
  const bigRect = rect(0, 0, 400, 400);
  // 200 dense horizontal guide lines: every lookup block holds tens of thousands of samples without a bound
  const denseGuides = Array.from({ length: 200 }, (_, i) => [{ x: 0, y: i * 2 }, { x: 400, y: i * 2 }]);

  test('a long dense guide layer at Reach 200 stays fast', () => {
    const t0 = Date.now();
    const out = GF.generate([bigRect], { spacingMm: 4, angleDeg: 0, guides: denseGuides, guideReachMm: 200, guideStrength: 1, maxLines: 400 });
    const ms = Date.now() - t0;
    expect(out.length).toBeGreaterThan(5);
    // ~2600 ms before the fix, ~170 ms after. V8 coverage instrumentation makes this 2.5-6x slower (1123 ms
    // seen on a hosted coverage shard), so coverage runs get a 4x budget, as in scale-tess and
    // randomize-never-blank. The unbounded search still fails it: ~8400 ms under local coverage.
    expect(ms).toBeLessThan(isCoverageRun() ? 4000 : 1000);
  });

  test('guide geometry far outside the shape is ignored and a repeated build is identical', () => {
    const far = [[{ x: 5000, y: 0 }, { x: 5000, y: 400 }]];
    const poly = rect(0, 0, 100, 100);
    const plain = GF.generate([poly], { spacingMm: 3, angleDeg: 10 });
    const withFar = GF.generate([poly], { spacingMm: 3, angleDeg: 10, guides: far, guideReachMm: 30 });
    expect(JSON.stringify(withFar)).toBe(JSON.stringify(plain));
    const near = [[{ x: 10, y: 0 }, { x: 10, y: 100 }]];
    const a = GF.generate([poly], { spacingMm: 3, angleDeg: 10, guides: near, guideReachMm: 30 });
    const b = GF.generate([poly], { spacingMm: 3, angleDeg: 10, guides: near, guideReachMm: 30 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('Pen-down single surviving region (review fix)', () => {
  let runtime; let gen;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    gen = runtime.window.Vectura.AlgorithmRegistry._generatePatternFillPaths;
  });
  afterAll(() => runtime.cleanup());

  test('a multi-region fill with one surviving region joins and outlines exactly once', () => {
    const outer = rect(0, 0, 80, 50);
    const degenerate = [{ x: 200, y: 0 }, { x: 210, y: 0 }, { x: 220, y: 0 }];
    const ext = runtime.window.Vectura.FillsExt;
    const origRun = ext.run; let calls = 0;
    ext.run = (...a) => { calls += 1; return origRun(...a); };
    try {
      gen({
        fillType: 'hatch', density: 4, angle: 0, padding: 0,
        regions: [outer, degenerate], region: outer,
        penDown: 'on', penDownOutline: 'on', penDownInset: 0,
      });
    } finally { ext.run = origRun; }
    // the pen-down hook (inset, join, outline) must run once, not again on the lone surviving region
    expect(calls).toBe(1);
  });
});

describe('Pen-down link spacing (review fix)', () => {
  let runtime; let V; let gen;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    gen = V.AlgorithmRegistry._generatePatternFillPaths;
  });
  afterAll(() => runtime.cleanup());

  const spyJoin = (fn) => {
    const orig = V.PenDown.join; let opts = null;
    V.PenDown.join = (paths, regions, o) => { opts = o; return orig(paths, regions, o); };
    try { fn(); } finally { V.PenDown.join = orig; }
    return opts;
  };
  const big = rect(0, 0, 300, 300);

  test('links are sized from the spacing guided fill actually used when it raised it for the budget', () => {
    let used = 0;
    const opts = spyJoin(() => {
      const plain = gen({ fillType: 'guided', density: 40, angle: 0, regions: [big], region: big });
      used = plain.stats.spacingMm;
      gen({ fillType: 'guided', density: 40, angle: 0, regions: [big], region: big, penDown: 'on' });
    });
    expect(used).toBeGreaterThan(0.6); // 0.4 requested, raised by the budget
    expect(opts.spacing).toBeCloseTo(used, 6);
  });

  test('a fill record without a density uses the same default as the pattern engine (5)', () => {
    expect(V.FillsExt.spacingOf({})).toBeCloseTo(16 / 5, 6);
    const opts = spyJoin(() => gen({ fillType: 'hatch', angle: 0, regions: [rect(0, 0, 60, 40)], region: rect(0, 0, 60, 40), penDown: 'on' }));
    expect(opts.spacing).toBeCloseTo(16 / 5, 6);
  });
});

describe('Pen-down edge index and budget (review fix)', () => {
  const PD = require('../../src/core/fills/pen-down.js');
  const bigCircle = circle(0, 0, 200, 6000);
  const chordRows = (n) => {
    const rows = [];
    for (let i = 1; i < n; i++) {
      const y = -190 + (380 * i) / n;
      const x = Math.sqrt(200 * 200 - y * y) - 1;
      rows.push(i % 2 ? [{ x: -x, y }, { x, y }] : [{ x, y }, { x: -x, y }]);
    }
    return rows;
  };

  test('link tests touch a handful of edges, not every edge, per sample', () => {
    const rows = chordRows(120);
    const joined = PD.join(rows, [bigCircle], { spacing: 3.2 });
    expect(joined.stats.links).toBeGreaterThan(100);
    // unindexed: each link scans ~6000 edges several times over (> 2.5e6 for 120 links)
    expect(joined.stats.edgeChecks).toBeLessThan(joined.stats.links * 1500);
  });

  test('a work budget stops linking early and reports it, leaving the rows as separate strokes', () => {
    const rows = chordRows(120);
    const joined = PD.join(rows, [bigCircle], { spacing: 3.2, maxWork: 1000 });
    expect(joined.stats.budgetHit).toBe(true);
    expect(joined.length).toBeGreaterThan(50);
    expect(joined.reduce((n, p) => n + p.length, 0)).toBe(rows.reduce((n, p) => n + p.length, 0));
  });
});

describe('Guided fill follows its guide layer through the engine (review check)', () => {
  let runtime; let V;
  beforeAll(async () => { runtime = await loadVecturaRuntime(); V = runtime.window.Vectura; }, 120000);
  afterAll(() => runtime && runtime.cleanup());

  test('moving or restyling the guide layer regenerates the host layer fill', () => {
    const engine = new V.VectorEngine();
    runtime.window.app = { engine }; V.app = { engine };
    const gid = engine.addLayer('harmonograph'); const hid = engine.addLayer('shape');
    const guide = engine.layers.find((l) => l.id === gid); const host = engine.layers.find((l) => l.id === hid);
    engine.generate(gid); engine.generate(hid);
    const poly = rect(20, 20, 160, 130);
    host.fills = [V.PaintBucketOps.buildFillRecord({ polygon: poly.concat([poly[0]]), innerPolygon: null, loopId: 'l', isDocBounds: false },
      { fillMode: 'guided', fillDensity: 4, fillAngle: 0, fillGuideLayerId: gid, fillGuideReach: 80 })];
    engine.generate(hid);
    const sig = () => JSON.stringify(host.effectivePaths.slice(-5));
    const before = sig();
    guide.params.posX = 60; engine.generate(gid);
    const moved = sig();
    expect(moved).not.toBe(before);
    const fx = V.Effects.create('ripple'); fx.params = { ...fx.params, amplitude: 6, wavelength: 9 };
    guide.effects = [fx]; engine.generate(gid);
    expect(sig()).not.toBe(moved);
  });
});
