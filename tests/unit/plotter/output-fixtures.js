/** Shared fixtures for the file-export (G-code / AxiDraw) tests. Pure data, no device. */
const pts = (a) => a.map(([x, y]) => ({ x, y }));
const arc = (cx, cy, r, a0, a1, n) => { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };

const input = () => ({
  name: 'Test',
  docSize: { width: 100, height: 100 },
  groups: [
    { penId: 'p1', pen: { name: 'Black', color: '#000000' }, polylines: [pts([[10, 10], [60, 10], [60, 40]]), pts(arc(50, 50, 20, 0, Math.PI * 1.5, 40))] },
    { penId: 'p2', pen: { name: 'Red', color: '#ff0000' }, polylines: [pts([[5, 90], [95, 90]])] },
  ],
});
module.exports = { pts, arc, input };
