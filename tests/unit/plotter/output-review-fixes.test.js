/** Review fixes for the output lane: M1, feed clamps, inch pen heights, arc budget, arc deviation, NextDraw numbers. */
const G = require('../../../src/core/plotter/gcode-export.js');
const M = require('../../../src/config/output-machines.js');
const { pts, arc, input } = require('./output-fixtures.js');

const A3 = () => M.modelOf('uunatek-3-a3');
const text = (r) => r.files[0].text;
const feeds = (t) => (t.match(/F-?[\d.]+/g) || []).map((f) => Number(f.slice(1)));

describe('pen-change pause', () => {
  test('GRBL ignores M1, so every GRBL model forces M0', () => {
    // G-code machines only: AxiDraw/NextDraw write Python and HP-GL (w3-output-b) writes .plt, so none emit M0/M1.
    const grbl = M.OUTPUT_MACHINE_MODELS.filter((m) => M.typeOf(m.typeId).kind === 'gcode');
    expect(grbl.length).toBeGreaterThanOrEqual(8);
    grbl.forEach((m) => {
      expect(m.honorsM1).toBe(false);
      const r = G.build(input(), { pause: 'M1' }, m);
      expect(text(r)).not.toMatch(/^M1\b/m);
      expect(text(r)).toMatch(/^M0 ; Change to pen 2/m);
      expect(r.options.pause).toBe('M0');
    });
  });
});

describe('feed limits', () => {
  test('travel 30000 / draw 20000 clamps to the UUNATEK profile cap and says so', () => {
    const r = G.build(input(), { travelFeed: 30000, drawFeed: 20000 }, A3());
    expect(Math.max(...feeds(text(r)))).toBeLessThanOrEqual(15000);
    expect(Math.max(...feeds(text(r)))).toBeGreaterThan(5000);
    expect(r.checks.some((c) => c.id === 'feed-clamped' && c.level === 'warn')).toBe(true);
  });
  test('feed <= 0 or not a number blocks the export', () => {
    [-500, 0, NaN].forEach((bad) => {
      const r = G.build(input(), { drawFeed: bad }, A3());
      expect(r.blocked).toBe(true);
      expect(r.files.length).toBe(0);
      expect(r.checks.some((c) => c.id === 'feed-range' && c.level === 'error')).toBe(true);
    });
  });
  test('the cap comes from the linked Send to Plotter profile', () => {
    const P = require('../../../src/config/plotters.js').PLOTTER_PROFILES;
    const prof = (P.find ? P.find((p) => p.id === 'uunatek-3-a3') : P['uunatek-3-a3']);
    const cap = prof.limits.maxFeedXY;
    const r = G.prepare(input(), { travelFeed: cap + 5000 }, A3());
    expect(r.options.travelFeed).toBe(cap);
    expect(r.options.limits.source).toBe('profile');
  });
});

describe('inches mode pen heights', () => {
  test('a pen height typed in inches is written as inches, not read as mm', () => {
    const r = G.build(input(), { units: 'in', penUp: 0.1, penDown: 0, arcs: false }, M.modelOf('grbl-a3'));
    expect(text(r)).toMatch(/G1 Z0\.1 F/);
    expect(text(r)).not.toMatch(/Z0\.0039/);
  });
  test('mm mode is unchanged', () => {
    const r = G.build(input(), { penUp: 2.5, penDown: 0, arcs: false }, M.modelOf('grbl-a3'));
    expect(text(r)).toMatch(/Z2\.5 /);
  });
});

