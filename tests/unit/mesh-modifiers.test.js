/**
 * Scene3D.Mesh modifier stack (displace / lobes / twist / bend / taper / transform).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Scene3D.Mesh modifiers', () => {
  let runtime;
  let V;
  let Mesh;
  let G3;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
    V = runtime.window.Vectura;
    Mesh = V.Scene3D.Mesh;
    G3 = V.Geometry3D;
  });
  afterAll(() => runtime.cleanup());

  const torus = () => Mesh.createTopoformMesh('torus', { sx: 63, sy: 63, sz: 63 }, 18);
  const pts = (verts) => verts.map((p) => [p.x, p.y, p.z]);
  const closed = (mesh) => G3.collectEdges(mesh.faces).every((e) => e.faces.length === 2);
  const pointMesh = (arr) => ({ vertices: arr.map(([x, y, z]) => ({ x, y, z })), faces: [] });
  const ctx = { seed: 3 };

  describe('API surface', () => {
    it('publishes the helpers', () => {
      ['applyModifiers', 'computeVertexNormals', 'hasActiveModifiers', 'modifierStackHash', 'normalizeModifierStack']
        .forEach((k) => expect(typeof Mesh[k], k).toBe('function'));
      expect(Mesh.MODIFIER_TYPES.map((t) => t.type)).toEqual(['displace', 'radialWave', 'twist', 'bend', 'taper', 'transform']);
      expect(Mesh.MODIFIER_TYPES.find((t) => t.type === 'radialWave').label).toBe('Lobes');
    });
  });

  describe('identity and purity', () => {
    it('returns the same mesh object for empty or all-disabled stacks', () => {
      const m = torus();
      expect(Mesh.applyModifiers(m, [], ctx)).toBe(m);
      expect(Mesh.applyModifiers(m, undefined, ctx)).toBe(m);
      expect(Mesh.applyModifiers(m, [{ type: 'twist', enabled: false, angle: 90 }], ctx)).toBe(m);
      expect(Mesh.hasActiveModifiers([{ type: 'twist', enabled: false }])).toBe(false);
      expect(Mesh.hasActiveModifiers([{ type: 'twist' }])).toBe(true);
      expect(Mesh.hasActiveModifiers([{ type: 'nope' }])).toBe(false);
    });

    it('never mutates the input mesh and shares faces', () => {
      const m = torus();
      const before = JSON.stringify(m.vertices);
      const out = Mesh.applyModifiers(m, [{ type: 'displace', amount: 3 }, { type: 'twist', angle: 40 }], ctx);
      expect(JSON.stringify(m.vertices)).toBe(before);
      expect(out).not.toBe(m);
      expect(out.faces).toBe(m.faces);
      expect(out.vertices.length).toBe(m.vertices.length);
    });
  });

  describe('displace', () => {
    it('keeps a welded torus closed, finite, and moves points at most |amount| along normals', () => {
      const m = torus();
      const amount = 4;
      const out = Mesh.applyModifiers(m, [{ type: 'displace', amount, scale: 0.05 }], ctx);
      expect(closed(out)).toBe(true);
      const normals = Mesh.computeVertexNormals(m);
      let moved = 0;
      out.vertices.forEach((p, i) => {
        expect([p.x, p.y, p.z].every(Number.isFinite)).toBe(true);
        const d = { x: p.x - m.vertices[i].x, y: p.y - m.vertices[i].y, z: p.z - m.vertices[i].z };
        const len = Math.hypot(d.x, d.y, d.z);
        expect(len).toBeLessThanOrEqual(amount + 1e-9);
        if (len > 1e-6) {
          moved++;
          const n = normals[i];
          expect(Math.abs((d.x * n.x + d.y * n.y + d.z * n.z) / len)).toBeCloseTo(1, 6);
        }
      });
      expect(moved).toBeGreaterThan(m.vertices.length / 2);
    });

    it('amount 0 leaves positions unchanged and is deterministic per seed', () => {
      const m = torus();
      const same = Mesh.applyModifiers(m, [{ type: 'displace', amount: 0 }], ctx);
      expect(pts(same.vertices)).toEqual(pts(m.vertices));
      const a = Mesh.applyModifiers(m, [{ type: 'displace', amount: 3 }], ctx);
      const b = Mesh.applyModifiers(m, [{ type: 'displace', amount: 3 }], ctx);
      const c = Mesh.applyModifiers(m, [{ type: 'displace', amount: 3 }], { seed: 99 });
      expect(pts(a.vertices)).toEqual(pts(b.vertices));
      expect(pts(a.vertices)).not.toEqual(pts(c.vertices));
    });

    it('coincident unwelded vertices stay coincident (seams do not crack)', () => {
      const raw = Mesh.buildTopoformPrimitive('torus', { sx: 63, sy: 63, sz: 63 }, 12);
      const out = Mesh.applyModifiers(raw, [{ type: 'displace', amount: 5, scale: 0.05 }], ctx);
      const key = (p) => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
      const groups = new Map();
      raw.vertices.forEach((p, i) => {
        const k = key(p);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(i);
      });
      let checked = 0;
      groups.forEach((idx) => {
        if (idx.length < 2) return;
        checked++;
        idx.forEach((i) => {
          expect(out.vertices[i].x).toBeCloseTo(out.vertices[idx[0]].x, 4);
          expect(out.vertices[i].y).toBeCloseTo(out.vertices[idx[0]].y, 4);
          expect(out.vertices[i].z).toBeCloseTo(out.vertices[idx[0]].z, 4);
        });
      });
      expect(checked).toBeGreaterThan(10);
    });

    it('uses the supplied noise stack', () => {
      const m = torus();
      const a = Mesh.applyModifiers(m, [{ type: 'displace', amount: 3, noises: [{ type: 'ridged', zoom: 0.08 }] }], ctx);
      const b = Mesh.applyModifiers(m, [{ type: 'displace', amount: 3 }], ctx);
      expect(pts(a.vertices)).not.toEqual(pts(b.vertices));
    });
  });

  describe('computeVertexNormals', () => {
    it('returns unit outward normals for the torus', () => {
      const m = torus();
      const n = Mesh.computeVertexNormals(m);
      expect(n.length).toBe(m.vertices.length);
      n.forEach((v, i) => {
        expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(1, 6);
        const p = m.vertices[i];
        const ringR = Math.hypot(p.x, p.z);
        const R = 63 * 0.75;
        // outward from the tube spine: (ring - R, y) direction
        expect((v.x * p.x + v.z * p.z) / (ringR || 1) * (ringR - R) + v.y * p.y).toBeGreaterThan(0);
      });
    });
  });

  describe('twist', () => {
    const column = () => pointMesh([[10, -20, 0], [10, 0, 0], [10, 20, 0], [-10, -20, 0], [-10, 0, 0], [-10, 20, 0]]);

    it('linear 0 is identity; linear rotates by angle*t about the bounds-centre axis', () => {
      const m = column();
      const z = Mesh.applyModifiers(m, [{ type: 'twist', axis: 'y', angle: 0 }]);
      expect(pts(z.vertices)).toEqual(pts(m.vertices));
      const out = Mesh.applyModifiers(m, [{ type: 'twist', axis: 'y', angle: 180, mode: 'linear' }]);
      // top slice t=+0.5 -> +90 deg, bottom -90, middle 0; radius and height preserved
      const [bot, mid, top] = out.vertices;
      expect(mid.x).toBeCloseTo(10, 9);
      expect(mid.z).toBeCloseTo(0, 9);
      expect(top.x).toBeCloseTo(0, 9);
      expect(Math.abs(top.z)).toBeCloseTo(10, 9);
      expect(Math.sign(top.z)).toBe(-Math.sign(bot.z));
      expect(top.y).toBeCloseTo(20, 9);
    });

    const ellipse = (theta, a, b, R) => {
      const out = [];
      for (let i = 0; i < 8; i++) {
        const al = (i / 8) * Math.PI * 2;
        const rho = R + a * Math.cos(al);
        out.push([rho * Math.cos(theta), b * Math.sin(al), rho * Math.sin(theta)]);
      }
      return out;
    };
    const extent = (verts, R, theta) => {
      let dr = 0; let dh = 0;
      verts.forEach((p) => {
        dr = Math.max(dr, Math.abs(Math.hypot(p.x, p.z) - R));
        dh = Math.max(dh, Math.abs(p.y));
      });
      return { dr, dh };
    };

    it('ring: cross-section is unchanged at theta 0 and rotated 90deg at theta pi for angle 180', () => {
      const R = 40;
      const m0 = pointMesh(ellipse(0, 10, 4, R));
      const mPi = pointMesh(ellipse(Math.PI, 10, 4, R));
      const o0 = Mesh.applyModifiers(m0, [{ type: 'twist', axis: 'y', mode: 'ring', angle: 180, ringRadius: R }]);
      const oPi = Mesh.applyModifiers(mPi, [{ type: 'twist', axis: 'y', mode: 'ring', angle: 180, ringRadius: R }]);
      const e0 = extent(o0.vertices, R);
      const ePi = extent(oPi.vertices, R);
      expect(e0.dr).toBeCloseTo(10, 6);
      expect(e0.dh).toBeCloseTo(4, 6);
      expect(ePi.dr).toBeCloseTo(4, 6);
      expect(ePi.dh).toBeCloseTo(10, 6);
    });

    it('ring: 360deg returns the cross-section to the start as theta -> 2pi', () => {
      const R = 40;
      const theta = Math.PI * 2 - 1e-6;
      const m = pointMesh(ellipse(theta, 10, 4, R));
      const o = Mesh.applyModifiers(m, [{ type: 'twist', axis: 'y', mode: 'ring', angle: 360, ringRadius: R }]);
      const base = pointMesh(ellipse(0, 10, 4, R));
      o.vertices.forEach((p, i) => {
        expect(p.x).toBeCloseTo(base.vertices[i].x, 3);
        expect(p.y).toBeCloseTo(base.vertices[i].y, 3);
        expect(p.z).toBeCloseTo(base.vertices[i].z, 3);
      });
    });

    it('ring (auto radius) keeps a welded torus closed at 1080 deg', () => {
      const m = torus();
      const o = Mesh.applyModifiers(m, [{ type: 'twist', axis: 'y', mode: 'ring', angle: 1080, ringRadius: 0 }]);
      expect(closed(o)).toBe(true);
      expect(o.vertices.every((p) => Number.isFinite(p.x + p.y + p.z))).toBe(true);
    });
  });

  describe('bend', () => {
    const line = () => pointMesh([[0, -20, 0], [0, 0, 0], [0, 20, 0], [5, 20, 0], [-5, 20, 0]]);
    it('angle 0 is identity', () => {
      const m = line();
      const o = Mesh.applyModifiers(m, [{ type: 'bend', axis: 'y', angle: 0, direction: 'x' }]);
      expect(pts(o.vertices)).toEqual(pts(m.vertices));
    });
    it('bends the extent ends by r0*(1-cos(angle/2)) and keeps the middle', () => {
      const m = line();
      const angle = 90;
      const o = Mesh.applyModifiers(m, [{ type: 'bend', axis: 'y', angle, direction: 'x' }]);
      const r0 = 40 / ((angle * Math.PI) / 180);
      const d = r0 * (1 - Math.cos(Math.PI / 4));
      expect(o.vertices[1].x).toBeCloseTo(0, 9);
      expect(o.vertices[0].x).toBeCloseTo(d, 6);
      expect(o.vertices[2].x).toBeCloseTo(d, 6);
      expect(o.vertices[2].y).toBeCloseTo(r0 * Math.sin(Math.PI / 4), 6);
      expect(o.vertices[2].y).toBeLessThan(20);
    });
  });

  describe('taper', () => {
    it('scales the perpendicular coordinates by 1 + amount*t', () => {
      const m = pointMesh([[10, -20, 6], [10, 0, 6], [10, 20, 6]]);
      const o = Mesh.applyModifiers(m, [{ type: 'taper', axis: 'y', amount: 0.5 }]);
      expect(o.vertices[0].x).toBeCloseTo(10 * 0.75, 9);
      expect(o.vertices[1].x).toBeCloseTo(10, 9);
      expect(o.vertices[2].x).toBeCloseTo(10 * 1.25, 9);
      expect(o.vertices[2].z).toBeCloseTo(6 * 1.25, 9);
      expect(o.vertices[2].y).toBeCloseTo(20, 9);
    });
  });

  describe('transform', () => {
    it('applies scale, rotate (X then Y then Z) and translate', () => {
      const m = pointMesh([[1, 0, 0]]);
      const o = Mesh.applyModifiers(m, [{
        type: 'transform',
        scale: { x: 2, y: 1, z: 1 },
        rotate: { x: 0, y: 0, z: 90 },
        translate: { x: 0, y: 0, z: 5 },
      }]);
      expect(o.vertices[0].x).toBeCloseTo(0, 9);
      expect(o.vertices[0].y).toBeCloseTo(2, 9);
      expect(o.vertices[0].z).toBeCloseTo(5, 9);
      const o2 = Mesh.applyModifiers(pointMesh([[0, 1, 0]]), [{ type: 'transform', rotate: { x: 90, y: 0, z: 0 } }]);
      expect(o2.vertices[0].y).toBeCloseTo(0, 9);
      expect(o2.vertices[0].z).toBeCloseTo(1, 9);
    });
  });

  describe('radialWave (Lobes)', () => {
    it('pushes out at angle 0 and pulls in at angle pi/count', () => {
      const count = 5; const R = 30; const amount = 4;
      const m = pointMesh([[R, 7, 0], [R * Math.cos(Math.PI / count), 7, R * Math.sin(Math.PI / count)]]);
      const o = Mesh.applyModifiers(m, [{ type: 'radialWave', axis: 'y', count, amount, phase: 0 }]);
      expect(Math.hypot(o.vertices[0].x, o.vertices[0].z)).toBeCloseTo(R + amount, 9);
      expect(Math.hypot(o.vertices[1].x, o.vertices[1].z)).toBeCloseTo(R - amount, 9);
      expect(o.vertices[0].y).toBe(7);
    });
  });

  describe('stack helpers', () => {
    it('modifierStackHash is stable, order sensitive, ignores disabled and param changes matter', () => {
      const a = { type: 'twist', angle: 30 };
      const b = { type: 'taper', amount: 0.2 };
      expect(Mesh.modifierStackHash([a, b])).toBe(Mesh.modifierStackHash([{ ...a }, { ...b }]));
      expect(Mesh.modifierStackHash([a, b])).not.toBe(Mesh.modifierStackHash([b, a]));
      expect(Mesh.modifierStackHash([a, { ...b, enabled: false }])).toBe(Mesh.modifierStackHash([a]));
      expect(Mesh.modifierStackHash([a])).not.toBe(Mesh.modifierStackHash([{ ...a, angle: 31 }]));
      expect(Mesh.modifierStackHash([])).toBe('');
      expect(Mesh.modifierStackHash([{ type: 'twist', enabled: false }])).toBe('');
    });

    it('normalizeModifierStack clamps, defaults, fills ids and drops unknown types', () => {
      const out = Mesh.normalizeModifierStack([
        { type: 'taper', amount: 9, axis: 'q' },
        { type: 'bogus' },
        { type: 'radialWave', count: 2.6, amount: 1e9 },
        null,
        { type: 'twist', enabled: false, mode: 'weird' },
      ]);
      expect(out.map((m) => m.type)).toEqual(['taper', 'radialWave', 'twist']);
      expect(out[0].amount).toBe(1);
      expect(out[0].axis).toBe('y');
      expect(out[1].count).toBe(3);
      expect(out[1].amount).toBeLessThan(1e9);
      expect(out[2].enabled).toBe(false);
      expect(out[2].mode).toBe('linear');
      expect(new Set(out.map((m) => m.id)).size).toBe(3);
      expect(out.every((m) => typeof m.id === 'string' && m.id)).toBe(true);
      expect(Mesh.normalizeModifierStack(undefined)).toEqual([]);
    });
  });
});
