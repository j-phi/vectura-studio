/**
 * hyphae algorithm definition.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};
  // Point where the segment from `a` (inside the margin box) to `b` (outside) crosses the box edge.
  const clipToMargin = (a, b, x0, x1, y0, y1) => {
    if (!a) return null;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let t = 1;
    if (dx < 0 && b.x < x0) t = Math.min(t, (x0 - a.x) / dx);
    if (dx > 0 && b.x > x1) t = Math.min(t, (x1 - a.x) / dx);
    if (dy < 0 && b.y < y0) t = Math.min(t, (y0 - a.y) / dy);
    if (dy > 0 && b.y > y1) t = Math.min(t, (y1 - a.y) / dy);
    t = Math.max(0, Math.min(1, t));
    if (t <= 0) return null;
    return { x: a.x + dx * t, y: a.y + dy * t };
  };
  window.Vectura.AlgorithmRegistry.hyphae = {
      generate: (p, rng, noise, bounds) => {
        const { m, dW, dH, width, height } = bounds;
        const branches = [];
        const paths = [];
        const MAX_BRANCHES = Math.max(10, Math.floor(p.maxBranches ?? 1000));
        for (let i = 0; i < p.sources; i++) {
          branches.push({
            x: m + rng.nextFloat() * dW,
            y: m + rng.nextFloat() * dH,
            angle: rng.nextFloat() * Math.PI * 2,
            path: [],
          });
        }
        for (let t = 0; t < p.steps; t++) {
          if (branches.length >= MAX_BRANCHES) break;
          for (let i = branches.length - 1; i >= 0; i--) {
            const b = branches[i];
            b.path.push({ x: b.x, y: b.y });
            b.x += Math.cos(b.angle) * p.segLen;
            b.y += Math.sin(b.angle) * p.segLen;
            b.angle += (rng.nextFloat() - 0.5) * p.angleVar;
            const outside = b.x < m || b.x > width - m || b.y < m || b.y > height - m;
            // A branch never sprouts past the margin: its first segment would be drawn outside it.
            if (rng.nextFloat() < p.branchProb && branches.length < MAX_BRANCHES && !outside) {
              branches.push({
                x: b.x,
                y: b.y,
                angle: b.angle + Math.PI / 2,
                path: [],
              });
            }
            if (outside) {
              // Keep the exit segment, cut at the margin. Without it a branch that leaves on its first
              // step kept one point and drew nothing, and a figure whose sources all started near the
              // edge facing out was blank (about 1 seed in 3000; more often after a Mirror effect).
              const last = b.path[b.path.length - 1];
              const exit = clipToMargin(last, b, m, width - m, m, height - m);
              if (exit) b.path.push(exit);
              branches.splice(i, 1);
              paths.push(b.path);
            }
          }
        }
        branches.forEach((b) => paths.push(b.path));
        return paths;
      },
      formula: (p) =>
        `pos += [cos(α), sin(α)] * ${p.segLen}\nif rand() < ${p.branchProb}: branch(α + π/2)`,
    };
})();
