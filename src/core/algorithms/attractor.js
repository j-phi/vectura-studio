/**
 * attractor algorithm definition.
 *
 * Types: 'lorenz' (Lorenz 1963) and the second option, whose value stays
 * 'aizawa' for saved documents. Its equations are the Aizawa (Langford)
 * system (a 0.95, b 0.7, c 0.6, d 3.5, e 0.25, f 0.1); an older comment
 * called it Dadras-Momeni, which it never was.
 *
 * Integration: documents were authored against explicit Euler, so the
 * Euler path is kept bit-for-bit wherever it stays finite and bounded.
 * Euler diverges for Lorenz at dt >= ~0.02 with larger sigma/rho (NaN and
 * Infinity reached the canvas and the SVG export); when it does, the run is
 * redone with RK4 substeps sized by the system's stiffness. Any trajectory
 * that still leaves the finite/bounded range stops at the last good point.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  window.Vectura.AlgorithmRegistry = window.Vectura.AlgorithmRegistry || {};

  // A trajectory past this magnitude (in system units) is a blow-up, not an attractor.
  const LIMIT = 1e4;
  const MAX_SUBSTEPS = 64;

  const makeField = (p) => {
    if (p.type === 'lorenz') {
      return (x, y, z, out) => {
        out[0] = p.sigma * (y - x);
        out[1] = x * (p.rho - z) - y;
        out[2] = x * y - p.beta * z;
      };
    }
    // Aizawa (Langford) attractor
    return (x, y, z, out) => {
      out[0] = (z - 0.7) * x - 3.5 * y;
      out[1] = 3.5 * x + (z - 0.7) * y;
      out[2] =
        0.6 +
        0.95 * z -
        (z * z * z) / 3 -
        (x * x + y * y) * (1 + 0.25 * z) +
        0.1 * z * (x * x * x);
    };
  };

  const ok = (x, y, z) =>
    Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
    && Math.abs(x) < LIMIT && Math.abs(y) < LIMIT && Math.abs(z) < LIMIT;

  // Original explicit-Euler loop. Returns null when it diverges.
  const runEuler = (field, start, dt, iter, plot) => {
    let [x, y, z] = start;
    const d = [0, 0, 0];
    const path = [];
    for (let i = 0; i < iter; i++) {
      field(x, y, z, d);
      x += d[0] * dt;
      y += d[1] * dt;
      z += d[2] * dt;
      if (!ok(x, y, z)) return null;
      path.push(plot(x, y));
    }
    return path;
  };

  const runRK4 = (field, start, dt, iter, plot, stiffness) => {
    // RK4 is stable while h * stiffness stays under ~2.7; keep a wide margin.
    const sub = Math.max(1, Math.min(MAX_SUBSTEPS, Math.ceil((Math.abs(dt) * stiffness) / 0.25)));
    const h = dt / sub;
    let [x, y, z] = start;
    const k1 = [0, 0, 0];
    const k2 = [0, 0, 0];
    const k3 = [0, 0, 0];
    const k4 = [0, 0, 0];
    const path = [];
    for (let i = 0; i < iter; i++) {
      for (let s = 0; s < sub; s++) {
        field(x, y, z, k1);
        field(x + 0.5 * h * k1[0], y + 0.5 * h * k1[1], z + 0.5 * h * k1[2], k2);
        field(x + 0.5 * h * k2[0], y + 0.5 * h * k2[1], z + 0.5 * h * k2[2], k3);
        field(x + h * k3[0], y + h * k3[1], z + h * k3[2], k4);
        x += (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
        y += (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
        z += (h / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
      }
      if (!ok(x, y, z)) break;
      path.push(plot(x, y));
    }
    return path;
  };

  window.Vectura.AlgorithmRegistry.attractor = {
      generate: (p, rng, noise, bounds) => {
        const { width, height } = bounds;
        const dt = p.dt;
        const start = [rng.nextRange(-0.5, 0.5), rng.nextRange(-0.5, 0.5), rng.nextRange(-0.5, 0.5)];
        const cx = width / 2;
        const cy = height / 2;
        const plot = (x, y) => ({ x: cx + x * p.scale, y: cy + y * p.scale });
        const field = makeField(p);
        const iter = Math.max(0, Math.floor(p.iter));
        let aPath = runEuler(field, start, dt, iter, plot);
        if (!aPath) {
          const stiffness = p.type === 'lorenz'
            ? Math.max(1, Math.abs(p.sigma), Math.abs(p.rho), Math.abs(p.beta))
            : 8;
          aPath = runRK4(field, start, dt, iter, plot, stiffness);
        }
        return aPath.length >= 2 ? [aPath] : [];
      },
      formula: (p) =>
        p.type === 'lorenz'
          ? `x' = ${p.sigma}(y - x)\ny' = x(${p.rho} - z) - y\nz' = xy - ${p.beta}z`
          : 'x\' = (z - b)x - dy\ny\' = dx + (z - b)y\nz\' = c + az - z³/3 - (x² + y²)(1 + ez) + fzx³',
    };
})();
