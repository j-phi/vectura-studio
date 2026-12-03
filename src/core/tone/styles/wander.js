/**
 * ToneStyles "wander" — darkness-consuming wandering pen.
 *
 *   ToneStyles.generate('wander', tone, { inkAmount, mode, candidates, stepMm, turnLimitDeg, minStrokeMm,
 *                                         modeStrength, penWidthMm, maxPaths, maxPoints }, rng)
 *
 * The pen keeps a WORKING COPY of the darkness grid. From a start spot it tries K candidate headings (spread over
 * +/- turn limit around its current heading), follows the one whose lookahead is darkest, and subtracts what it drew
 * (a pen-width footprint, so the same patch is not inked twice). When it gets stuck (nothing dark ahead) it lifts and
 * restarts at the darkest remaining spot. It stops when the INK AMOUNT (a share 0..1 of the picture's total darkness)
 * is spent. Because the budget is a share of darkness, a darker picture gets more pen length.
 *
 * Modes: 'free' (plain), 'maze' (90-degree turns on a lattice, nodes never revisited), 'curly' (alternating
 * curvature bias), 'swirl' (circulates around the darkness centroid), 'edge' (hugs tone edges).
 * Strokes are Chaikin-smoothed (corners cut, never faceted); the layer's bezier fit does the rest.
 * Work is bounded by `maxPoints` (pen steps) and `maxPaths` (strokes); when a limit ends the drawing early the
 * returned array has `.capped`, `.message` and non-enumerable `.notes` naming the control to move.
 * DOM-free and deterministic from the rng / seed, so it can run in a worker.
 */
