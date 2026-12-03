/**
 * lsystem algorithm: "Plants & L-Systems" (w3-gen-b).
 *
 * A bracketed turtle grammar. The axiom is rewritten for N iterations; every rule can have several
 * weighted alternatives (stochastic choice, seeded). The turtle reads F / A / B (draw), f (move),
 * + / - (turn), | (reverse), ^ (point up), [ ] (push / pop a branch). Extras that make it a plant generator:
 *   - Angle Jitter: random spread on every turn.
 *   - Length Decay: each bracket level multiplies the step (long trunk, short twigs).
 *   - Wind Bend: segments lean toward one side, more at the tips (higher bracket depth).
 *   - Taper: a branch is drawn as several parallel passes (pens are fixed width); passes drop with depth.
 *   - Ground Line: an optional horizontal line under the plant.
 * Built-in grammars: tree, shrub, grass, fern, and the recursive curves dragon, hilbert, koch, sierpinski.
 * "Custom" reads the Axiom and Rules fields (one rule per line: `X = 0.5: F[+X]` or `X = F[+X][-X]`).
 *
 * Budgets: the rewritten string, the drawn segments and the output points are capped. When a cap
 * trips the drawing stops early and `noticeForParams` names the slider to move.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const finite = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const RAD = Math.PI / 180;
  const fmt = (n) => Math.round(n).toLocaleString('en-US');

  const MAX_STRING = 600000; // symbols after rewriting
  const MAX_SEGMENTS = 120000; // drawn steps
  const MAX_POINTS = 400000; // output points after taper passes
  const CUSTOM_ANGLE = 25;

  // `rules`: symbol -> [{ w, to }]. `draw`: symbols that draw. `finalVariants`: symbol -> strings picked
  // at random after the last iteration (grass blades).
  const GRAMMARS = {
    tree: {
      label: 'Tree', axiom: 'FX', angle: 24, draw: 'F', anchor: 'ground',
      rules: { X: [{ w: 1, to: 'F[+X]F[-X]+X' }, { w: 1, to: 'F[+X][-X]FX' }, { w: 1, to: 'F[-X]F[+X]-X' }] },
    },
    shrub: {
      label: 'Shrub', axiom: 'X', angle: 28, draw: 'F', anchor: 'ground',
      rules: {
        X: [{ w: 2, to: 'F[+X]F[-X]X' }, { w: 1, to: 'F[+X][-X]' }, { w: 1, to: 'F[+X]X' }],
        F: [{ w: 3, to: 'F' }, { w: 1, to: 'FF' }],
      },
    },
    grass: {
      label: 'Grass', axiom: 'A', angle: 10, draw: 'F', anchor: 'ground', startHeading: 0, moveScale: 0.3,
      rules: { A: [{ w: 3, to: 'AfA' }, { w: 1, to: 'AffA' }] },
      finalVariants: { A: ['[^FFF+F]', '[^F+F+FF]', '[^FF-F]', '[^FFFF]', '[^F-F-F]', '[^+FFF]'] },
    },
    fern: {
      label: 'Fern', axiom: 'X', angle: 25, draw: 'F', anchor: 'ground',
      rules: { X: [{ w: 1, to: 'F+[[X]-X]-F[-FX]+X' }], F: [{ w: 1, to: 'FF' }] },
    },
    dragon: {
      label: 'Dragon Curve', axiom: 'FX', angle: 90, draw: 'F', anchor: 'center',
      rules: { X: [{ w: 1, to: 'X+YF+' }], Y: [{ w: 1, to: '-FX-Y' }] },
    },
    hilbert: {
      label: 'Hilbert Curve', axiom: 'A', angle: 90, draw: 'F', anchor: 'center',
      rules: { A: [{ w: 1, to: '-BF+AFA+FB-' }], B: [{ w: 1, to: '+AF-BFB-FA+' }] },
    },
    koch: {
      label: 'Koch Snowflake', axiom: 'F++F++F', angle: 60, draw: 'F', anchor: 'center',
      rules: { F: [{ w: 1, to: 'F-F++F-F' }] },
    },
    sierpinski: {
      label: 'Sierpinski Arrowhead', axiom: 'A', angle: 60, draw: 'AB', anchor: 'center',
      rules: { A: [{ w: 1, to: 'B-A-B' }], B: [{ w: 1, to: 'A+B+A' }] },
    },
  };

  const parseCustomRules = (text) => {
    const rules = {};
    String(text || '').split(/\r?\n/).forEach((line) => {
      const m = /^\s*([^\s=\-])\s*(?:=|->)\s*(?:([0-9]*\.?[0-9]+)\s*:\s*)?(\S.*?)\s*$/.exec(line);
      if (!m) return;
      (rules[m[1]] = rules[m[1]] || []).push({ w: m[2] === undefined ? 1 : Math.max(0, Number(m[2])), to: m[3].replace(/\s+/g, '') });
    });
    return rules;
  };

  const resolveGrammar = (p) => {
    if (p.grammar === 'custom') {
      return {
        label: 'Custom', axiom: String(p.axiom || 'F').replace(/\s+/g, '') || 'F', angle: CUSTOM_ANGLE,
        draw: 'F', anchor: 'ground', rules: parseCustomRules(p.rules),
      };
    }
    return GRAMMARS[p.grammar] || GRAMMARS.tree;
  };

  const normalize = (p) => ({
    grammar: p.grammar === 'custom' || GRAMMARS[p.grammar] ? p.grammar : 'tree',
    iterations: clamp(Math.round(finite(p.iterations, 6)), 1, 14),
    angleAdjust: clamp(finite(p.angleAdjust, 0), -40, 40),
    angleJitter: clamp(finite(p.angleJitter, 6), 0, 60),
    lengthJitter: clamp(finite(p.lengthJitter, 15), 0, 90),
    stepDecay: clamp(finite(p.stepDecay, 0.85), 0.3, 1.2),
    wind: clamp(finite(p.wind, 0), -45, 45),
    taperPasses: clamp(Math.round(finite(p.taperPasses, 1)), 1, 8),
    taper: clamp(finite(p.taper, 0.8), 0, 1),
    passGap: clamp(finite(p.passGap, 0.5), 0.1, 3),
    size: clamp(finite(p.size, 90), 10, 100),
    ground: p.ground === true,
    groundExtent: clamp(finite(p.groundExtent, 110), 50, 200),
    seed: Math.round(finite(p.seed, 1)),
  });

  // Weighted pick from a list of alternatives with a seeded rng.
  const pick = (alts, rng) => {
    if (alts.length === 1) return alts[0].to;
    let total = 0;
    for (const a of alts) total += a.w;
    if (total <= 0) return alts[0].to;
    let r = rng.nextFloat() * total;
    for (const a of alts) { r -= a.w; if (r <= 0) return a.to; }
    return alts[alts.length - 1].to;
  };

  const derive = (grammar, iterations, rng) => {
    let s = grammar.axiom;
    let done = 0;
    let truncated = false;
    for (let i = 0; i < iterations; i++) {
      const out = [];
      let len = 0;
      for (let k = 0; k < s.length; k++) {
        const ch = s[k];
        const alts = grammar.rules[ch];
        const next = alts && alts.length ? pick(alts, rng) : ch;
        out.push(next);
        len += next.length;
        if (len > MAX_STRING) { truncated = true; break; }
      }
      if (truncated) break;
      s = out.join('');
      done = i + 1;
    }
    if (grammar.finalVariants) {
      s = s.replace(/./g, (ch) => {
        const variants = grammar.finalVariants[ch];
        return variants ? variants[Math.floor(rng.nextFloat() * variants.length)] : ch;
      });
    }
    return { s, done, truncated };
  };

  // Turtle in unit steps. Returns polylines of {x,y} plus the bracket depth each was drawn at.
  const interpret = (str, grammar, cfg, angleDeg, rng) => {
    const drawSet = new Set(String(grammar.draw || 'F').split(''));
    const turn = angleDeg * RAD;
    const jitter = cfg.angleJitter * RAD;
    const gauss = () => (rng.nextFloat() + rng.nextFloat() + rng.nextFloat() - 1.5) / 0.75;
    const stack = [];
    const UP = -Math.PI / 2;
    const moveScale = grammar.moveScale || 1;
    let x = 0; let y = 0; let h = grammar.startHeading === undefined ? UP : grammar.startHeading; let depth = 0; let maxDepth = 0;
    let line = null;
    const lines = [];
    let segments = 0; let capped = false;
    const flush = () => { if (line && line.pts.length > 1) lines.push(line); line = null; };
    for (let k = 0; k < str.length; k++) {
      const ch = str[k];
      if (drawSet.has(ch)) {
        if (segments >= MAX_SEGMENTS) { capped = true; break; }
        segments++;
        const len = Math.max(0.05, Math.pow(cfg.stepDecay, depth) * (1 + (cfg.lengthJitter / 100) * gauss() * 0.5));
        if (cfg.wind !== 0) {
          const target = cfg.wind > 0 ? 0 : Math.PI;
          h += Math.abs(cfg.wind) * RAD * 0.12 * (0.4 + Math.min(depth, 8) * 0.15) * Math.sin(target - h);
        }
        if (!line) line = { pts: [{ x, y }], depth };
        x += Math.cos(h) * len; y += Math.sin(h) * len;
        line.pts.push({ x, y });
      } else if (ch === 'f') {
        flush();
        const len = Math.pow(cfg.stepDecay, depth) * moveScale;
        x += Math.cos(h) * len; y += Math.sin(h) * len;
      } else if (ch === '+') h += turn + jitter * gauss();
      else if (ch === '-') h -= turn + jitter * gauss();
      else if (ch === '|') h += Math.PI;
      else if (ch === '^') h = UP;
      else if (ch === '[') { flush(); stack.push({ x, y, h, depth }); depth++; if (depth > maxDepth) maxDepth = depth; }
      else if (ch === ']') { flush(); const t = stack.pop(); if (t) { x = t.x; y = t.y; h = t.h; depth = t.depth; } }
    }
    flush();
    return { lines, maxDepth, segments, capped };
  };

  // Offset a polyline sideways (neighbour-direction normal at each vertex).
  const offsetLine = (pts, d) => pts.map((q, i) => {
    const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x; const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    return { x: q.x - (dy / l) * d, y: q.y + (dx / l) * d };
  });

  const resolveFrame = (bounds) => {
    const m = finite(bounds && bounds.m, 0);
    const dW = finite(bounds && bounds.dW, finite(bounds && bounds.width, 210) - m * 2);
    const dH = finite(bounds && bounds.dH, finite(bounds && bounds.height, 297) - m * 2);
    return { m, dW, dH };
  };

  const build = (p, bounds) => {
    const cfg = normalize(p);
    const grammar = resolveGrammar({ ...p, grammar: cfg.grammar });
    const angleDeg = grammar.angle + cfg.angleAdjust;
    const rng = new Vectura.SeededRNG(cfg.seed * 7919 + 17);
    const dv = derive(grammar, cfg.iterations, rng);
    const turtle = interpret(dv.s, grammar, cfg, angleDeg, rng);
    const { m, dW, dH } = resolveFrame(bounds);
    const notices = [];
    if (cfg.grammar === 'custom' && !Object.keys(grammar.rules).length) {
      notices.push({ code: 'norules', message: 'No valid rules found. Write one rule per line, for example: X = F[+X][-X]' });
    }
    if (dv.truncated) {
      notices.push({ code: 'string', message: `Growth stopped at iteration ${dv.done} of ${cfg.iterations} (limit ${fmt(MAX_STRING)} symbols). Lower Iterations.` });
    }
    if (turtle.capped) {
      notices.push({ code: 'segments', message: `Drawing stopped at ${fmt(MAX_SEGMENTS)} segments. Lower Iterations.` });
    }
    if (!turtle.lines.length) {
      if (!notices.length) notices.push({ code: 'empty', message: 'The grammar draws nothing. Check the axiom, and raise Iterations.' });
      return { paths: [], notices, cfg, derived: dv, segments: turtle.segments, points: 0 };
    }
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    turtle.lines.forEach((l) => l.pts.forEach((q) => {
      if (q.x < x0) x0 = q.x;
      if (q.x > x1) x1 = q.x;
      if (q.y < y0) y0 = q.y;
      if (q.y > y1) y1 = q.y;
    }));
    const bw = Math.max(1e-6, x1 - x0); const bh = Math.max(1e-6, y1 - y0);
    const availW = (dW * cfg.size) / 100; const availH = (dH * cfg.size) / 100;
    const scale = Math.min(availW / bw, availH / bh);
    const cx = m + dW / 2;
    const onGround = grammar.anchor === 'ground';
    const baseY = onGround ? m + dH / 2 + (bh * scale) / 2 : m + dH / 2;
    const ox = cx - ((x0 + x1) / 2) * scale;
    const oy = onGround ? baseY - y1 * scale : baseY - ((y0 + y1) / 2) * scale;
    const maxDepth = Math.max(1, turtle.maxDepth);
    const paths = [];
    let points = 0; let overBudget = false;
    for (const l of turtle.lines) {
      const base = l.pts.map((q) => ({ x: q.x * scale + ox, y: q.y * scale + oy }));
      const frac = Math.min(1, l.depth / maxDepth);
      const passes = Math.max(1, Math.round(1 + (cfg.taperPasses - 1) * (1 - cfg.taper * frac)));
      for (let k = 0; k < passes; k++) {
        if (points + base.length > MAX_POINTS) { overBudget = true; break; }
        const path = passes === 1 ? base : offsetLine(base, (k - (passes - 1) / 2) * cfg.passGap);
        points += path.length;
        paths.push(path.map((q) => ({ x: q.x, y: q.y })));
      }
      if (overBudget) break;
    }
    if (overBudget) {
      notices.push({ code: 'points', message: `Point limit ${fmt(MAX_POINTS)} reached; the drawing is cut short. Lower Iterations or Taper Passes.` });
    }
    if (cfg.ground && onGround) {
      const half = (availW * cfg.groundExtent) / 200;
      paths.push([{ x: cx - half, y: baseY }, { x: cx + half, y: baseY }]);
    }
    return { paths, notices, cfg, derived: dv, segments: turtle.segments, points };
  };

  const boundsFromApp = () => {
    const V = window.Vectura || {};
    const profile = V.appInstance && V.appInstance.engine && V.appInstance.engine.currentProfile;
    const width = (profile && profile.width) || 210;
    const height = (profile && profile.height) || 297;
    const m = finite(V.SETTINGS && V.SETTINGS.margin, 20);
    return { width, height, m, dW: width - m * 2, dH: height - m * 2 };
  };

  // The panel hint reads the notice of the most recent run with the same parameters.
  const noticeCache = new Map();
  const signature = (p, bounds) => JSON.stringify([
    bounds && bounds.width, bounds && bounds.height, bounds && bounds.m,
    p.grammar, p.axiom, p.rules, p.iterations, p.angleAdjust, p.angleJitter, p.lengthJitter, p.stepDecay, p.wind,
    p.taperPasses, p.taper, p.passGap, p.size, p.ground, p.groundExtent, p.seed,
  ]);

  window.Vectura.AlgorithmRegistry.lsystem = {
    generate: (p, rng, noise, bounds) => {
      const result = build(p, bounds);
      noticeCache.set(signature(p, bounds), result.notices[0] || null);
      if (noticeCache.size > 32) noticeCache.delete(noticeCache.keys().next().value);
      result.paths.forEach((path) => {
        path.meta = { algorithm: 'lsystem', ...(p.curves === true ? {} : { straight: true }) };
      });
      return result.paths;
    },
    noticeForParams: (p, bounds) => noticeCache.get(signature(p || {}, bounds || boundsFromApp())) || null,
    build,
    derive,
    interpret,
    parseCustomRules,
    resolveGrammar,
    normalize,
    GRAMMARS,
    MAX_STRING,
    MAX_SEGMENTS,
    MAX_POINTS,
    formula: () => 'string = rewrite(axiom, weighted rules) x iterations\nturtle: F draw, f move, + - turn by angle (+ jitter), [ ] branch; step = decay^depth',
  };
})();