describe('arc work is bounded for live recompute', () => {
  const big = () => {
    const polylines = [];
    for (let i = 0; i < 40; i++) polylines.push(pts(arc(50, 50, 10 + i * 0.5, 0, Math.PI * 1.2, 2000)));
    return { name: 'big', docSize: { width: 100, height: 100 }, groups: [{ penId: 'a', pen: { name: 'A', color: '#000' }, polylines }] };
  };
  test('above the arc budget the preview skips arcs with a flag; export time is unlimited', () => {
    const live = G.build(big(), { arcs: true, pathMode: 'exact' }, A3(), { arcBudget: 1000 });
    expect(live.arcsSkipped).toBe(true);
    expect(text(live)).not.toMatch(/G[23] /);
    const full = G.build(big(), { arcs: true, pathMode: 'exact' }, A3());
    expect(full.arcsSkipped).toBeFalsy();
    expect(text(full)).toMatch(/G[23] /);
  });
});

describe('arc deviation', () => {
  // true Hausdorff-style deviation: sample the emitted arc and measure its distance to the source polyline run,
  // and measure each source vertex against the arc
  const segDist = (q, a, b) => {
    const dx = b.x - a.x; const dy = b.y - a.y; const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy));
  };
  test('random curves with jitter stay within the stated tolerance (true distance)', () => {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const tol = 0.05; let worst = 0;
    for (let t = 0; t < 400; t++) {
      const r = 3 + rnd() * 60; const a0 = rnd() * 6; const span = 0.3 + rnd() * 2;
      const jit = rnd() * 0.12;
      const p = pts(arc(0, 0, r, a0, a0 + span, 8 + Math.floor(rnd() * 60))).map((q) => ({ x: q.x + (rnd() - 0.5) * jit, y: q.y + (rnd() - 0.5) * jit }));
      let cur = p[0]; let idx = 0;
      G.fitArcs(p, tol).forEach((s) => {
        if (s.t === 'A') {
          const end = p.findIndex((q, i) => i > idx && q === s.to);
          const c = { x: s.cx, y: s.cy };
          const rad = Math.hypot(cur.x - c.x, cur.y - c.y);
          const a1 = Math.atan2(cur.y - c.y, cur.x - c.x);
          let a2 = Math.atan2(s.to.y - c.y, s.to.x - c.x);
          let sw = a2 - a1; if (s.cw) { while (sw > 0) sw -= 2 * Math.PI; } else { while (sw < 0) sw += 2 * Math.PI; }
          for (let k = 0; k <= 60; k++) {
            const aa = a1 + (sw * k) / 60; const q = { x: c.x + rad * Math.cos(aa), y: c.y + rad * Math.sin(aa) };
            let d = Infinity; for (let j = idx + 1; j <= end; j++) d = Math.min(d, segDist(q, p[j - 1], p[j]));
            worst = Math.max(worst, d);
          }
          for (let j = idx; j <= end; j++) worst = Math.max(worst, Math.abs(Math.hypot(p[j].x - c.x, p[j].y - c.y) - rad));
          idx = end;
        } else idx += 1;
        cur = s.to;
      });
    }
    expect(worst).toBeLessThanOrEqual(tol * 1.0001);
  });
});

describe('edge margin', () => {
  test('drawing inside the travel limits but inside the profile edge margin warns', () => {
    const inp = { name: 't', docSize: { width: 420, height: 297 }, groups: [{ penId: 'a', pen: { name: 'A', color: '#000' }, polylines: [pts([[300, 100], [419.5, 100]])] }] };
    const r = G.prepare(inp, { arcs: false }, A3());
    expect(r.checks.some((c) => c.id === 'travel-margin' && c.level === 'warn')).toBe(true);
  });
});

describe('NextDraw model numbers', () => {
  test('8 = NextDraw 8511 and 9 = NextDraw 1117 (vendor Python API), AxiDraw unchanged', () => {
    expect(M.modelOf('nextdraw-8511').modelNumber).toBe(8);
    expect(M.modelOf('nextdraw-1117').modelNumber).toBe(9);
    expect(M.modelOf('axidraw-v3').modelNumber).toBe(1);
    const py = G.build(input(), {}, M.modelOf('nextdraw-8511')).files.find((f) => /\.py$/.test(f.name)).text;
    expect(py).toMatch(/MODEL = 8\b/);
  });
});
