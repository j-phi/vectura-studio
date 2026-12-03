/* w2-output */
/**
 * AxiDrawExport: SVG plus a ready-to-run Python script for AxiDraw (pyaxidraw) and NextDraw (nextdraw).
 * Files only. The script defaults to PREVIEW mode (no motion); it moves a machine only when you run it with --plot.
 * Nothing here imports or calls any device API.
 */
(() => {
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const fmt = (n) => { let s = Number(n).toFixed(3); if (s.indexOf('.') >= 0) s = s.replace(/\.?0+$/, ''); return s === '-0' || s === '' ? '0' : s; };
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pyStr = (s) => JSON.stringify(String(s));

  const svgFor = (prep) => {
    const W = prep.docSize.width; const H = prep.docSize.height;
    const out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${fmt(W)}mm" height="${fmt(H)}mm" viewBox="0 0 ${fmt(W)} ${fmt(H)}">`);
    prep.sections.forEach((s) => {
      out.push(`  <g id="layer${s.index}" inkscape:groupmode="layer" inkscape:label="${esc(`${s.index} ${s.name}`)}" fill="none" stroke="${esc(s.color)}" stroke-width="0.3" stroke-linecap="round" stroke-linejoin="round">`);
      s.paths.forEach((p) => {
        out.push(`    <path d="${p.map((pt, i) => `${i ? 'L' : 'M'}${fmt(pt.x)} ${fmt(pt.y)}`).join(' ')}"/>`);
      });
      out.push('  </g>');
    });
    out.push('</svg>');
    return out.join('\n') + '\n';
  };

  const scriptFor = (prep, svgName) => {
    const o = prep.options; const m = prep.model;
    const nd = m && m.typeId === 'nextdraw';
    const pkg = nd ? 'nextdraw' : 'pyaxidraw';
    const imp = nd ? 'from nextdraw import NextDraw' : 'from pyaxidraw import axidraw';
    const ctor = nd ? 'NextDraw()' : 'axidraw.AxiDraw()';
    const L = [];
    L.push('#!/usr/bin/env python3');
    L.push(`"""Plot ${svgName} on ${m ? m.name : 'your machine'}. Written by Vectura Studio.`);
    L.push('');
    L.push('This script only previews (no motion) unless you run it with --plot.');
    L.push(`Before the first real plot: ${m && m.verify ? m.verify : 'check the model number and pen heights.'}`);
    L.push('"""');
    L.push('import argparse');
    L.push('import os');
    L.push(`${imp}`);
    L.push('');
    L.push(`SVG = os.path.join(os.path.dirname(os.path.abspath(__file__)), ${pyStr(svgName)})`);
    L.push(`MODEL = ${isNum(m && m.modelNumber) ? m.modelNumber : 1}  # ${pkg} model number: confirm it for your machine`);
    L.push(`SPEED_PENDOWN = ${isNum(o.speedPenDown) ? o.speedPenDown : 25}  # percent`);
    L.push(`SPEED_PENUP = ${isNum(o.speedPenUp) ? o.speedPenUp : 75}  # percent`);
    L.push(`PEN_POS_DOWN = ${isNum(o.penPosDown) ? o.penPosDown : 40}  # percent`);
    L.push(`PEN_POS_UP = ${isNum(o.penPosUp) ? o.penPosUp : 60}  # percent`);
    L.push('# (layer number, pen name) in plot order. The SVG has one layer per pen, labeled the same way.');
    L.push('LAYERS = [');
    prep.sections.forEach((s) => L.push(`    (${s.index}, ${pyStr(s.name)}),`));
    L.push(']');
    L.push('');
    L.push('');
    L.push('def make(layer, preview):');
    L.push(`    ad = ${ctor}`);
    L.push('    ad.plot_setup(SVG)');
    L.push('    ad.options.model = MODEL');
    L.push('    ad.options.speed_pendown = SPEED_PENDOWN');
    L.push('    ad.options.speed_penup = SPEED_PENUP');
    L.push('    ad.options.pen_pos_down = PEN_POS_DOWN');
    L.push('    ad.options.pen_pos_up = PEN_POS_UP');
    L.push('    ad.options.mode = "layers"');
    L.push('    ad.options.layer = layer');
    L.push('    ad.options.preview = preview');
    L.push('    return ad');
    L.push('');
    L.push('');
    L.push('def main():');
    L.push('    parser = argparse.ArgumentParser(description="Plot the exported SVG, one pen layer at a time.")');
    L.push('    parser.add_argument("--plot", action="store_true", help="really move the machine (default is preview only)")');
    L.push('    args = parser.parse_args()');
    L.push('    for number, name in LAYERS:');
    L.push('        input("Load pen %d (%s), then press Enter. " % (number, name))');
    L.push('        ad = make(number, preview=not args.plot)');
    L.push('        ad.plot_run()');
    L.push('    print("Done." if args.plot else "Preview finished. Run again with --plot to draw.")');
    L.push('');
    L.push('');
    L.push('if __name__ == "__main__":');
    L.push('    main()');
    return L.join('\n') + '\n';
  };

  const render = (prep, base) => {
    const svgName = `${base}-${prep.model ? prep.model.id : 'axidraw'}.svg`;
    return [
      { name: svgName, mime: 'image/svg+xml', text: svgFor(prep) },
      { name: `${base}-${prep.model ? prep.model.id : 'axidraw'}.py`, mime: 'text/x-python', text: scriptFor(prep, svgName) },
    ];
  };

  const api = { render, svgFor, scriptFor };
  if (typeof window !== 'undefined') {
    const Vectura = (window.Vectura = window.Vectura || {});
    Vectura.AxiDrawExport = api;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
/* end w2-output */
