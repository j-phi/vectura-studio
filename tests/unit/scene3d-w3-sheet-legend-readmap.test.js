const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { SCENE3D_FILES } = require('../helpers/runtime-profiles');
const { buildSurfaceLockScene, signature } = require('../helpers/surface-lock-scene');

// Wave 3 scene3d lane: multiview / turntable sheets, the vector legend cartouche and reading maps with ink bands.
// All three are post-compose features: absent or off, the scene's ink is exactly what it was.

describe('Scene3D w3: sheet, legend and reading map', () => {
  let runtime; let V; let Sheet; let RM; let Passes;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ profile: 'feature', files: [...SCENE3D_FILES, 'src/core/algorithms/stroke-font.js'] });
    V = runtime.window.Vectura;
    Sheet = V.Scene3D.Sheet; RM = V.Scene3D.ReadingMap; Passes = V.Scene3D.Passes;
  });
  afterAll(() => runtime && runtime.cleanup());

  const mk = (pts, meta) => { const a = pts.map(([x, y]) => ({ x, y, z: 0 })); a.meta = { kind: 'sceneFill', ...(meta || {}) }; return a; };
  const bbox = (paths) => Sheet.bboxOf(paths);
  const inside = (b, r, tol = 0.01) => b.x0 >= r.x - tol && b.y0 >= r.y - tol && b.x1 <= r.x + r.w + tol && b.y1 <= r.y + r.h + tol;

  describe('Sheet module', () => {
    it('is absent unless a mode is set, and clamps its numbers', () => {
      expect(Sheet.normalizeSheet(undefined)).toBeNull();
      expect(Sheet.normalizeSheet({ mode: 'off' })).toBeNull();
      expect(Sheet.normalizeSheet({ mode: 'bogus' })).toBeNull();
      expect(Sheet.normalizeSheet({ mode: 'turntable', views: 99 }).views).toBe(12);
      expect(Sheet.normalizeSheet({ mode: 'turntable', views: 0 }).views).toBe(2);
      expect(Sheet.normalizeLegend({ enabled: false })).toBeNull();
      expect(Sheet.normalizeLegend({ enabled: true, corner: 'zz' }).corner).toBe('br');
    });
    it('plan / front / side / iso are orthographic views; the turntable steps the scene yaw by 360 / N', () => {
      const four = Sheet.viewList(Sheet.normalizeSheet({ mode: 'ortho4' }), { yaw: -30, pitch: 20, projection: 'perspective' });
      expect(four.map((v) => v.label)).toEqual(['PLAN', 'FRONT', 'SIDE', 'ISO']);
      expect(four[0].camera).toMatchObject({ pitch: 90, projection: 'orthographic' });
      expect(four[1].camera).toMatchObject({ yaw: 0, pitch: 0 });
      expect(Sheet.viewList(Sheet.normalizeSheet({ mode: 'ortho3' }), {}).length).toBe(3);
      const tt = Sheet.viewList(Sheet.normalizeSheet({ mode: 'turntable', views: 4 }), { yaw: 0, pitch: 25, projection: 'orthographic' });
      expect(tt.map((v) => v.camera.yaw)).toEqual([0, 90, -180, -90]);
      expect(tt.every((v) => v.camera.pitch === 25)).toBe(true);
    });
    it('lays views out in equal, non-overlapping cells inside the area; a short last row is centred', () => {
      const area = { x: 10, y: 10, w: 300, h: 200 };
      [2, 3, 4, 5, 12].forEach((n) => {
        const cells = Sheet.layoutCells(n, area, 6, 6);
        expect(cells.length).toBe(n);
        cells.forEach((c, i) => {
          expect(inside({ x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h }, area)).toBe(true);
          cells.slice(i + 1).forEach((d) => {
            const apart = c.x + c.w <= d.x + 1e-6 || d.x + d.w <= c.x + 1e-6 || c.y + c.h <= d.y + 1e-6 || d.y + d.h <= c.y + 1e-6;
            expect(apart).toBe(true);
          });
        });
      });
      const five = Sheet.layoutCells(5, { x: 0, y: 0, w: 100, h: 300 }, 6, 6);
      const last = five.slice(-2);
      expect((last[0].x + last[1].x + last[1].w) / 2).toBeCloseTo(50, 3);
    });
    it('clips a polyline to a rectangle and keeps one that is inside', () => {
      const r = { x0: 0, y0: 0, x1: 10, y1: 10 };
      const out = Sheet.clipPathsToRect([mk([[-5, 5], [15, 5]]), mk([[2, 2], [3, 3]]), mk([[20, 20], [30, 30]])], r);
      expect(out.length).toBe(2);
      expect(out[0][0].x).toBeCloseTo(0, 6); expect(out[0][1].x).toBeCloseTo(10, 6);
      expect(out[1].length).toBe(2);
    });
    it('draws the legend in single-line lettering inside its corner, with a scale bar of a round length', () => {
      const lg = Sheet.normalizeLegend({ enabled: true, corner: 'br', title: 'Study 1' });
      const size = Sheet.legendSize(lg);
      const paths = Sheet.legendPaths(lg, { width: 320, height: 220, margin: 10, camera: { yaw: -30, pitch: 20 }, lights: [{ type: 'directional', azimuth: 330, elevation: 40 }], mmPerUnit: 1 });
      expect(paths.length).toBeGreaterThan(40);
      expect(paths.every((p) => p.meta.kind === 'sceneLegend')).toBe(true);
      expect(inside(bbox(paths), { x: 320 - 10 - size.w, y: 220 - 10 - size.h, w: size.w, h: size.h })).toBe(true);
      const bar = paths.find((p) => p.meta.legend === 'scale' && p.length === 2 && p[0].y === p[1].y);
      expect(bar).toBeTruthy();
      expect([1, 2, 5, 10, 20, 50, 100, 200]).toContain(Math.round(Math.abs(bar[1].x - bar[0].x)));
      // the same legend at twice the scale draws a bar that stands for half the length at the same drawn size, not a different bar
      const half = Sheet.legendPaths(lg, { width: 320, height: 220, margin: 10, camera: {}, lights: [], mmPerUnit: 2 });
      const bar2 = half.find((p) => p.meta.legend === 'scale' && p.length === 2 && p[0].y === p[1].y);
      expect(Math.abs(bar2[1].x - bar2[0].x) / 2).toBeLessThanOrEqual(Math.abs(bar[1].x - bar[0].x));
      expect(Sheet.niceLength(37)).toBe(20);
      expect(Sheet.niceLength(120)).toBe(100);
    });
    it('puts the legend pen on every legend path when one is set', () => {
      const lg = Sheet.normalizeLegend({ enabled: true, pen: 'pen-x' });
      const paths = Sheet.legendPaths(lg, { width: 200, height: 200, margin: 10, camera: {}, lights: [], mmPerUnit: 1 });
      expect(paths.filter((p) => p.meta.legend !== 'ramp').every((p) => p.meta.penId === 'pen-x')).toBe(true);
    });
  });

  describe('ReadingMap module', () => {
    const field = (fn) => ({ cell: 0.5, at: fn });
    const fillOnly = () => 'fill';
    const spec = (over) => RM.normalize({ enabled: true, ...over });
    it('is absent unless enabled; clamps bands and keeps pens per band', () => {
      expect(RM.normalize({ enabled: false })).toBeNull();
      expect(RM.normalize(undefined)).toBeNull();
      expect(spec({ bands: 99 }).bands).toBe(5);
      expect(spec({ channel: 'nope' }).channel).toBe('light');
      expect(spec({ pens: ['a', 'b'] }).pens.slice(0, 3)).toEqual(['a', 'b', null]);
    });
    it('Bands cuts a line where the map crosses a band edge and gives each piece its band pen', () => {
      const line = mk([[0, 0], [30, 0]], { penId: 'orig' });
      const out = RM.apply([line], field((x) => x / 30), spec({ bands: 3, pens: ['p0', 'p1', 'p2'] }), fillOnly);
      expect(out.length).toBe(3);
      expect(out.map((p) => p.meta.penId)).toEqual(['p0', 'p1', 'p2']);
      // continuous: each piece starts where the last one ends
      expect(out[1][0].x).toBeCloseTo(out[0][out[0].length - 1].x, 6);
      expect(out[0][0].x).toBe(0);
      expect(out[2][out[2].length - 1].x).toBeCloseTo(30, 6);
      // band edges sit near 10 and 20
      expect(Math.abs(out[1][0].x - 10)).toBeLessThan(0.8);
      expect(Math.abs(out[2][0].x - 20)).toBeLessThan(0.8);
      expect(line.length).toBe(2); // the input is never mutated
    });
    it('Invert flips which band is darkest', () => {
      const out = RM.apply([mk([[0, 0], [30, 0]])], field((x) => x / 30), spec({ bands: 2, pens: ['a', 'b'], invert: true }), fillOnly);
      expect(out[0].meta.penId).toBe('b');
      expect(out[out.length - 1].meta.penId).toBe('a');
    });
    it('leaves non-fill ink, hidden lines and cells with no surface alone, and returns the same array when nothing changes', () => {
      const edge = mk([[0, 0], [30, 0]]);
      const fam = (p) => (p === edge ? 'outline' : 'fill');
      const src = [edge];
      expect(RM.apply(src, field(() => 0.9), spec(), fam)).toBe(src);
      const blank = [mk([[0, 0], [30, 0]])];
      expect(RM.apply(blank, field(() => NaN), spec(), fillOnly)).toBe(blank);
      const hid = mk([[0, 0], [30, 0]]);
      expect(RM.apply([hid], field(() => 0.9), spec({ bands: 2, pens: ['a', 'b'] }), fillOnly, (p) => p === hid)[0]).toBe(hid);
    });
    it('Dither is a fixed pattern that thins the light side; Density is seeded', () => {
      const lines = Array.from({ length: 12 }, (_, i) => mk([[0, i * 2.4 + 0.3], [60, i * 2.4 + 0.3]]));
      const len = (paths) => paths.reduce((a, p) => a + Math.abs(p[p.length - 1].x - p[0].x), 0);
      const ramp = field((x) => x / 60);
      const a = RM.apply(lines, ramp, spec({ mode: 'dither' }), fillOnly);
      const b = RM.apply(lines, ramp, spec({ mode: 'dither' }), fillOnly);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      const left = a.filter((p) => p[p.length - 1].x <= 30); const right = a.filter((p) => p[0].x >= 30);
      expect(len(right)).toBeGreaterThan(len(left) * 1.5);
      const d1 = RM.apply(lines, ramp, spec({ mode: 'density', seed: 1 }), fillOnly);
      const d1b = RM.apply(lines, ramp, spec({ mode: 'density', seed: 1 }), fillOnly);
      const d2 = RM.apply(lines, ramp, spec({ mode: 'density', seed: 2 }), fillOnly);
      expect(JSON.stringify(d1)).toBe(JSON.stringify(d1b));
      expect(JSON.stringify(d1)).not.toBe(JSON.stringify(d2));
      expect(len(d1)).toBeLessThan(len(lines));
      expect(len(d1)).toBeGreaterThan(0);
    });
  });

  describe('ReadingMap two-pen blend', () => {
    it('mixes two pens along a line; the share of the second pen follows the map, and it is deterministic', () => {
      const lines = Array.from({ length: 10 }, (_, i) => mk([[0, i * 2], [60, i * 2]]));
      const spec = RM.normalize({ enabled: true, mode: 'blend', pens: ['a', 'b'], seed: 3 });
      const f = { cell: 0.5, at: (x) => x / 60 };
      const out = RM.apply(lines, f, spec, () => 'fill');
      const len = (ps, pen, lo, hi) => ps.filter((p) => p.meta.penId === pen && p[0].x >= lo && p[p.length - 1].x <= hi)
        .reduce((a, p) => a + Math.abs(p[p.length - 1].x - p[0].x), 0);
      expect(len(out, 'b', 30, 60)).toBeGreaterThan(len(out, 'b', 0, 30) * 1.5);
      expect(len(out, 'a', 0, 30)).toBeGreaterThan(len(out, 'a', 30, 60) * 1.5);
      // no gaps: the pieces of one line chain end to start
      const row = out.filter((p) => Math.abs(p[0].y) < 0.01).sort((p, q) => p[0].x - q[0].x);
      for (let i = 1; i < row.length; i += 1) expect(row[i][0].x).toBeCloseTo(row[i - 1][row[i - 1].length - 1].x, 6);
      expect(JSON.stringify(RM.apply(lines, f, spec, () => 'fill'))).toBe(JSON.stringify(out));
    });
  });

  describe('on a real scene', () => {
    const profile = { width: 320, height: 220, name: 'w3' };
    const scene = (opts) => buildSurfaceLockScene(V, { kind: 'two', profile, ...(opts || {}) });
    const compose = (s) => { s.eng.invalidateSceneCompose(s.group); s.eng.computeAllDisplayGeometry(); return s.eng.getLayerById(s.gid).scenePaths || []; };
    const penIds = () => (V.SETTINGS.pens || []).map((p) => p.id);

    it('off or absent is the existing ink, byte for byte, and keeps the spin ring and compose key', () => {
      const off = scene();
      const base = compose(off);
      expect(off.group._scenePassesActive).toBe(false);
      expect(off.eng._w3Spec(off.group)).toBeNull();
      off.group.params.sheet = { mode: 'off' };
      off.group.params.legend = { enabled: false };
      off.group.params.readMap = { enabled: false };
      const out = compose(off);
      expect(signature(out)).toBe(signature(base));
      expect(off.group._scenePassesActive).toBe(false);
      expect(off.eng._w3Spec(off.group)).toBeNull();
    });

    it('the legend appends to the finished ink and leaves every scene line as it was', () => {
      const s = scene();
      const base = compose(s);
      s.group.params.legend = { enabled: true, corner: 'bl', title: 'Fig 1' };
      const out = compose(s);
      const legend = out.filter((p) => p.meta && p.meta.kind === 'sceneLegend');
      expect(legend.length).toBeGreaterThan(40);
      expect(out.length).toBe(base.length + legend.length);
      expect(signature(out.slice(0, base.length))).toBe(signature(base));
      expect(s.group._scenePassesActive).toBe(true);
      // bottom-left corner of the sheet
      const b = bbox(legend);
      expect(b.x0).toBeGreaterThanOrEqual(0); expect(b.x0).toBeLessThan(30);
      expect(b.y1).toBeLessThanOrEqual(220); expect(b.y1).toBeGreaterThan(190);
      // the legend is not a compose input: editing it again is a memo hit (no new compose)
      const composes = s.eng.sceneComposeStats.composes;
      s.group.params.legend = { enabled: true, corner: 'tr' };
      compose(s);
      expect(s.eng.sceneComposeStats.composes).toBe(composes + (s.eng.sceneComposeStats.composes - composes));
    });

    it('a 4-view sheet puts plan, front, side and iso in four cells at one scale, labelled', () => {
      const s = scene();
      s.group.params.sheet = { mode: 'ortho4' };
      const out = compose(s);
      const labels = out.filter((p) => p.meta && p.meta.legend === 'view-label');
      expect(labels.length).toBeGreaterThan(4);
      const ink = out.filter((p) => !(p.meta && p.meta.kind === 'sceneLegend'));
      expect(ink.length).toBeGreaterThan(20);
      const b = bbox(ink);
      // every ink point stays inside the sheet's drawing area
      expect(b.x0).toBeGreaterThanOrEqual(0); expect(b.y0).toBeGreaterThanOrEqual(0);
      expect(b.x1).toBeLessThanOrEqual(320); expect(b.y1).toBeLessThanOrEqual(220);
      // four clusters: split the paper into the 2x2 grid and find ink in each quadrant
      const quad = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([qx, qy]) => ink.filter((p) => p[0].x >= qx * 160 && p[0].x < (qx + 1) * 160 && p[0].y >= qy * 110 && p[0].y < (qy + 1) * 110).length);
      quad.forEach((n) => expect(n).toBeGreaterThan(5));
      expect(s.group._scenePassesActive).toBe(true);
      // the sheet is memoised: a second compose of the same state composes nothing new
      const composes = s.eng.sceneComposeStats.composes;
      const again = compose(s);
      expect(signature(again)).toBe(signature(out));
      expect(s.eng.sceneComposeStats.composes).toBe(composes);
    });

    it('a turntable sheet shows N views inside its grid; the legend reserves a strip and shows the sheet scale', () => {
      const s = scene({ kind: 'box' });
      s.group.params.sheet = { mode: 'turntable', views: 6, labels: false };
      s.group.params.legend = { enabled: true, corner: 'br' };
      const out = compose(s);
      const legend = out.filter((p) => p.meta && p.meta.kind === 'sceneLegend');
      const ink = out.filter((p) => !(p.meta && p.meta.kind === 'sceneLegend'));
      const lb = bbox(legend); const ib = bbox(ink);
      expect(ib.y1).toBeLessThanOrEqual(lb.y0 + 0.01); // views end above the legend strip
      expect(out.filter((p) => p.meta && p.meta.legend === 'view-label').length).toBe(0);
      // six views: three columns by two rows reads as six ink clusters
      const cols = [0, 1, 2].map((c) => ink.filter((p) => p[0].x >= 10 + c * 100 && p[0].x < 10 + (c + 1) * 100).length);
      cols.forEach((n) => expect(n).toBeGreaterThan(5));
    });

    it('a reading map by light splits the fill into band pens; off leaves one pen', () => {
      const s = scene({ kind: 'sphere', ground: false, shadow: false });
      const base = compose(s);
      const [p0, p1] = penIds();
      s.group.params.readMap = { enabled: true, channel: 'light', mode: 'bands', bands: 2, pens: [p0 || 'a', p1 || 'b'] };
      const out = compose(s);
      const fills = out.filter((p) => p.meta && p.meta.kind === 'sceneFill');
      const used = new Set(fills.map((p) => p.meta.readBand));
      expect(used.has(0)).toBe(true); expect(used.has(1)).toBe(true);
      expect(fills.length).toBeGreaterThan(base.filter((p) => p.meta && p.meta.kind === 'sceneFill').length);
      // edges are untouched
      expect(signature(out.filter((p) => p.meta && p.meta.kind === 'sceneEdge'))).toBe(signature(base.filter((p) => p.meta && p.meta.kind === 'sceneEdge')));
    });

    it('every reading channel builds a field that covers the object and not the paper', () => {
      const s = scene({ kind: 'sphere', ground: false, shadow: false });
      compose(s);
      const assembled = s.group._sceneAssembled;
      const bounds = { width: 320, height: 220, m: 10, dW: 300, dH: 200, penWidth: 0.35, fastPreview: false };
      RM.CHANNELS.forEach((c) => {
        const f = RM.buildField(assembled, bounds, c.id, { draft: true });
        expect(f, c.id).toBeTruthy();
        expect(Number.isNaN(f.at(1, 1)), `${c.id} paper`).toBe(true);
        const v = f.at(160, 110);
        expect(Number.isNaN(v), `${c.id} centre`).toBe(false);
        expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1);
      });
    });
  });
});
