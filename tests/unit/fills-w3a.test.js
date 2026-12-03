/**
 * w3-fills-a: fade fill, 2D fill styles, non-crossing wave cap, movable centre, shared lattice.
 * Existing fills must render identically when the new options are off (the `_w3skip` path is the original code).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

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
const totalLength = (paths) => paths.reduce((s, p) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s + l; }, 0);
// Length of the paths whose points pass `test`, measured by sampling every 0.5 mm along each segment.
const lengthIn = (paths, test) => paths.reduce((s, p) => {
  let l = 0;
  for (let i = 1; i < p.length; i++) {
    const len = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
    const n = Math.max(1, Math.ceil(len / 0.5));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      if (test(p[i - 1].x + (p[i].x - p[i - 1].x) * t, p[i - 1].y + (p[i].y - p[i - 1].y) * t)) l += len / n;
    }
  }
  return s + l;
}, 0);

describe('FadeFill core', () => {
  let FF;
  beforeAll(() => { FF = require('../../src/core/fills/fade-fill.js'); });

  const rows = Array.from({ length: 40 }, (_, i) => [{ x: 0, y: i * 2 }, { x: 100, y: i * 2 }]);

  test('start = end = 100 keeps every line whole', () => {
    const out = FF.apply(rows, { ax: 0, ay: 0, bx: 100, by: 0, start: 100, end: 100 });
    expect(out.length).toBe(rows.length);
    expect(totalLength(out)).toBeCloseTo(totalLength(rows), 5);
  });

  test('start = end = 0 removes everything', () => {
    const out = FF.apply(rows, { ax: 0, ay: 0, bx: 100, by: 0, start: 0, end: 0 });
    expect(out.length).toBe(0);
  });

  test('lines parallel to the axis end where the ramp drops below their threshold', () => {
    const out = FF.apply(rows, { ax: 0, ay: 0, bx: 100, by: 0, start: 100, end: 0 });
    const left = lengthIn(out, (x) => x < 33);
    const mid = lengthIn(out, (x) => x >= 33 && x < 66);
    const right = lengthIn(out, (x) => x >= 66);
    expect(left).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(right);
    // linear ramp: kept length in a third is about the mean density of that third
    expect(left / (totalLength(rows) / 3)).toBeGreaterThan(0.75);
    expect(right / (totalLength(rows) / 3)).toBeLessThan(0.25);
  });

  test('lines perpendicular to the axis thin out by whole lines', () => {
    const cols = Array.from({ length: 50 }, (_, i) => [{ x: i * 2, y: 0 }, { x: i * 2, y: 60 }]);
    const out = FF.apply(cols, { ax: 0, ay: 0, bx: 100, by: 0, start: 100, end: 0 });
    expect(out.length).toBeLessThan(cols.length);
    expect(out.every((p) => p.length === 2 && Math.abs(p[0].y - 0) < 1e-9 && Math.abs(p[1].y - 60) < 1e-9)).toBe(true);
    const leftCount = out.filter((p) => p[0].x < 50).length;
    const rightCount = out.filter((p) => p[0].x >= 50).length;
    expect(leftCount).toBeGreaterThan(rightCount * 1.8);
  });

  test('bias toward the start keeps more density early', () => {
    const lo = FF.apply(rows, { ax: 0, ay: 0, bx: 100, by: 0, start: 100, end: 0, bias: -0.8 });
    const hi = FF.apply(rows, { ax: 0, ay: 0, bx: 100, by: 0, start: 100, end: 0, bias: 0.8 });
    expect(totalLength(hi)).toBeGreaterThan(totalLength(lo) * 1.5);
  });

  test('small paths (dots) are kept or dropped whole and keep their meta', () => {
    const dots = Array.from({ length: 200 }, (_, i) => {
      const ring = Array.from({ length: 9 }, (__, k) => ({ x: (i % 20) * 5 + Math.cos(k) * 0.3, y: Math.floor(i / 20) * 5 + Math.sin(k) * 0.3 }));
      ring.meta = { role: 'dot' };
      return ring;
    });
    const out = FF.apply(dots, { ax: 0, ay: 0, bx: 100, by: 0, start: 100, end: 0 });
    expect(out.length).toBeLessThan(dots.length);
    expect(out.length).toBeGreaterThan(40);
    out.forEach((p) => { expect(p.length).toBe(9); expect(p.meta.role).toBe('dot'); });
  });
});

describe('Fills2D core', () => {
  let F2; let FILL_CFG;
  const clip = (pts, regions) => {
    // minimal clipper for the unit tests: sample-and-split on the even-odd test
    const out = []; let cur = null;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]; const b = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.5));
      for (let k = 0; k <= n; k++) {
        const t = k / n; const x = a.x + (b.x - a.x) * t; const y = a.y + (b.y - a.y) * t;
        if (F2.insideEO(regions, x, y)) { (cur = cur || []).push({ x, y }); } else if (cur) { if (cur.length > 1) out.push(cur); cur = null; }
      }
    }
    if (cur && cur.length > 1) out.push(cur);
    return out;
  };
  beforeAll(() => {
    require('../../src/config/fills-w3a.js');
    FILL_CFG = global.Vectura.FILLS_W3A_CONFIG;
    F2 = require('../../src/core/fills/fills-2d.js');
  });
  const ctxFor = (regions, over = {}) => ({ regions, spacing: 4, cx: 50, cy: 50, angleDeg: 0, seed: 1, params: {}, fill: {}, clip, cfg: FILL_CFG, penWidthMm: 0.3, ...over });

  test.each(['concentric', 'rays', 'chords', 'octagram', 'hilbert', 'organic', 'scribble2d', 'wave2d'])('%s fills a circle and stays inside it', (type) => {
    const poly = circle(50, 50, 40);
    const out = F2.generate(type, ctxFor([poly]));
    // the scribble line is one long stroke; the others are many paths
    expect(type === 'scribble2d' ? out.flat().length : out.length).toBeGreaterThan(type === 'scribble2d' ? 100 : 5);
    out.forEach((p) => p.forEach((q) => expect(insideOrOn(poly, q.x, q.y)).toBe(true)));
  });

  test.each(['concentric', 'rays', 'chords', 'octagram', 'hilbert'])('%s works with the centre outside the shape', (type) => {
    const poly = rect(40, 40, 50, 40);
    const out = F2.generate(type, ctxFor([poly], { cx: -30, cy: 10 }));
    expect(out.length).toBeGreaterThan(3);
    out.forEach((p) => p.forEach((q) => expect(insideOrOn(poly, q.x, q.y)).toBe(true)));
  });

  test('a hole stays empty (even-odd)', () => {
    const outer = circle(50, 50, 40); const hole = circle(50, 50, 15);
    ['concentric', 'organic', 'rays'].forEach((type) => {
      const out = F2.generate(type, ctxFor([outer, hole]));
      expect(out.length).toBeGreaterThan(3);
      out.forEach((p) => p.forEach((q) => expect(Math.hypot(q.x - 50, q.y - 50)).toBeGreaterThan(14.5)));
    });
  });

  test('moving the centre moves the geometry', () => {
    const poly = rect(0, 0, 100, 100);
    const a = F2.generate('rays', ctxFor([poly], { cx: 20, cy: 20 }));
    const b = F2.generate('rays', ctxFor([poly], { cx: 80, cy: 70 }));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
    // every ray of `a` starts or ends at its centre (long rays) or at 0.45R away
    expect(a.some((p) => Math.hypot(p[0].x - 20, p[0].y - 20) < 1e-6 || Math.hypot(p[p.length - 1].x - 20, p[p.length - 1].y - 20) < 1e-6)).toBe(true);
  });

  test('organic stipple is seeded and reproducible', () => {
    const poly = circle(50, 50, 40);
    const a = F2.generate('organic', ctxFor([poly], { seed: 3 }));
    const b = F2.generate('organic', ctxFor([poly], { seed: 3 }));
    const c = F2.generate('organic', ctxFor([poly], { seed: 4 }));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
  });

  test('the Hilbert curve is capped and the note names Density', () => {
    const out = F2.generate('hilbert', ctxFor([rect(0, 0, 400, 400)], { spacing: 0.2, cx: 200, cy: 200 }));
    expect(out.notes.some((n) => n.control === 'Density')).toBe(true);
  });

  test('organic stipple over budget raises spacing and names Density', () => {
    const out = F2.generate('organic', ctxFor([rect(0, 0, 400, 400)], { spacing: 0.5, cx: 200, cy: 200 }));
    expect(out.notes.some((n) => n.control === 'Density')).toBe(true);
    expect(out.length).toBeLessThanOrEqual(FILL_CFG.MAX_STIPPLE);
  });

  describe('wave2d non-crossing cap', () => {
    const poly = rect(0, 0, 120, 60);
    // y of line i at x, for a rect fill at angle 0 each row is one path
    const yAt = (path, x) => {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1]; const b = path[i];
        if (x >= Math.min(a.x, b.x) - 1e-9 && x <= Math.max(a.x, b.x) + 1e-9) {
          const t = Math.abs(b.x - a.x) < 1e-9 ? 0 : (x - a.x) / (b.x - a.x);
          return a.y + (b.y - a.y) * t;
        }
      }
      return null;
    };
    const minGap = (paths) => {
      const sorted = paths.slice().sort((p, q) => p[0].y - q[0].y);
      let m = Infinity;
      for (let i = 0; i + 1 < sorted.length; i++) {
        for (let x = 1; x < 119; x += 0.37) {
          const y0 = yAt(sorted[i], x); const y1 = yAt(sorted[i + 1], x);
          if (y0 != null && y1 != null) m = Math.min(m, y1 - y0);
        }
      }
      return m;
    };
    const base = { spacing: 5, cx: 60, cy: 30 };

    test.each(['smooth', 'zigzag', 'square', 'noise'])('%s with a phase shift never crosses when the cap is on', (form) => {
      const fill = { amplitude: 5, waveFrequency: 1 };
      const out = F2.generate('wave2d', ctxFor([poly], { ...base, fill, params: { waveForm: form, wavePhase: 120, waveCross: 'off' } }));
      expect(out.length).toBeGreaterThan(6);
      expect(minGap(out)).toBeGreaterThan(0);
      expect(out.notes.some((n) => n.control === 'Amplitude')).toBe(true);
    });

    test('Let lines cross uses the full amplitude and lines do cross', () => {
      const fill = { amplitude: 5, waveFrequency: 1 };
      const out = F2.generate('wave2d', ctxFor([poly], { ...base, fill, params: { waveForm: 'smooth', wavePhase: 120, waveCross: 'on' } }));
      expect(minGap(out)).toBeLessThan(0);
      expect(out.notes.length).toBe(0);
    });

    test('zero phase shift gives parallel curves, never capped', () => {
      const fill = { amplitude: 5, waveFrequency: 1 };
      const out = F2.generate('wave2d', ctxFor([poly], { ...base, fill, params: { waveForm: 'smooth', wavePhase: 0, waveCross: 'off' } }));
      expect(out.notes.length).toBe(0);
      expect(minGap(out)).toBeGreaterThan(4.9);
    });
  });
});

describe('FillsW3A through the fill record', () => {
  let runtime; let Ops; let gen; let W3A;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    Ops = runtime.window.Vectura.PaintBucketOps;
    gen = runtime.window.Vectura.AlgorithmRegistry._generatePatternFillPaths;
    W3A = runtime.window.Vectura.FillsW3A;
  });
  afterAll(() => runtime.cleanup());

  const entry = (poly) => ({ polygon: poly.concat([poly[0]]), innerPolygon: null, loopId: 'l1', isDocBounds: false });
  const params = (over = {}) => ({ fillMode: 'hatch', fillDensity: 4, fillAngle: 0, ...over });
  const layerFor = (rec) => ({ id: 'L', type: 'shape', visible: true, fills: [rec], paths: [], displayPaths: [] });
  const run = (poly, over) => Ops.generateGeometryForLayer(layerFor(Ops.buildFillRecord(entry(poly), params(over))));

  test('the new params are carried by the fill record from the config table', () => {
    const rec = Ops.buildFillRecord(entry(rect(0, 0, 50, 50)), params({ fillFadeOn: 'on', fillFadeStart: 80, fillFadeBias: 0.3, fillCenterX: 12, fillCenterY: 34, fillSameCentre: 'on', fillWaveForm: 'square' }));
    expect(rec.fadeOn).toBe('on');
    expect(rec.fadeStart).toBe(80);
    expect(rec.fadeBias).toBe(0.3);
    expect(rec.centerX).toBe(12);
    expect(rec.centerY).toBe(34);
    expect(rec.sameCentre).toBe('on');
    expect(rec.waveForm).toBe('square');
    const plain = Ops.buildFillRecord(entry(rect(0, 0, 50, 50)), params());
    expect(plain.fadeOn).toBe('off');
    expect(plain.centerX).toBeNull();
    expect(plain.sameCentre).toBe('off');
  });

  test('existing fill types render byte-identically with the new options off', () => {
    const shapes = [rect(0, 0, 90, 60), circle(50, 50, 40)];
    const types = ['hatch', 'vhatch', 'crosshatch', 'xcrosshatch', 'wave', 'dots', 'contour', 'radial', 'spiral', 'scribble', 'stripes', 'polygonal', 'maze', 'halftone'];
    shapes.forEach((poly) => types.forEach((t) => {
      const rec = Ops.buildFillRecord(entry(poly), params({ fillMode: t, fillAngle: 20 }));
      const arg = { ...rec, regions: [rec.region], penWidth: 0.3 };
      const viaHook = gen(arg);
      const direct = gen({ ...arg, _w3skip: true });
      expect(JSON.stringify(viaHook)).toBe(JSON.stringify(direct));
      expect(W3A.handles(arg)).toBe(false);
    }));
  });

  test('every new fill type produces geometry through the record', () => {
    runtime.window.Vectura.FILLS_W3A_CONFIG.TYPE_OPTIONS.forEach((o) => {
      const paths = run(circle(50, 50, 40), { fillMode: o.value, fillDensity: 4 });
      expect(paths.flat().length).toBeGreaterThan(20);
    });
  });

  test('fade on a hatch fill thins it along the axis; off is untouched', () => {
    const poly = rect(0, 0, 100, 60);
    const off = run(poly, { fillMode: 'hatch', fillDensity: 4 });
    const on = run(poly, { fillMode: 'hatch', fillDensity: 4, fillFadeOn: 'on', fillFadeStart: 100, fillFadeEnd: 0 });
    expect(totalLength(on)).toBeLessThan(totalLength(off) * 0.7);
    expect(lengthIn(on, (x) => x < 30)).toBeGreaterThan(lengthIn(on, (x) => x > 70) * 3);
    // explicit axis reversed: the density follows it
    const rev = run(poly, { fillMode: 'hatch', fillDensity: 4, fillFadeOn: 'on', fillFadeAx: 100, fillFadeAy: 30, fillFadeBx: 0, fillFadeBy: 30 });
    expect(lengthIn(rev, (x) => x > 70)).toBeGreaterThan(lengthIn(rev, (x) => x < 30) * 3);
  });

  test('fade works on a 2D style too', () => {
    const paths = run(circle(50, 50, 40), { fillMode: 'concentric', fillDensity: 4, fillFadeOn: 'on', fillFadeStart: 100, fillFadeEnd: 0 });
    const full = run(circle(50, 50, 40), { fillMode: 'concentric', fillDensity: 4 });
    expect(totalLength(paths)).toBeLessThan(totalLength(full));
    expect(paths.length).toBeGreaterThan(5);
  });

  test('the fill centre is movable and may sit outside the shape', () => {
    const poly = rect(40, 40, 50, 40);
    const a = run(poly, { fillMode: 'concentric', fillCenterX: 65, fillCenterY: 60 });
    const b = run(poly, { fillMode: 'concentric', fillCenterX: -20, fillCenterY: 5 });
    expect(a.length).toBeGreaterThan(3);
    expect(b.length).toBeGreaterThan(3);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
    b.forEach((p) => p.forEach((q) => expect(insideOrOn(poly, q.x, q.y)).toBe(true)));
  });

  test('Same center for all shapes: hatch rows of different shapes sit on one grid through the shared center', () => {
    const spacing = 16 / 4;
    const rowsOf = (paths) => Array.from(new Set(paths.map((p) => Math.round(p[0].y * 1000) / 1000)));
    const shared = { fillSameCentre: 'on', fillCenterX: 13.7, fillCenterY: 9.1 };
    const a = rowsOf(run(rect(3.3, 2.2, 60, 40), { ...shared }));
    const b = rowsOf(run(rect(77.1, 51.9, 30, 33), { ...shared }));
    const phase = (y) => ((((y - 9.1) / spacing) % 1) + 1) % 1;
    [...a, ...b].forEach((y) => { const ph = phase(y); expect(Math.min(ph, 1 - ph)).toBeLessThan(0.01); });
    expect(a.length).toBeGreaterThan(5);
    expect(b.length).toBeGreaterThan(5);
    // not on the shared grid when the toggle is off (default grid goes through the origin)
    const off = rowsOf(run(rect(3.3, 2.2, 60, 40), {}));
    expect(off.some((y) => { const ph = phase(y); return Math.min(ph, 1 - ph) > 0.05; })).toBe(true);
  });

  test('rotated shared lattice: rows of two shapes pass through the same centre line family', () => {
    const shared = { fillSameCentre: 'on', fillCenterX: 20, fillCenterY: 20, fillAngle: 30, fillMode: 'hatch' };
    const th = 30 * Math.PI / 180;
    const spacing = 4;
    const rotY = (p) => -p.x * Math.sin(th) + p.y * Math.cos(th);
    const cY = -20 * Math.sin(th) + 20 * Math.cos(th);
    [rect(0, 0, 50, 50), rect(60, 15, 40, 40)].forEach((poly) => {
      run(poly, shared).forEach((p) => {
        const d = (rotY(p[0]) - cY) / spacing;
        expect(Math.abs(d - Math.round(d))).toBeLessThan(0.01);
      });
    });
  });

  test('wave2d through the record keeps lines apart and reports the cap note', () => {
    const rec = Ops.buildFillRecord(entry(rect(0, 0, 120, 60)), params({ fillMode: 'wave2d', fillDensity: 3, fillAmplitude: 5, fillWavePhase: 120 }));
    Ops.generateGeometryForLayer(layerFor(rec));
    const notes = runtime.window.Vectura.FillsExt.notesFor(rec.id);
    expect(notes.some((n) => n.control === 'Amplitude')).toBe(true);
  });
});