(function registerWanderStyle(root) {
  'use strict';

  const Vectura = (root.Vectura = root.Vectura || {});
  const ToneStyles = Vectura.ToneStyles;
  if (!ToneStyles || typeof ToneStyles.register !== 'function') return;

  const num = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const MIN_GAP_FACTOR = 1.45;
  const DEPLETE = 0.15; // darkness removed at the centre of one stamp (a pass takes ~0.3: darker tone needs more passes, so more length)
  const AUTO_STEPS = 6500; // default pen-step budget
  const BLOCK = 16; // block size (cells) of the darkest-spot index
  const MODES = ['free', 'maze', 'curly', 'swirl', 'edge'];

  const mulberry32 = (seed) => {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const makeRand = (rng, params) => mulberry32(rng && typeof rng.nextInt === 'function' ? rng.nextInt() : Math.floor(num(params.seed, 1)));

  const DEFAULTS = {
    inkAmount: 0.5, // share (0..1) of the picture's total darkness to spend
    mode: 'free', // free | maze | curly | swirl | edge
    candidates: 7, // headings tried at every step (K)
    stepMm: 0.8, // pen step
    turnLimitDeg: 50, // max turn per step
    minStrokeMm: 5, // strokes shorter than this are dropped
    modeStrength: 0.5, // how strongly curly / swirl / edge bias the pen
    penWidthMm: 0.3,
    toneCutoff: 0.05, // darkness below this is ignored
    maxPaths: 3000, // work cap: strokes
    maxPoints: 0, // work cap: pen steps; 0 = auto (AUTO_STEPS, about 250 ms; keeps an A4 page interactive)
    maxCells: 80000, // working-grid cap (coarsens the grid on big pictures)
  };

  // Corner-cutting subdivision; keeps the end points. Returns a new {x,y} array.
  const chaikin = (pts, passes) => {
    let cur = pts;
    for (let n = 0; n < passes; n++) {
      if (cur.length < 3) break;
      const out = [cur[0]];
      for (let i = 0; i < cur.length - 1; i++) {
        const a = cur[i]; const b = cur[i + 1];
        out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
        out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      out.push(cur[cur.length - 1]);
      cur = out;
    }
    return cur;
  };

  // Rounds each corner with a small quadratic fillet (radius ~0.22 x the lattice step) so straight runs stay straight.
  const filletCorners = (verts, step) => {
    if (verts.length < 3) return verts.map((v) => ({ x: v.x, y: v.y }));
    const out = [{ x: verts[0].x, y: verts[0].y }];
    for (let i = 1; i < verts.length - 1; i++) {
      const p0 = verts[i - 1]; const c = verts[i]; const p1 = verts[i + 1];
      const l0 = Math.hypot(p0.x - c.x, p0.y - c.y) || 1; const l1 = Math.hypot(p1.x - c.x, p1.y - c.y) || 1;
      const r = 0.22 * step;
      const t0 = Math.min(0.5, r / l0); const t1 = Math.min(0.5, r / l1);
      const a = { x: c.x + (p0.x - c.x) * t0, y: c.y + (p0.y - c.y) * t0 };
      const b = { x: c.x + (p1.x - c.x) * t1, y: c.y + (p1.y - c.y) * t1 };
      out.push(a);
      for (let s = 1; s <= 3; s++) {
        const u = s / 4; const w0 = (1 - u) * (1 - u); const w1 = 2 * u * (1 - u); const w2 = u * u;
        out.push({ x: w0 * a.x + w1 * c.x + w2 * b.x, y: w0 * a.y + w1 * c.y + w2 * b.y });
      }
      out.push(b);
    }
    out.push({ x: verts[verts.length - 1].x, y: verts[verts.length - 1].y });
    return out;
  };

  const style = {
    label: 'Wandering Pen',
    defaults: { ...DEFAULTS },
    generate(toneMap, params, rng) {
      const p = { ...DEFAULTS, ...(params || {}) };
      const rand = makeRand(rng, p);
      const out = [];
      const notes = [];
      Object.defineProperty(out, 'notes', { value: notes, enumerable: false });
      out.capped = false; out.message = ''; out.stats = { strokes: 0, steps: 0, spentShare: 0 };
      const W = Math.max(0, num(toneMap.widthMm, 0)); const H = Math.max(0, num(toneMap.heightMm, 0));
      if (W <= 0 || H <= 0) return out;

      const penW = Math.max(0.01, num(p.penWidthMm, DEFAULTS.penWidthMm));
      const gap = MIN_GAP_FACTOR * penW;
      const mode = MODES.indexOf(String(p.mode)) >= 0 ? String(p.mode) : 'free';
      const inkAmount = clamp(num(p.inkAmount, DEFAULTS.inkAmount), 0, 1);
      const K = clamp(Math.floor(num(p.candidates, DEFAULTS.candidates)), 3, 25);
      const turnLimit = (clamp(num(p.turnLimitDeg, DEFAULTS.turnLimitDeg), 5, 170) * Math.PI) / 180;
      const strength = clamp(num(p.modeStrength, DEFAULTS.modeStrength), 0, 2);
      const cutoff = clamp(num(p.toneCutoff, DEFAULTS.toneCutoff), 0, 0.95);
      const maxPaths = Math.max(1, Math.floor(num(p.maxPaths, DEFAULTS.maxPaths)));
      const userPoints = Math.floor(num(p.maxPoints, DEFAULTS.maxPoints));
      const maxPoints = userPoints > 0 ? Math.max(10, userPoints) : AUTO_STEPS;
      const maxCells = Math.max(10000, Math.floor(num(p.maxCells, DEFAULTS.maxCells)));
      const minStroke = Math.max(0, num(p.minStrokeMm, DEFAULTS.minStrokeMm));
      const x0 = num(toneMap.x0, 0); const y0 = num(toneMap.y0, 0);

      // Working grid: pitch follows the pen so the footprint spans a few cells.
      let pitch = Math.max(0.12, gap * 0.5);
      while ((Math.ceil(W / pitch) + 1) * (Math.ceil(H / pitch) + 1) > maxCells) pitch *= 1.1;
      const cols = Math.ceil(W / pitch) + 1; const rows = Math.ceil(H / pitch) + 1;
      const work = new Float32Array(cols * rows);
      let total = 0; let cx = 0; let cy = 0;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          let t = toneMap.sample(x0 + i * pitch, y0 + j * pitch);
          if (!(t > cutoff)) t = 0;
          work[j * cols + i] = t;
          total += t; cx += t * i; cy += t * j;
        }
      }
      if (total <= 0 || inkAmount <= 0) return out;
      const budget = inkAmount * total;
      const centroid = { x: x0 + (cx / total) * pitch, y: y0 + (cy / total) * pitch };
      let grad = null; // edge mode: gradient magnitude of the ORIGINAL darkness, 0..1
      if (mode === 'edge') {
        grad = new Float32Array(cols * rows);
        let gmax = 1e-6;
        for (let j = 1; j < rows - 1; j++) {
          for (let i = 1; i < cols - 1; i++) {
            const gx = work[j * cols + i + 1] - work[j * cols + i - 1];
            const gy = work[(j + 1) * cols + i] - work[(j - 1) * cols + i];
            const g = Math.hypot(gx, gy); grad[j * cols + i] = g; if (g > gmax) gmax = g;
          }
        }
        for (let k = 0; k < grad.length; k++) grad[k] /= gmax;
      }

      const footR = gap * 0.75; const rc = Math.max(1, footR / pitch);
      const rcInt = Math.ceil(rc);
      const bcols = Math.ceil(cols / BLOCK); const brows = Math.ceil(rows / BLOCK);
      const blockMax = new Float32Array(bcols * brows);
      const dirty = new Uint8Array(bcols * brows).fill(1);
      let spent = 0;
      let log = null;

      const cellAt = (x, y) => {
        const i = Math.round((x - x0) / pitch); const j = Math.round((y - y0) / pitch);
        return i < 0 || j < 0 || i >= cols || j >= rows ? -1 : j * cols + i;
      };
      const dark = (x, y) => { const k = cellAt(x, y); return k < 0 ? -1 : work[k]; };
      const stamp = (x, y) => {
        const ci = Math.round((x - x0) / pitch); const cj = Math.round((y - y0) / pitch);
        for (let j = Math.max(0, cj - rcInt); j <= Math.min(rows - 1, cj + rcInt); j++) {
          for (let i = Math.max(0, ci - rcInt); i <= Math.min(cols - 1, ci + rcInt); i++) {
            const d2 = ((i - ci) * (i - ci) + (j - cj) * (j - cj)) / (rc * rc);
            if (d2 > 1) continue;
            const k = j * cols + i; const v = work[k];
            if (v <= 0) continue;
            const delta = Math.min(v, DEPLETE * (1 - d2));
            if (delta <= 0) continue;
            if (log) log.push(k, v);
            work[k] = v - delta; spent += delta;
            dirty[Math.floor(j / BLOCK) * bcols + Math.floor(i / BLOCK)] = 1;
          }
        }
      };
      const stampSegment = (ax, ay, bx, by) => {
        const len = Math.hypot(bx - ax, by - ay);
        const n = Math.max(1, Math.ceil(len / (footR * 0.8)));
        for (let s = 1; s <= n; s++) stamp(ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n);
      };
      const darkest = () => {
        let bestB = -1; let bestV = cutoff;
        for (let b = 0; b < blockMax.length; b++) {
          if (dirty[b]) {
            const bi = b % bcols; const bj = (b / bcols) | 0; let m = 0;
            for (let j = bj * BLOCK; j < Math.min(rows, (bj + 1) * BLOCK); j++) {
              for (let i = bi * BLOCK; i < Math.min(cols, (bi + 1) * BLOCK); i++) { const v = work[j * cols + i]; if (v > m) m = v; }
            }
            blockMax[b] = m; dirty[b] = 0;
          }
          if (blockMax[b] > bestV) { bestV = blockMax[b]; bestB = b; }
        }
        if (bestB < 0) return -1;
        const bi = bestB % bcols; const bj = (bestB / bcols) | 0;
        for (let j = bj * BLOCK; j < Math.min(rows, (bj + 1) * BLOCK); j++) {
          for (let i = bi * BLOCK; i < Math.min(cols, (bi + 1) * BLOCK); i++) if (work[j * cols + i] === bestV) return j * cols + i;
        }
        return -1;
      };
      const kill = (x, y) => { // blank a small disc so a dropped start is not retried
        const ci = Math.round((x - x0) / pitch); const cj = Math.round((y - y0) / pitch);
        for (let j = Math.max(0, cj - rcInt); j <= Math.min(rows - 1, cj + rcInt); j++) {
          for (let i = Math.max(0, ci - rcInt); i <= Math.min(cols - 1, ci + rcInt); i++) {
            work[j * cols + i] = 0; dirty[Math.floor(j / BLOCK) * bcols + Math.floor(i / BLOCK)] = 1;
          }
        }
      };

      let steps = 0; let strokes = 0; let starts = 0; let stopReason = '';
      const maxStarts = maxPaths * 6;
      const smoothPasses = (n) => (n > 20000 ? 1 : 2);

      // ---- maze: lattice walk ------------------------------------------------------------------------------
      const traceMaze = () => {
        const L = Math.max(num(p.stepMm, DEFAULTS.stepMm), gap * 1.5);
        mazeStep = L;
        const nc = Math.floor(W / L) + 1; const nr = Math.floor(H / L) + 1;
        const visited = new Uint8Array(nc * nr);
        const nodeX = (i) => x0 + i * L; const nodeY = (j) => y0 + j * L;
        const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
        const nodeDark = (i, j) => (i < 0 || j < 0 || i >= nc || j >= nr || visited[j * nc + i] ? -1 : dark(nodeX(i), nodeY(j)));
        while (spent < budget && strokes < maxPaths && steps < maxPoints && starts < maxStarts) {
          starts++;
          const k = darkest(); if (k < 0) { stopReason = 'done'; break; }
          const sx = x0 + (k % cols) * pitch; const sy = y0 + ((k / cols) | 0) * pitch;
          let ni = clamp(Math.round((sx - x0) / L), 0, nc - 1); let nj = clamp(Math.round((sy - y0) / L), 0, nr - 1);
          if (visited[nj * nc + ni]) { kill(sx, sy); continue; }
          log = [];
          const spentBefore = spent;
          visited[nj * nc + ni] = 1;
          const verts = [{ x: nodeX(ni), y: nodeY(nj) }];
          stamp(verts[0].x, verts[0].y);
          let dir = -1; let steered = 0;
          while (spent < budget && steps < maxPoints) {
            let best = -1; let bestS = cutoff;
            for (let d = 0; d < 4; d++) {
              if (dir >= 0 && d === (dir + 2) % 4) continue;
              const ti = ni + DIRS[d][0]; const tj = nj + DIRS[d][1];
              const dk = nodeDark(ti, tj); if (dk <= 0) continue;
              const mid = dark((nodeX(ni) + nodeX(ti)) / 2, (nodeY(nj) + nodeY(tj)) / 2);
              const ahead = nodeDark(ti + DIRS[d][0], tj + DIRS[d][1]);
              let s = 0.5 * dk + 0.3 * Math.max(0, mid) + 0.2 * Math.max(0, ahead) + rand() * 0.02;
              if (dir >= 0 && d === dir) s += 0.04 * (1 - strength * 0.5); // mild preference for runs
              if (s > bestS) { bestS = s; best = d; }
            }
            if (best < 0) break;
            if (best !== dir) steered++;
            const a = verts[verts.length - 1]; ni += DIRS[best][0]; nj += DIRS[best][1]; dir = best;
            visited[nj * nc + ni] = 1;
            const b = { x: nodeX(ni), y: nodeY(nj) };
            stampSegment(a.x, a.y, b.x, b.y); verts.push(b); steps++;
          }
          void steered;
          finish(verts, (verts.length - 1) * L, spentBefore, true);
        }
      };

      // ---- shared stroke finishing -------------------------------------------------------------------------
      let mazeStep = 1;
      function finish(verts, length, spentBefore, maze) {
        if (verts.length < 2 || length < minStroke) {
          for (let n = log.length - 2; n >= 0; n -= 2) {
            const k = log[n]; work[k] = log[n + 1];
            dirty[Math.floor(((k / cols) | 0) / BLOCK) * bcols + Math.floor((k % cols) / BLOCK)] = 1;
          }
          spent = spentBefore;
          kill(verts[0].x, verts[0].y);
          log = null;
          return;
        }
        log = null;
        let pts = verts;
        if (maze) { // drop collinear nodes so straight runs stay single straight segments, then round the corners
          const keep = [verts[0]];
          for (let i = 1; i < verts.length - 1; i++) {
            const a = keep[keep.length - 1]; const b = verts[i]; const c = verts[i + 1];
            if (Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) > 1e-6) keep.push(b);
          }
          keep.push(verts[verts.length - 1]);
          pts = filletCorners(keep, mazeStep);
        } else {
          pts = chaikin(verts, smoothPasses(steps));
        }
        for (const q of pts) { q.x = clamp(q.x, x0, x0 + W); q.y = clamp(q.y, y0, y0 + H); }
        pts.meta = { algorithm: 'tone-wander', mode };
        out.push(pts); strokes++;
      }

      // ---- free / curly / swirl / edge: heading walk -------------------------------------------------------
      const stepMm = Math.max(num(p.stepMm, DEFAULTS.stepMm), pitch * 1.5);
      const traceFree = () => {
        const bias = (x, y, heading, turn, state) => {
          if (mode === 'curly') {
            const pref = state.curlSign * turnLimit * 0.8;
            return strength * 1.5 * (1 - Math.min(1, Math.abs(turn - pref) / (2 * turnLimit)));
          }
          if (mode === 'swirl') {
            const want = Math.atan2(y - centroid.y, x - centroid.x) + Math.PI / 2 + 0.25;
            return strength * 1.2 * Math.cos(heading + turn - want);
          }
          if (mode === 'edge') {
            const k = cellAt(x, y); return k < 0 ? 0 : strength * 2 * grad[k];
          }
          return 0;
        };
        const score = (x, y, ang, turn, state) => {
          const dx = Math.cos(ang); const dy = Math.sin(ang);
          const d1 = dark(x + dx * stepMm, y + dy * stepMm);
          if (d1 < 0) return -Infinity;
          const d2 = dark(x + dx * stepMm * 2, y + dy * stepMm * 2);
          const near = bias(x + dx * stepMm, y + dy * stepMm, ang - turn, turn, state);
          return 0.6 * d1 + 0.4 * Math.max(0, d2) + near + rand() * 0.01;
        };
        while (spent < budget && strokes < maxPaths && steps < maxPoints && starts < maxStarts) {
          starts++;
          const k = darkest(); if (k < 0) { stopReason = 'done'; break; }
          let x = x0 + (k % cols) * pitch; let y = y0 + ((k / cols) | 0) * pitch;
          const state = { curlSign: rand() < 0.5 ? -1 : 1, flipIn: 8 + Math.floor(rand() * 24) };
          let heading = 0; let hs = -Infinity;
          for (let d = 0; d < 16; d++) {
            const a = (d / 16) * Math.PI * 2 + rand() * 0.2; const s = score(x, y, a, 0, state);
            if (s > hs) { hs = s; heading = a; }
          }
          log = [];
          const spentBefore = spent;
          const verts = [{ x, y }];
          stamp(x, y);
          let stepsHere = 0;
          while (spent < budget && steps < maxPoints) {
            let best = -Infinity; let bestA = heading;
            for (let c = 0; c < K; c++) {
              const turn = (c / (K - 1) - 0.5) * 2 * turnLimit;
              const a = heading + turn; const s = score(x, y, a, turn, state);
              if (s > best) { best = s; bestA = a; }
            }
            if (best === -Infinity) break;
            const nx = x + Math.cos(bestA) * stepMm; const ny = y + Math.sin(bestA) * stepMm;
            const dHere = dark(nx, ny);
            if (dHere < cutoff) break; // the pen never walks over blank paper
            stampSegment(x, y, nx, ny);
            x = nx; y = ny; heading = bestA; verts.push({ x, y }); steps++; stepsHere++;
            if (mode === 'curly' && --state.flipIn <= 0) { state.curlSign = -state.curlSign; state.flipIn = 8 + Math.floor(rand() * 24); }
          }
          finish(verts, stepsHere * stepMm, spentBefore, false);
        }
      };

      if (mode === 'maze') traceMaze(); else traceFree();

      const limited = steps >= maxPoints || strokes >= maxPaths || starts >= maxStarts;
      out.stats = { strokes, steps, spentShare: total > 0 ? spent / total : 0 };
      if (limited && spent < budget * 0.98) {
        out.capped = true;
        const which = strokes >= maxPaths ? 'Min Stroke' : 'Ink Amount';
        out.message = `Wandering Pen stopped at its work limit (${steps} steps, ${strokes} strokes) to keep the preview fast, before the whole ink amount was spent. Lower Ink Amount to spread the pen over the whole picture.`;
        notes.push({ control: which, message: out.message });
      }
      void stopReason;
      return out;
    },
  };
  ToneStyles.register('wander', style);
}(typeof window !== 'undefined' ? window : globalThis));
