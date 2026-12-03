/** w3-output-a: plot preparation (src/core/plotter/plot-prep.js). */
const P = require('../../../src/core/plotter/plot-prep.js');

const pt = (x, y) => ({ x, y });
const path = (...c) => c.map(([x, y]) => pt(x, y));
const layer = (name, polylines) => ({ layerId: name, name, polylines });
const group = (layers, id = 'p1') => ({ penId: id, pen: { name: 'Black', color: '#112233', width: 0.4 }, layers, polylines: layers.reduce((a, l) => a.concat(l.polylines), []) });

describe('joinTouching', () => {
  test('chains paths whose ends touch, reversing where needed', () => {
    const r = P.joinTouching([path([0, 0], [10, 0]), path([20, 0], [10.05, 0]), path([20, 0.04], [30, 0])], 0.1);
    expect(r.paths).toHaveLength(1);
    expect(r.joined).toBe(2);
    const p = r.paths[0];
    expect(p[0]).toEqual(pt(0, 0));
    expect(p[p.length - 1]).toEqual(pt(30, 0));
  });

  test('leaves paths that are farther apart than the tolerance, and closed shapes', () => {
    const closed = path([0, 5], [5, 5], [5, 10], [0, 5]);
    const r = P.joinTouching([path([0, 0], [10, 0]), path([10.5, 0], [20, 0]), closed], 0.1);
    expect(r.paths).toHaveLength(3);
    expect(r.joined).toBe(0);
  });

  test('joining keeps total drawn length (minus nothing) and fewer pen lifts', () => {
    const src = [path([0, 0], [10, 0]), path([10, 0], [10, 10]), path([10, 10], [0, 10])];
    const r = P.joinTouching(src, 0.1);
    expect(P.statsOf([{ polylines: r.paths }]).drawLength).toBeCloseTo(30, 9);
    expect(r.paths).toHaveLength(1);
  });
});

describe('removeDuplicates', () => {
  test('drops an identical or reversed path and a path made of already-drawn segments', () => {
    const a = path([0, 0], [10, 0], [10, 10]);
    const r = P.removeDuplicates([a, a.slice(), a.slice().reverse(), path([0, 0], [10, 0])], 0.05);
    expect(r.paths).toHaveLength(1);
    expect(r.removed).toBe(3);
  });

  test('a path of tiny segments that crosses another path is not a duplicate of it', () => {
    const fine = []; for (let i = 0; i <= 400; i += 1) fine.push(pt(i * 0.04, 5 + i * 0.04)); // 0.057 mm steps, diagonal
    const r = P.removeDuplicates([path([0, 10], [20, 10]), fine, path([8, 0], [8, 20])], 0.05);
    expect(r.paths).toHaveLength(3);
  });

  test('short pieces that lie along a long drawn segment are covered by it', () => {
    const along = []; for (let i = 0; i <= 50; i += 1) along.push(pt(i, 0.01));
    const r = P.removeDuplicates([path([0, 0], [50, 0]), along], 0.05);
    expect(r.paths).toHaveLength(1);
    expect(r.removed).toBe(1);
  });

  test('keeps a path that only partly overlaps', () => {
    const r = P.removeDuplicates([path([0, 0], [10, 0]), path([5, 0], [15, 0])], 0.05);
    expect(r.paths).toHaveLength(2);
  });
});

describe('run with protected layers', () => {
  const build = () => [group([
    layer('Art', [path([0, 0], [10, 0]), path([10, 0], [10, 10]), path([0, 0], [10, 0])]),
    layer('Keep', [path([50, 50], [60, 50]), path([60, 50], [60, 60]), path([50, 50], [60, 50])]),
  ])];

  test('unprotected layer is joined and de-duplicated; protected layer is untouched, same order and direction', () => {
    const src = build();
    const r = P.run(src, { protectLayers: ['keep'] });
    const art = r.groups[0].layers.find((l) => l.name === 'Art');
    const keep = r.groups[0].layers.find((l) => l.name === 'Keep');
    expect(art.polylines).toHaveLength(1);
    expect(keep.polylines).toEqual(build()[0].layers[1].polylines);
    expect(keep.protected).toBe(true);
    expect(r.report.duplicatesRemoved).toBe(1);
    expect(r.report.joined).toBe(1);
    expect(r.report.protectedPaths).toBe(3);
    expect(r.report.after.paths).toBeLessThan(r.report.before.paths);
    // the input is not modified
    expect(src).toEqual(build());
  });

  test('a copy in an unprotected layer of a protected path goes; the protected copy stays', () => {
    const src = [group([layer('Art', [path([0, 0], [10, 0])]), layer('Keep', [path([0, 0], [10, 0])])])];
    const r = P.run(src, { protectLayers: ['Keep'] });
    expect(r.groups[0].layers.map((l) => l.name)).toEqual(['Art', 'Keep']);
    expect(r.groups[0].layers[0].polylines).toHaveLength(0);
    expect(r.groups[0].layers[1].polylines).toHaveLength(1);
  });

  test('both steps off leaves every path as it was', () => {
    const r = P.run(build(), { join: false, removeDuplicates: false });
    expect(r.groups[0].polylines).toEqual(build()[0].polylines);
  });

  test('over the path limit: an error that names the slider', () => {
    const r = P.run(build(), { maxPaths: 2 });
    expect(r.error).toMatch(/Resolution|Density/);
  });
});

describe('toSvg11', () => {
  const svg = P.toSvg11([group([layer('Art', [path([0, 0], [10, 0], [10, 10], [0, 0]), path([1, 1], [2, 2])])])], { width: 100, height: 50 }, { title: 'A & B' });

  test('is plain SVG 1.1: version, dimensions in mm, viewBox, absolute M/L only', () => {
    expect(svg).toMatch(/^<\?xml version="1.0"/);
    expect(svg).toMatch(/DTD SVG 1\.1\/\/EN/);
    expect(svg).toMatch(/<svg xmlns="http:\/\/www.w3.org\/2000\/svg" version="1\.1" width="100mm" height="50mm" viewBox="0 0 100 50">/);
    expect(svg).toMatch(/<title>A &amp; B<\/title>/);
    expect(svg).toMatch(/<path d="M 0 0 L 10 0 L 10 10 L 0 0 Z"\/>/);
    expect(svg).toMatch(/<path d="M 1 1 L 2 2"\/>/);
  });

  test('has no style, transform, clip-path, class, extension namespace or relative commands', () => {
    ['<style', 'transform=', 'clip-path', 'class=', 'inkscape', 'sodipodi', 'xlink', 'style='].forEach((bad) => expect(svg).not.toContain(bad));
    const ds = svg.match(/ d="[^"]*"/g) || [];
    expect(ds.length).toBe(2);
    ds.forEach((d) => expect(d.replace(/^ d="|"$/g, '')).toMatch(/^[MLZ\d\s.-]+$/));
  });

  test('pen colour and width become presentation attributes on the group', () => {
    expect(svg).toMatch(/<g id="black" fill="none" stroke="#112233" stroke-width="0.4"/);
  });

  test('is well-formed XML', () => {
    const { DOMParser } = require('@xmldom/xmldom');
    const doc = new DOMParser({ onError: () => { throw new Error('bad xml'); } }).parseFromString(svg, 'image/svg+xml');
    expect(doc.documentElement.tagName).toBe('svg');
  });
});
