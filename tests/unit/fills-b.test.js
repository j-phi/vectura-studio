/**
 * w3-fills-b: tone from fill colour, Flow lines, Triangles, Honeycomb, Dashes, Layered flow hatch.
 * Everything runs through the fill record (PaintBucketOps -> pattern.js dispatch), like the app does.
 */
const crypto = require('crypto');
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
const pathLength = (p) => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s; };
const totalLength = (paths) => paths.reduce((s, p) => s + pathLength(p), 0);
const hash = (v) => crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 12);

describe('w3-fills-b', () => {
  let runtime; let V; let Ops;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    Ops = V.PaintBucketOps;
  }, 120000);
  afterAll(() => runtime.cleanup());

  const entry = (poly) => ({ polygon: poly.concat([poly[0]]), innerPolygon: null, loopId: 'l1', isDocBounds: false });
  const layerFor = (rec) => ({ id: 'L', type: 'shape', visible: true, fills: [rec], paths: [], displayPaths: [] });
  const make = (poly, mode, over = {}) => {
    const rec = Ops.buildFillRecord(entry(poly), { fillMode: mode, fillDensity: 4, fillAngle: 20, ...over });
    rec.id = 'fixed';
    return rec;
  };
  const gen = (rec) => Ops.generateGeometryForLayer(layerFor(rec));
  const allInside = (paths, poly, slack = 0.05) => paths.every((p) => p.every((q) => inPoly(poly, q.x, q.y) || inPoly(poly, q.x + slack, q.y) || inPoly(poly, q.x - slack, q.y) || inPoly(poly, q.x, q.y + slack) || inPoly(poly, q.x, q.y - slack)));

  describe('existing fills render identically', () => {
    // Hashes captured from the base commit (v1.5.69) before this lane existed.
    const R = rect(0, 0, 80, 50);
    const C = Array.from({ length: 48 }, (_, i) => ({ x: 50 + 30 * Math.cos(i / 48 * 6.2832), y: 50 + 30 * Math.sin(i / 48 * 6.2832) })); // same ring as the base capture
    const BASE = {
      'rect-hatch': '5e7fdf6d368e:18', 'rect-wave': '5aa716b1e85d:30', 'rect-dots': 'a37622e2764a:252', 'rect-radial': '75e8268fc70e:16',
      'rect-flowfield': '9866e3e9285c:83', 'rect-contour': '95176bac1ae4:4', 'rect-guided': '309a57d38357:18', 'rect-crosshatch': 'ada1689e407e:41',
      'rect-spiral': '648fac5519ce:3',
      'circ-hatch': 'bd981f6dca2e:15', 'circ-wave': '967d8c947ae3:20', 'circ-dots': '98f54883fb03:174', 'circ-radial': '7646327b19c5:16',
      'circ-flowfield': '884fd852e201:62', 'circ-contour': '1800bcbcbd1e:4', 'circ-guided': 'dcfe184c751f:15', 'circ-crosshatch': '354e9f243028:30',
      'circ-spiral': '04f243087516:1',
    };
    test.each(Object.keys(BASE))('%s output is byte-identical with Tone from fill colour off', (name) => {
      const [shape, mode] = name.split('-');
      const poly = shape === 'rect' ? R : C;
      const p = gen(make(shape === 'rect' ? poly : poly, mode));
      expect(`${hash(p)}:${p.length}`).toBe(BASE[name]);
    });
    test('a stray tone grey does nothing while the switch is off', () => {
      const a = gen(make(R, 'hatch'));
      const b = gen(make(R, 'hatch', { fillToneGrey: 0.9 }));
      expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    });
  });

  describe('tone from fill colour', () => {
    const R = rect(0, 0, 80, 60);
    test('black keeps the spacing, mid grey widens it, up to 10x', () => {
      expect(V.FillsB.toneFactor(0)).toBe(1);
      expect(V.FillsB.toneFactor(0.5)).toBeGreaterThan(5);
      expect(V.FillsB.toneFactor(0.5)).toBeLessThan(6);
      expect(V.FillsB.toneFactor(0.94)).toBeLessThanOrEqual(10);
      expect(V.FillsB.toneFactor(0.94)).toBeGreaterThan(9);
    });
    test('a very light shape stays empty', () => {
      expect(V.FillsB.toneFactor(0.97)).toBeNull();
      const p = gen(make(R, 'hatch', { fillToneFromColor: 'on', fillToneGrey: 0.97, fillDensity: 8 }));
      expect(p.length).toBe(0);
      expect(V.FillsExt.notesFor('fixed').some((n) => n.control === 'Shape grey')).toBe(true);
    });
    test('hatch line count falls as the shape gets lighter, and black equals tone off', () => {
      const off = gen(make(R, 'hatch', { fillDensity: 8, fillAngle: 0 }));
      const black = gen(make(R, 'hatch', { fillDensity: 8, fillAngle: 0, fillToneFromColor: 'on', fillToneGrey: 0 }));
      const mid = gen(make(R, 'hatch', { fillDensity: 8, fillAngle: 0, fillToneFromColor: 'on', fillToneGrey: 0.5 }));
      const light = gen(make(R, 'hatch', { fillDensity: 8, fillAngle: 0, fillToneFromColor: 'on', fillToneGrey: 0.9 }));
      expect(JSON.stringify(black)).toBe(JSON.stringify(off));
      expect(mid.length).toBeLessThan(off.length / 4);
      expect(light.length).toBeGreaterThan(0);
      expect(light.length).toBeLessThan(mid.length);
      // spacing ratio tracks the factor (line count ~ 1 / factor)
      const ratio = off.length / mid.length;
      expect(ratio).toBeGreaterThan(V.FillsB.toneFactor(0.5) * 0.7);
      expect(ratio).toBeLessThan(V.FillsB.toneFactor(0.5) * 1.4);
    });
    test('works on other spacing fills (wave, dots) and on the new fills', () => {
      ['wave', 'dots', 'dashes', 'honeycomb', 'triangles', 'flowlines'].forEach((mode) => {
        const dense = gen(make(R, mode, { fillToneFromColor: 'on', fillToneGrey: 0.05 }));
        const sparse = gen(make(R, mode, { fillToneFromColor: 'on', fillToneGrey: 0.8 }));
        expect(dense.length).toBeGreaterThan(0);
        expect(totalLength(sparse) || sparse.length).toBeLessThan((totalLength(dense) || dense.length) * 0.6);
      });
    });
    test('a toneColor hex on the record overrides the numeric grey', () => {
      expect(V.FillsB.greyOf({ toneColor: '#000000', toneGrey: 0.9 })).toBeCloseTo(0, 5);
      expect(V.FillsB.greyOf({ toneColor: '#ffffff' })).toBeCloseTo(1, 5);
    });
    test('two shapes with different greys get different spacing from one setting', () => {
      const dark = gen(make(R, 'hatch', { fillDensity: 8, fillToneFromColor: 'on', fillToneGrey: 0.1 }));
      const pale = gen(make(R, 'hatch', { fillDensity: 8, fillToneFromColor: 'on', fillToneGrey: 0.7 }));
      expect(dark.length).toBeGreaterThan(pale.length * 3);
    });
  });

  describe('Dashes', () => {
    const R = rect(0, 0, 80, 40);
    test('every dash is a short piece inside the shape; length and gap follow the controls', () => {
      const p = gen(make(R, 'dashes', { fillAngle: 0, fillDensity: 4, fillDashLength: 3, fillDashGap: 2, fillDashStagger: 0 }));
      expect(p.length).toBeGreaterThan(50);
      p.forEach((d) => { expect(d.length).toBe(2); expect(pathLength(d)).toBeLessThanOrEqual(3.001); });
      expect(allInside(p, R)).toBe(true);
      // along one row, consecutive dash starts are one period (5 mm) apart
      const row = p.filter((d) => Math.abs(d[0].y - p[Math.floor(p.length / 2)][0].y) < 1e-6).map((d) => d[0].x).sort((a, b) => a - b);
      expect(row.length).toBeGreaterThan(5);
      expect(row[1] - row[0]).toBeCloseTo(5, 3);
    });
    test('stagger shifts alternate rows; stagger 0 aligns them', () => {
      const aligned = gen(make(R, 'dashes', { fillAngle: 0, fillDashStagger: 0 }));
      const staggered = gen(make(R, 'dashes', { fillAngle: 0, fillDashStagger: 0.5 }));
      const startsOf = (paths, y) => paths.filter((d) => Math.abs(d[0].y - y) < 1e-6).map((d) => d[0].x.toFixed(3));
      const ys = [...new Set(aligned.map((d) => d[0].y.toFixed(6)))].map(Number).sort((a, b) => a - b);
      expect(startsOf(aligned, ys[1])[1]).toBe(startsOf(aligned, ys[2])[1]);
      expect(startsOf(staggered, ys[1])[1]).not.toBe(startsOf(staggered, ys[2])[1]);
    });
    test('respects a hole (even-odd) and the budget names Density', () => {
      const rec = make(rect(0, 0, 80, 40), 'dashes', { fillAngle: 0 });
      rec.innerRegion = rect(30, 10, 20, 20).concat([{ x: 30, y: 10 }]);
      const p = gen(rec);
      p.forEach((d) => d.forEach((q) => { expect(q.x > 30.05 && q.x < 49.95 && q.y > 10.05 && q.y < 29.95).toBe(false); }));
      const big = make(rect(0, 0, 2000, 2000), 'dashes', { fillDensity: 10, fillDashLength: 0.2, fillDashGap: 0 });
      const out = gen(big);
      expect(out.length).toBeLessThan(70000);
      expect(V.FillsExt.notesFor('fixed').some((n) => n.control === 'Density')).toBe(true);
    });
  });

  describe('Honeycomb', () => {
    test('draws hexagon walls inside the shape, with no doubled walls', () => {
      const C = circle(50, 50, 30, 64);
      const p = gen(make(C, 'honeycomb', { fillAngle: 0, fillDensity: 4 }));
      expect(p.length).toBeGreaterThan(10);
      expect(allInside(p, C, 0.1)).toBe(true);
      // every wall segment has the hex edge length R (or is clipped shorter)
      const R = (16 / 4) * V.FILLS_B_CONFIG.HONEY_RADIUS_FACTOR;
      let full = 0;
      const seen = new Set();
      let dup = 0;
      p.forEach((pc) => {
        for (let i = 1; i < pc.length; i++) {
          const len = Math.hypot(pc[i].x - pc[i - 1].x, pc[i].y - pc[i - 1].y);
          expect(len).toBeLessThanOrEqual(R + 1e-6);
          if (Math.abs(len - R) < 1e-6) full += 1;
          const k = [pc[i].x, pc[i].y, pc[i - 1].x, pc[i - 1].y].map((n) => n.toFixed(3));
          const a = `${k[0]},${k[1]}|${k[2]},${k[3]}`; const b = `${k[2]},${k[3]}|${k[0]},${k[1]}`;
          if (seen.has(a) || seen.has(b)) dup += 1;
          seen.add(a);
        }
      });
      expect(full).toBeGreaterThan(20);
      expect(dup).toBe(0);
    });
    test('walls meet at 120 degrees (hex lattice) at angle 0', () => {
      const p = gen(make(rect(0, 0, 100, 100), 'honeycomb', { fillAngle: 0, fillDensity: 4 }));
      const dirs = new Set();
      p.forEach((pc) => { for (let i = 1; i < pc.length; i++) { const a = Math.atan2(pc[i].y - pc[i - 1].y, pc[i].x - pc[i - 1].x) * 180 / Math.PI; dirs.add(Math.round(((a % 180) + 180) % 180)); } });
      expect([...dirs].sort((a, b) => a - b)).toEqual([30, 90, 150]);
    });
  });

  describe('Triangles', () => {
    const R = rect(0, 0, 90, 60);
    test('gap 0 gives three line families 60 degrees apart, clipped to the shape', () => {
      const p = gen(make(R, 'triangles', { fillAngle: 0, fillDensity: 4, fillTriInset: 0 }));
      expect(allInside(p, R)).toBe(true);
      const dirs = new Set(p.map((pc) => Math.round(((Math.atan2(pc[1].y - pc[0].y, pc[1].x - pc[0].x) * 180 / Math.PI) % 180 + 180) % 180)));
      expect([...dirs].sort((a, b) => a - b)).toEqual([0, 60, 120]);
    });
    test('gap > 0 separates the triangles into closed outlines that shrink', () => {
      const tight = gen(make(R, 'triangles', { fillAngle: 0, fillDensity: 4, fillTriInset: 0.4 }));
      expect(tight.length).toBeGreaterThan(20);
      const closed = tight.filter((pc) => pc.length === 4 && Math.hypot(pc[0].x - pc[3].x, pc[0].y - pc[3].y) < 1e-6);
      expect(closed.length).toBeGreaterThan(10);
      const side = (2 * (16 / 4) * V.FILLS_B_CONFIG.TRIANGLE_HEIGHT_FACTOR) / Math.sqrt(3);
      closed.forEach((pc) => { expect(pathLength(pc) / 3).toBeLessThan(side * 0.61); });
      const plain = gen(make(R, 'triangles', { fillAngle: 0, fillDensity: 4, fillTriInset: 0 }));
      expect(totalLength(tight)).toBeLessThan(totalLength(plain) * 2);
    });
  });

  describe('Flow lines', () => {
    const C = circle(50, 50, 40, 72);
    test('evenly spaced streamlines stay inside and never crowd each other', () => {
      const p = gen(make(C, 'flowlines', { fillDensity: 3, fillAngle: 0 }));
      expect(p.length).toBeGreaterThan(8);
      expect(allInside(p, C, 0.3)).toBe(true);
      const sp = 16 / 3;
      // sample every point; nearest foreign-line point must not be closer than ~0.4 spacing
      const pts = [];
      p.forEach((pc, id) => pc.forEach((q, i) => pts.push({ x: q.x, y: q.y, id, i })));
      let worst = Infinity;
      for (let a = 0; a < pts.length; a += 3) {
        for (let b = 0; b < pts.length; b += 1) {
          if (pts[a].id === pts[b].id) continue;
          const d = Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
          if (d < worst) worst = d;
        }
      }
      expect(worst).toBeGreaterThan(sp * 0.4);
    });
    test('follows the angle and is deterministic; the seed changes the flow', () => {
      const a = gen(make(C, 'flowlines', { fillDensity: 3, fillAngle: 0, fillLineFlowSwing: 0 }));
      let sum = 0; let n = 0;
      a.forEach((pc) => { for (let i = 1; i < pc.length; i++) { sum += Math.abs(pc[i].y - pc[i - 1].y); n += 1; } });
      expect(sum / n).toBeLessThan(0.05); // swing 0 + angle 0 = horizontal lines
      const b1 = gen(make(C, 'flowlines', { fillDensity: 3, fillLineFlowSeed: 5 }));
      const b2 = gen(make(C, 'flowlines', { fillDensity: 3, fillLineFlowSeed: 5 }));
      const b3 = gen(make(C, 'flowlines', { fillDensity: 3, fillLineFlowSeed: 6 }));
      expect(JSON.stringify(b1)).toBe(JSON.stringify(b2));
      expect(JSON.stringify(b1)).not.toBe(JSON.stringify(b3));
    });
    test('a huge shape raises the spacing and names Density', () => {
      const out = gen(make(rect(0, 0, 3000, 3000), 'flowlines', { fillDensity: 10 }));
      expect(out.reduce((s, p) => s + p.length, 0)).toBeLessThan(400000);
      expect(V.FillsExt.notesFor('fixed').some((n) => n.control === 'Density')).toBe(true);
    });
  });

  describe('Layered flow hatch', () => {
    const C = circle(50, 50, 38, 72);
    const layers = (paths) => paths.reduce((m, p) => { const r = p.meta && p.meta.role; m[r] = (m[r] || 0) + 1; return m; }, {});
    test('a black shape gets every layer, each at its own angle offset', () => {
      const p = gen(make(C, 'flowlayers', { fillDensity: 3, fillAngle: 0, fillLineFlowSwing: 0, fillFlowLayerCount: 3, fillFlowLayer1Angle: 0, fillFlowLayer2Angle: 90, fillFlowLayer3Angle: 45, fillToneFromColor: 'on', fillToneGrey: 0 }));
      const by = layers(p);
      expect(by.flowLayer1).toBeGreaterThan(5);
      expect(by.flowLayer2).toBeGreaterThan(5);
      expect(by.flowLayer3).toBeGreaterThan(5);
      const meanDir = (role) => {
        let c = 0; let s = 0;
        p.filter((q) => q.meta.role === role).forEach((pc) => { for (let i = 1; i < pc.length; i++) { const a = Math.atan2(pc[i].y - pc[i - 1].y, pc[i].x - pc[i - 1].x); c += Math.cos(2 * a); s += Math.sin(2 * a); } });
        return (Math.atan2(s, c) / 2) * 180 / Math.PI;
      };
      expect(Math.abs(meanDir('flowLayer1'))).toBeLessThan(3);
      expect(Math.abs(Math.abs(meanDir('flowLayer2')) - 90)).toBeLessThan(3);
      expect(Math.abs(meanDir('flowLayer3') - 45)).toBeLessThan(3);
    });
    test('lighter shapes drop the layers whose tone threshold they do not reach', () => {
      const base = { fillDensity: 3, fillFlowLayerCount: 4, fillFlowLayer1Thr: 0, fillFlowLayer2Thr: 0.3, fillFlowLayer3Thr: 0.6, fillFlowLayer4Thr: 0.85, fillToneFromColor: 'on' };
      const dark = layers(gen(make(C, 'flowlayers', { ...base, fillToneGrey: 0.05 })));
      const mid = layers(gen(make(C, 'flowlayers', { ...base, fillToneGrey: 0.5 })));
      const light = layers(gen(make(C, 'flowlayers', { ...base, fillToneGrey: 0.8 })));
      expect(Object.keys(dark).sort()).toEqual(['flowLayer1', 'flowLayer2', 'flowLayer3', 'flowLayer4']);
      expect(Object.keys(mid).sort()).toEqual(['flowLayer1', 'flowLayer2']);
      expect(Object.keys(light)).toEqual(['flowLayer1']);
    });
    test('a layer pen slot tags that layer with the pen id', () => {
      V.SETTINGS.pens = [{ id: 'pA', width: 0.3, color: '#111' }, { id: 'pB', width: 0.5, color: '#c00' }];
      const p = gen(make(C, 'flowlayers', { fillDensity: 3, fillFlowLayerCount: 2, fillFlowLayer1Pen: 0, fillFlowLayer2Pen: 2, fillToneFromColor: 'on', fillToneGrey: 0 }));
      p.filter((q) => q.meta.role === 'flowLayer2').forEach((q) => expect(q.meta.penId).toBe('pB'));
      p.filter((q) => q.meta.role === 'flowLayer1').forEach((q) => expect(q.meta.penId).toBeUndefined());
    });
    test('the painted density map gates layers by position', () => {
      const rec = make(C, 'flowlayers', { fillDensity: 3, fillFlowLayerCount: 2, fillFlowLayer2Thr: 0.5 });
      rec.densityAt = (x) => (x < 50 ? 1 : 0.1);
      const p = V.AlgorithmRegistry._generatePatternFillPaths({ ...rec, regions: [rec.region] });
      const two = p.filter((q) => q.meta.role === 'flowLayer2');
      expect(two.length).toBeGreaterThan(3);
      two.forEach((pc) => pc.forEach((q) => expect(q.x).toBeLessThan(50.8)));
    });
  });

  describe('plumbing', () => {
    test('the record, retarget table and caps carry every parameter from the config table', () => {
      const rows = V.FILLS_B_CONFIG.PARAMS;
      const rec = Ops.buildFillRecord(entry(rect(0, 0, 40, 40)), { fillMode: 'dashes', fillDashLength: 7, fillToneFromColor: 'on', fillFlowLayer3Pen: 2 });
      expect(rec.fillType).toBe('dashes');
      expect(rec.dashLength).toBe(7);
      expect(rec.toneFromColor).toBe('on');
      expect(rec.flowLayer3Pen).toBe(2);
      rows.forEach(([recKey, , def]) => expect(rec[recKey]).toBeDefined());
      expect(rec.dashGap).toBe(1.5);
      ['flowlines', 'triangles', 'honeycomb', 'dashes', 'flowlayers'].forEach((t) => expect(V.FillPanel.FILL_CAPS[t]).toBeTruthy());
      expect(V.FillPanel.FILL_CAPS.hatch.toneFill).toBe(true);
      expect(V.FillPanel.FILL_CAPS.dashes.toneFill).toBe(true);
    });
    test('new types are offered in the bucket variant list', () => {
      const labels = V.FILLS_B_CONFIG.TYPE_OPTIONS.map((o) => o.value);
      expect(labels).toEqual(['flowlines', 'triangles', 'honeycomb', 'dashes', 'flowlayers']);
    });
    test('layered hatching tags per-path pens that survive generation', () => {
      V.SETTINGS.pens = [{ id: 'pA', width: 0.3, color: '#111' }, { id: 'pB', width: 0.5, color: '#c00' }];
      const rec = make(circle(50, 50, 30, 48), 'flowlayers', { fillDensity: 3, fillFlowLayerCount: 2, fillFlowLayer2Pen: 2, fillToneFromColor: 'on', fillToneGrey: 0 });
      rec.penId = 'pA';
      const paths = Ops.generatePathsForFillRecord(rec, null);
      expect(paths.some((p) => p.meta && p.meta.penId === 'pB')).toBe(true);
    });
  });
});
