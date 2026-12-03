const { loadFoundationModules } = require('../../helpers/load-foundation-modules');

const load = () => loadFoundationModules(['src/config/mockup.js', 'src/core/mockup-render.js']);

// Recording 2D context: any method is a no-op that logs its name; gradients return a stub.
const makeCtx = (watch = {}) => {
  const calls = [];
  const target = { calls };
  const grad = { addColorStop: () => {} };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      return (...args) => { calls.push([String(k), args]); };
    },
    set(t, k, v) { if (watch[k]) watch[k].push(v); t[k] = v; return true; },
  });
};
const tex = { width: 600, height: 400 };

describe('MockupRender', () => {
  let R; let C;
  beforeEach(() => { const g = load(); R = g.MockupRender; C = g.MOCKUP_CONFIG; });

  test('config lists the five scenes and four backdrops', () => {
    expect(C.scenes.map((s) => s.value).sort()).toEqual(['acrylic', 'book', 'canvas', 'framed', 'paper']);
    expect(C.backdrops).toHaveLength(4);
  });

  test.each(['framed', 'paper', 'canvas', 'acrylic', 'book'])('%s layout keeps the picture inside the frame and its aspect', (scene) => {
    const L = R.layoutScene(scene, 960, 640, 1.5);
    const { art } = L;
    expect(art.x).toBeGreaterThan(0);
    expect(art.y).toBeGreaterThan(0);
    expect(art.x + art.w).toBeLessThan(960);
    expect(art.y + art.h).toBeLessThan(640);
    if (scene !== 'book') expect(art.w / art.h).toBeCloseTo(1.5, 3); // a book cover has its own proportions
  });

  test('a tall drawing still fits', () => {
    const L = R.layoutScene('framed', 960, 640, 0.25);
    expect(L.outer.y).toBeGreaterThanOrEqual(0);
    expect(L.outer.y + L.outer.h).toBeLessThanOrEqual(640);
  });

  test('shadow falls away from the light', () => {
    const left = R.shadowOffset({ x: 0.1, y: 0.5 }, 1000, 1000, 1);
    expect(left.dx).toBeGreaterThan(0);
    expect(Math.abs(left.dy)).toBeLessThan(1e-6);
    const bottomRight = R.shadowOffset({ x: 0.9, y: 0.9 }, 1000, 1000, 1);
    expect(bottomRight.dx).toBeLessThan(0);
    expect(bottomRight.dy).toBeLessThan(0);
    const mid = R.shadowOffset({ x: 0.5, y: 0.5 }, 1000, 1000, 1);
    expect(mid.dx).toBe(0);
    expect(mid.dy).toBe(0);
  });

  test('shadow length scales with elevation', () => {
    const a = R.shadowOffset({ x: 0.1, y: 0.1 }, 1000, 1000, 0.5);
    const b = R.shadowOffset({ x: 0.1, y: 0.1 }, 1000, 1000, 1.5);
    expect(Math.hypot(b.dx, b.dy)).toBeGreaterThan(Math.hypot(a.dx, a.dy) * 2.5);
  });

  test.each(['framed', 'paper', 'canvas', 'acrylic', 'book'])('%s renders the texture on every backdrop', (scene) => {
    ['wall', 'plaster', 'studio', 'wood'].forEach((backdrop) => {
      const ctx = makeCtx();
      R.render(ctx, 960, 640, tex, { scene, backdrop });
      expect(ctx.calls.some(([n]) => n === 'drawImage')).toBe(true);
    });
  });

  test('moving the key light changes the drawn shadow offset', () => {
    const offsets = (light) => {
      const seen = [];
      const ctx = makeCtx({ shadowOffsetX: seen });
      R.render(ctx, 960, 640, tex, { scene: 'canvas', backdrop: 'wall', light });
      return seen.filter((v) => v !== 0);
    };
    const a = offsets({ x: 0.1, y: 0.1 });
    const b = offsets({ x: 0.9, y: 0.1 });
    expect(a.length).toBeGreaterThan(0);
    expect(a[0]).toBeGreaterThan(0);
    expect(b[0]).toBeLessThan(0);
  });

  test('wall and mat colours reach the canvas', () => {
    const fills = [];
    const ctx = makeCtx({ fillStyle: fills });
    R.render(ctx, 960, 640, tex, { scene: 'framed', backdrop: 'wall', wallColor: '#112233', matColor: '#aa5500' });
    expect(fills).toContain('#112233');
    expect(fills).toContain('#aa5500');
  });

  test('bad options fall back to defaults and never throw', () => {
    const ctx = makeCtx();
    expect(() => R.render(ctx, 400, 300, null, { scene: 'nope', backdrop: 'nope', light: { x: NaN, y: 9 }, curl: 'x', matColor: 'zzz' })).not.toThrow();
  });

  test('colour helpers mix and parse', () => {
    expect(R.mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(R.parseHex('#fff')).toEqual([255, 255, 255]);
    expect(R.parseHex('garbage')).toEqual([200, 200, 200]);
  });
});
