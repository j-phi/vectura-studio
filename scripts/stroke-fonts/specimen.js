'use strict';
const fs = require('fs');
function render(faces, out, opts = {}) {
  const U = opts.unit || 3.4;
  const rows = opts.rows || [
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    'abcdefghijklmnopqrstuvwxyz',
    '0123456789 .,:;!?\'"`-_()[]{}',
    '/\\|+=*<>#%&@$^~°–',
    'The quick brown fox jumps over 13 lazy dogs. HAMBURGEFONTS',
  ];
  let y = 14 * (opts.unit || 3.4) + 20; const parts = []; let maxW = 0;
  Object.keys(faces).forEach((id) => {
    const f = faces[id];
    parts.push(`<text x="10" y="${y - 6}" font-family="sans-serif" font-size="12" fill="#888">${id}</text>`);
    rows.forEach((row) => {
      let x = 20; let d = '';
      Array.from(row).forEach((ch) => {
        const g = f.glyphs[ch] || (f.alias && f.glyphs[f.alias[ch]]) || f.glyphs[' '];
        if (!g) return;
        g.s.forEach((p) => {
          const list = p.p;
          list.forEach(([px, py], k) => { d += `${k ? 'L' : 'M'}${(x + px * U).toFixed(1)} ${(y + py * U).toFixed(1)}`; });
          if (list.length === 1) d += 'l0.1 0';
        });
        x += g.w * U;
      });
      parts.push(`<path d="${d}" fill="none" stroke="#111" stroke-width="${opts.pen || 1.4}" stroke-linecap="round" stroke-linejoin="round"/>`);
      maxW = Math.max(maxW, x);
      y += 25 * U;
    });
    y += 18;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(maxW + 20)}" height="${Math.ceil(y)}" viewBox="0 0 ${Math.ceil(maxW + 20)} ${Math.ceil(y)}"><rect width="100%" height="100%" fill="#fff"/>${parts.join('')}</svg>`;
  fs.writeFileSync(out, svg);
}
module.exports = { render };
