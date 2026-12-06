/**
 * w4-creative batch e: creative-depth params for isoVoxel, noiseTorus, scaleTess, squiggleSpiral.
 * One file per batch (a test file is the shard unit); each former per-type file is one block below.
 */

// ---- isoVoxel ----
{
  /**
   * w4-creative (batch e): Isometric Voxel Field creative-depth params.
   * Footprint Shape, Terrace Step, Height Jitter, Hatch Angle Jitter, Cross-Hatch.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 297, height: 210, m: 10, truncate: false };

  describe('isoVoxel creative params', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.isoVoxel)), seed: 4, gridSize: 10, maxHeight: 6, ...ov };
      return V.Algorithms.isoVoxel.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const sig = (paths) => paths.map((p) => p.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(' ')).join('|');
    const dirDeg = (p) => {
      const a = (Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x) * 180) / Math.PI;
      return Math.round(((a % 180) + 180) % 180);
    };
    const count = (paths, kind) => paths.filter((p) => p.meta.kind === kind).length;

    test('defaults are present and equal the old behaviour', () => {
      expect(V.ALGO_DEFAULTS.isoVoxel).toMatchObject({ clipShape: 'square', terraceStep: 1, heightJitter: 0, hatchJitter: 0, crossHatch: 'off' });
    });

    test('Footprint Shape trims the block columns to a circle, diamond, cross or ring', () => {
      const full = sig(gen({ fill: 1 }));
      const shapes = ['circle', 'diamond', 'cross', 'ring'].map((shape) => sig(gen({ fill: 1, clipShape: shape })));
      shapes.forEach((s) => expect(s).not.toBe(full));
      expect(new Set(shapes).size).toBe(4);
      // A ring leaves the centre empty: no block is drawn at the middle of the fitted field.
      const ring = gen({ fill: 1, maxHeight: 1, castShadow: false, clipShape: 'ring' });
      const xs = ring.flat().map((q) => q.x);
      const ys = ring.flat().map((q) => q.y);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const near = ring.filter((p) => p.some((q) => Math.hypot(q.x - cx, q.y - cy) < 6));
      expect(near.length).toBe(0);
    });

    test('Terrace Step snaps heights into steps (nested rooms 6,5,4.. become 6,6,6,3..)', () => {
      const plain = gen({ mode: 'nested', ringDrop: 1 });
      const terraced = gen({ mode: 'nested', ringDrop: 1, terraceStep: 3 });
      expect(sig(gen({ mode: 'nested', ringDrop: 1, terraceStep: 1 }))).toBe(sig(plain));
      expect(sig(terraced)).not.toBe(sig(plain));
      // Snapping up makes the field taller: the drawing's top edge rises relative to its bottom.
      const span = (paths) => { const ys = paths.flat().map((q) => q.y); return Math.max(...ys) - Math.min(...ys); };
      const xspan = (paths) => { const xs = paths.flat().map((q) => q.x); return Math.max(...xs) - Math.min(...xs); };
      expect(span(terraced) / xspan(terraced)).toBeGreaterThanOrEqual(span(plain) / xspan(plain) - 1e-6);
    });

    test('Height Jitter varies equal-height columns (flat field becomes stepped)', () => {
      const flat = gen({ fill: 1, terraceStep: 6 });
      const jit = gen({ fill: 1, terraceStep: 6, heightJitter: 0.7 });
      expect(count(jit, 'outline')).toBeGreaterThan(count(flat, 'outline') * 1.5);
      expect(sig(gen({ fill: 1, terraceStep: 6, heightJitter: 0.7 }))).toBe(sig(jit)); // seeded
    });

    test('Hatch Angle Jitter gives faces their own angles', () => {
      const angles = (ov) => new Set(gen(ov).filter((p) => p.meta.kind === 'hatch').map(dirDeg)).size;
      expect(angles({})).toBeLessThanOrEqual(3);
      expect(angles({ hatchJitter: 20 })).toBeGreaterThan(12);
    });

    test('Cross-Hatch adds a perpendicular pass on the shadow overlay, or on every hatched face too', () => {
      const off = gen({});
      const shaded = gen({ crossHatch: 'shaded' });
      const all = gen({ crossHatch: 'all' });
      expect(off.filter((p) => p.meta.cross).length).toBe(0);
      // 'shaded': only the shadow overlay (form shadow, cast shadow, ground) draws a second pass at +90 deg.
      const crossShaded = shaded.filter((p) => p.meta.cross);
      expect(crossShaded.length).toBeGreaterThan(0);
      crossShaded.forEach((p) => expect(p.meta.kind).toBe('shadow'));
      // 'all': every base face hatch gets a +90 deg pass as well.
      const crossAll = all.filter((p) => p.meta.cross);
      expect(crossAll.length).toBeGreaterThan(crossShaded.length);
      expect(crossAll.some((p) => p.meta.kind === 'hatch')).toBe(true);
      // The cross pass is perpendicular to the face's own hatch angle (top 0 -> 90).
      const topCross = all.filter((p) => p.meta.cross && p.meta.kind === 'hatch' && p.meta.face === 'top' && !p.meta.shaded);
      expect(topCross.length).toBeGreaterThan(0);
      topCross.forEach((p) => expect(dirDeg(p)).toBe(90));
    });
  });
}

// ---- noiseTorus ----
{
  /**
   * w4-creative (batch e): Noise Torus creative-depth params.
   * Tube Flatness, Twist, Lobes / Lobe Depth, Cross Rings, Center X / Y.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 300, height: 300, m: 20, dW: 260, dH: 260 };
  const C = 150;

  describe('noiseTorus creative params', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt.cleanup());

    // Clean geometry: no noise, nothing hidden, top view unless overridden.
    const gen = (ov = {}) => {
      const p = {
        ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.noiseTorus)),
        noiseAmount: 0, hiddenBack: 'show', rotX: 0, rotY: 0, rotZ: 0, ringCount: 24, ringSamples: 96, ...ov,
      };
      return V.Algorithms.noiseTorus.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const radii = (path) => path.map((q) => Math.hypot(q.x - C, q.y - C));
    const spread = (arr) => Math.max(...arr) - Math.min(...arr);
    const all = (paths) => paths.flat();

    test('defaults are present and equal the old behaviour', () => {
      expect(V.ALGO_DEFAULTS.noiseTorus).toMatchObject({ twist: 0, tubeAspect: 1, lobes: 0, crossRings: false, centerX: 0, centerY: 0 });
    });

    test('Twist winds Parallel Rings around the tube (radius sweeps from inner to outer edge)', () => {
      const plain = gen({ ringDirection: 'parallel' });
      const twisted = gen({ ringDirection: 'parallel', twist: 2 });
      const outer = Math.max(...all(plain).map((q) => Math.hypot(q.x - C, q.y - C)));
      plain.forEach((path) => expect(spread(radii(path))).toBeLessThan(outer * 0.01));
      twisted.forEach((path) => expect(spread(radii(path)) / outer).toBeGreaterThan(0.4));
    });

    test('Tube Flatness squashes the tube height in a side view', () => {
      const ratio = (ov) => {
        const pts = all(gen({ rotX: 90, ...ov }));
        const h = Math.max(...pts.map((q) => q.y)) - Math.min(...pts.map((q) => q.y));
        const w = Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x));
        return h / w;
      };
      const round = ratio({});
      const flat = ratio({ tubeAspect: 0.5 });
      expect(flat / round).toBeGreaterThan(0.45);
      expect(flat / round).toBeLessThan(0.55);
    });

    test('Lobes make the centre line wavy; Lobe Depth sets how much', () => {
      const centreSpread = (ov) => {
        const cs = gen(ov).map((path) => {
          const cx = path.reduce((s, q) => s + q.x, 0) / path.length;
          const cy = path.reduce((s, q) => s + q.y, 0) / path.length;
          return Math.hypot(cx - C, cy - C);
        });
        return spread(cs) / Math.max(...cs);
      };
      expect(centreSpread({})).toBeLessThan(0.02);
      const shallow = centreSpread({ lobes: 4, lobeDepth: 0.1 });
      const deep = centreSpread({ lobes: 4, lobeDepth: 0.4 });
      expect(shallow).toBeGreaterThan(0.1);
      expect(deep).toBeGreaterThan(shallow * 1.8);
    });

    test('Cross Rings add the other ring family (half as many)', () => {
      expect(gen({}).length).toBe(24);
      const woven = gen({ crossRings: true });
      expect(woven.length).toBe(36);
      // The added rings are Parallel Rings: constant radius in a top view.
      woven.slice(24).forEach((path) => expect(spread(radii(path))).toBeLessThan(1));
    });

    test('Center X / Y move the torus', () => {
      const mean = (paths) => {
        const pts = all(paths);
        return { x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length };
      };
      const a = mean(gen({}));
      const b = mean(gen({ centerX: 10, centerY: -20 }));
      expect(b.x - a.x).toBeCloseTo(26, 0);
      expect(b.y - a.y).toBeCloseTo(-52, 0);
    });
  });
}

// ---- scaleTess ----
{
  /**
   * w4-creative (batch e): Scale Tessellation creative-depth params.
   * Scale Shape families (Scalloped, Dented), Fan Direction, Arc Spacing Curve, Size Jitter, Turn Jitter.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 200, height: 160, m: 10, truncate: false };

  describe('scaleTess creative params', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt.cleanup());

    // No hiding, one arc per cell: every inner arc is whole, so its geometry is easy to read.
    const gen = (ov = {}) => {
      const p = {
        ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.scaleTess)),
        occlusionOrder: 'off', arcsPerTile: 1, tileSize: 30, seed: 3, ...ov,
      };
      return V.Algorithms.scaleTess.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const inside = (path) => path.every((q) => q.x > 1 && q.x < 199 && q.y > 1 && q.y < 159);
    // Whole arcs (fan sweep 180, so the cell centre is the midpoint of the two end points).
    const wholeArcs = (paths, ring = 1) => paths.filter((p) => p.meta.kind === 'arc' && p.meta.ring === ring && inside(p) && p.length > 8);
    const arcInfo = (path) => {
      const a = path[0];
      const b = path[path.length - 1];
      const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const rs = path.map((q) => Math.hypot(q.x - c.x, q.y - c.y));
      const mid = path[Math.floor(path.length / 2)];
      return { c, rs, chord: Math.hypot(a.x - b.x, a.y - b.y), tilt: Math.abs(a.y - b.y), mid };
    };

    test('defaults are present and equal the old behaviour', () => {
      expect(V.ALGO_DEFAULTS.scaleTess).toMatchObject({ fanAngle: 0, sizeJitter: 0, angleJitter: 0, ringGrowth: 1 });
    });

    test('Scalloped and Dented outlines change the arc radius profile', () => {
      const profile = (shape) => {
        const { rs } = arcInfo(wholeArcs(gen({ baseCurve: shape }))[0]);
        return { min: Math.min(...rs), max: Math.max(...rs), crown: rs[Math.floor(rs.length / 2)] };
      };
      const round = profile('round');
      expect(round.max - round.min).toBeLessThan(0.05);
      const sc = profile('scalloped');
      expect(sc.max / sc.min).toBeGreaterThan(1.1);
      expect(sc.crown / sc.min).toBeGreaterThan(1.1); // lobe at the crown
      const dn = profile('dented');
      expect(dn.crown / dn.max).toBeLessThan(0.85); // dip at the crown
    });

    test('Fan Direction 180 opens the fans downward', () => {
      const up = arcInfo(wholeArcs(gen({}))[0]);
      expect(up.mid.y).toBeLessThan(up.c.y - 5);
      const down = arcInfo(wholeArcs(gen({ fanAngle: 180 }))[0]);
      expect(down.mid.y).toBeGreaterThan(down.c.y + 5);
    });

    test('Arc Spacing Curve bunches the concentric arcs', () => {
      const ratio = (growth) => {
        const paths = gen({ arcsPerTile: 4, ringGrowth: growth });
        const r1 = arcInfo(wholeArcs(paths, 1)[0]).chord;
        const r4 = arcInfo(wholeArcs(paths, 4)[0]).chord;
        return r1 / r4;
      };
      expect(ratio(1)).toBeCloseTo(0.25, 2);
      expect(ratio(2)).toBeCloseTo(0.0625, 2);
    });

    test('Size Jitter gives each cell its own seeded radius', () => {
      const chords = (ov) => wholeArcs(gen(ov)).map((p) => arcInfo(p).chord);
      const plain = chords({});
      expect(Math.max(...plain) - Math.min(...plain)).toBeLessThan(0.01);
      const jit = chords({ sizeJitter: 0.5 });
      expect(Math.max(...jit) / Math.min(...jit)).toBeGreaterThan(1.2);
      expect(chords({ sizeJitter: 0.5 })).toEqual(jit); // seeded, repeatable
    });

    test('Turn Jitter tilts each cell by its own angle', () => {
      const tilts = (ov) => wholeArcs(gen(ov)).map((p) => arcInfo(p).tilt);
      expect(Math.max(...tilts({}))).toBeLessThan(0.01);
      const jt = tilts({ angleJitter: 30 });
      expect(jt.filter((t) => t > 2).length).toBeGreaterThan(jt.length * 0.5);
    });
  });
}

// ---- squiggleSpiral ----
{
  /**
   * w4-creative (batch e): Squiggle Spiral creative-depth params.
   * Spiral Shape (circle / square / rose), Rose Lobes / Depth, Aspect, Rotation, Spiral Extent, Squiggle Wave, Wobble.
   */
  const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

  const BOUNDS = { width: 300, height: 300, m: 20, dW: 260, dH: 260, truncate: true };

  describe('squiggleSpiral creative params', () => {
    let rt;
    let V;
    beforeAll(async () => {
      rt = await loadVecturaRuntime();
      V = rt.window.Vectura;
    });
    afterAll(() => rt.cleanup());

    const gen = (ov = {}) => {
      const p = { ...JSON.parse(JSON.stringify(V.ALGO_DEFAULTS.squiggleSpiral)), amplitudeSource: 'radial', ...ov };
      return V.Algorithms.squiggleSpiral.generate(p, new V.SeededRNG(1), new V.SimpleNoise(1), BOUNDS);
    };
    const C = 150;
    const ext = (path) => {
      let mx = 0;
      let my = 0;
      path.forEach((q) => { mx = Math.max(mx, Math.abs(q.x - C)); my = Math.max(my, Math.abs(q.y - C)); });
      return { mx, my };
    };
    // Offset of each point from the plain Archimedean base (radius minus r0 + k * unwrapped angle).
    const radialOffsets = (path, p) => {
      const k = p.spacing / (Math.PI * 2);
      let theta = 0;
      let prev = Math.atan2(path[0].y - C, path[0].x - C);
      return path.map((q, i) => {
        const a = Math.atan2(q.y - C, q.x - C);
        if (i > 0) {
          let d = a - prev;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          theta += d;
        }
        prev = a;
        return Math.hypot(q.x - C, q.y - C) - (p.startRadius + k * theta);
      });
    };

    test('defaults are present and equal the old behaviour', () => {
      const d = V.ALGO_DEFAULTS.squiggleSpiral;
      expect(d).toMatchObject({ spiralShape: 'circle', spiralAspect: 1, spiralRotation: 0, spiralExtent: 100, squiggleWave: 'sine', wobble: 0 });
    });

    test('Spiral Shape square: the outer turns reach the corners (both axes far out at once)', () => {
      const corner = (path) => {
        const { mx } = ext(path);
        return path.filter((q) => Math.abs(q.x - C) > mx * 0.85 && Math.abs(q.y - C) > mx * 0.85).length;
      };
      const [circle] = gen({ maxAmplitude: 0 });
      const [square] = gen({ maxAmplitude: 0, spiralShape: 'square' });
      expect(corner(circle)).toBe(0);
      expect(corner(square)).toBeGreaterThan(20);
      square.forEach((q) => { expect(q.x).toBeGreaterThanOrEqual(19.9); expect(q.x).toBeLessThanOrEqual(280.1); });
    });

    test('Rose shape: lobes and depth change the outline', () => {
      const [a] = gen({ maxAmplitude: 0, spiralShape: 'rose', roseLobes: 3 });
      const [b] = gen({ maxAmplitude: 0, spiralShape: 'rose', roseLobes: 7 });
      const [c] = gen({ maxAmplitude: 0, spiralShape: 'rose', roseLobes: 7, roseDepth: 0.5 });
      expect(a.length).not.toBe(b.length);
      expect(JSON.stringify(b.slice(0, 400))).not.toBe(JSON.stringify(c.slice(0, 400)));
    });

    test('Aspect squashes y; Rotation 90 turns the squash to x', () => {
      const [flat] = gen({ maxAmplitude: 0, spiralAspect: 0.5 });
      const e = ext(flat);
      expect(e.my / e.mx).toBeGreaterThan(0.45);
      expect(e.my / e.mx).toBeLessThan(0.55);
      const [turned] = gen({ maxAmplitude: 0, spiralAspect: 0.5, spiralRotation: 90 });
      const t = ext(turned);
      expect(t.mx / t.my).toBeLessThan(0.55);
    });

    test('Spiral Extent 50 stops the spiral at about half the radius', () => {
      const [full] = gen({ maxAmplitude: 0 });
      const [half] = gen({ maxAmplitude: 0, spiralExtent: 50 });
      const rFull = Math.max(...full.map((q) => Math.hypot(q.x - C, q.y - C)));
      const rHalf = Math.max(...half.map((q) => Math.hypot(q.x - C, q.y - C)));
      expect(rHalf / rFull).toBeGreaterThan(0.45);
      expect(rHalf / rFull).toBeLessThan(0.56);
    });

    test('Squiggle Wave: square spends most samples at full swing, sine and zigzag do not', () => {
      const base = { spacing: 20, startRadius: 10, maxAmplitude: 2, minAmplitude: 2, frequency: 2, detail: 24 };
      const share = (wave) => {
        const p = { ...V.ALGO_DEFAULTS.squiggleSpiral, ...base, squiggleWave: wave };
        const [path] = gen({ ...base, squiggleWave: wave });
        const offs = radialOffsets(path, p).slice(50);
        return offs.filter((o) => Math.abs(o) > 1.8).length / offs.length;
      };
      const sine = share('sine');
      const square = share('square');
      const tri = share('triangle');
      const saw = share('saw');
      expect(square).toBeGreaterThan(0.65);
      expect(sine).toBeGreaterThan(0.18);
      expect(sine).toBeLessThan(0.4);
      expect(tri).toBeLessThan(0.16);
      expect(saw).toBeLessThan(0.16);
    });

    test('Wobble bends the base spiral off the Archimedean radius', () => {
      const base = { spacing: 6, maxAmplitude: 0 };
      const p = { ...V.ALGO_DEFAULTS.squiggleSpiral, ...base };
      const maxOff = (ov) => Math.max(...radialOffsets(gen({ ...base, ...ov })[0], p).map(Math.abs));
      expect(maxOff({})).toBeLessThan(0.05);
      expect(maxOff({ wobble: 2 })).toBeGreaterThan(0.8);
    });
  });
}
