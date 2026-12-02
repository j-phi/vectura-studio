const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

/** Linked files: layers come in, reloads swap geometry only, bad versions keep the last good one. */
describe('linked file auto-reload', () => {
  let runtime;
  let window;
  let app;
  let FL;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({
      includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true,
    });
    window = runtime.window;
    window.app = new window.Vectura.App();
    app = window.app;
    await Promise.resolve();
    FL = window.Vectura.UI.FileLinkUI;
  });

  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const doc = (over = {}) => JSON.stringify({
    units: 'mm', width: 100, height: 60,
    layers: [
      { name: 'Frame', paths: [{ points: [[0, 0], [100, 0], [100, 60], [0, 60]], closed: true }] },
      { name: 'Wave', paths: [{ points: [[0, 30], [25, 10], [50, 30], [75, 50], [100, 30]] }] },
    ],
    ...over,
  });

  // A fake File System Access handle whose content the test edits.
  const makeHandle = (name, text) => {
    const h = { name, text, lastModified: 1000, size: text.length, perm: 'granted' };
    h.write = (t) => { h.text = t; h.lastModified += 100; h.size = t.length; };
    h.queryPermission = async () => h.perm;
    h.getFile = async () => ({ name, lastModified: h.lastModified, size: h.size, text: async () => h.text });
    return h;
  };

  const firstPoint = (layer) => layer.sourcePaths[0][0];

  test('linking imports layers and starts a watcher; the chip shows the file', async () => {
    app.engine.layers.length = 0;
    const h = makeHandle('sketch.json', doc());
    const link = await FL.linkFromHandle(h);
    expect(link.watcher.isRunning()).toBe(true);
    expect(app.engine.layers.map((l) => l.name)).toEqual(['Frame', 'Wave']);
    const chip = window.document.querySelector('.file-link-chip');
    expect(chip.textContent).toMatch(/sketch\.json/);
    expect(chip.textContent).toMatch(/Watching/);
    FL.unlink(link.id);
    expect(window.document.querySelector('.file-link-chip')).toBeNull();
  });

  test('a changed file reloads geometry in place and keeps the layers own settings', async () => {
    app.engine.layers.length = 0;
    const h = makeHandle('sketch.json', doc());
    const link = await FL.linkFromHandle(h);
    const [frame, wave] = app.engine.layers;
    const ids = [frame.id, wave.id];
    // Vectura-side edits that a reload must not touch.
    frame.color = '#ff00aa'; frame.penId = null; frame.strokeWidth = 1.7;
    frame.params.posX += 12; frame.params.rotation = 15; frame.name = 'My frame';
    wave.hidden = true;
    const posX = frame.params.posX;

    h.write(doc({ layers: [
      { name: 'Frame', paths: [{ points: [[5, 5], [95, 5], [95, 55], [5, 55]], closed: true }] },
      { name: 'Wave', paths: [{ points: [[0, 30], [50, 0], [100, 30]] }] },
    ] }));
    expect(await link.watcher.check()).toBe(true);

    expect(app.engine.layers.map((l) => l.id)).toEqual(ids); // same layers, not replaced
    expect(firstPoint(frame)).toMatchObject({ x: 5, y: 5 });
    expect(wave.sourcePaths[0]).toHaveLength(3);
    expect(frame.color).toBe('#ff00aa');
    expect(frame.strokeWidth).toBe(1.7);
    expect(frame.params.posX).toBe(posX);
    expect(frame.params.rotation).toBe(15);
    expect(frame.name).toBe('My frame');
    expect(wave.hidden).toBe(true);
    expect(frame.paths.length).toBeGreaterThan(0); // regenerated
    expect(window.document.querySelector('.file-link-chip').textContent).toMatch(/Reloaded/);
    FL.unlink(link.id);
  });

  test('a version that does not parse keeps the last good geometry and says why; the next good one recovers', async () => {
    app.engine.layers.length = 0;
    const h = makeHandle('sketch.json', doc());
    const link = await FL.linkFromHandle(h);
    const frame = app.engine.layers[0];
    const before = JSON.stringify(frame.sourcePaths);

    h.write('{ "layers": [ { "paths": [ { "points": [[1, 2], [3, ');
    await link.watcher.check();
    expect(JSON.stringify(frame.sourcePaths)).toBe(before);
    const chip = window.document.querySelector('.file-link-chip');
    expect(chip.dataset.state).toBe('error');
    expect(chip.textContent).toMatch(/Keeping the last good one/);
    expect(chip.textContent).toMatch(/Not valid JSON/);

    h.write(doc({ layers: [{ name: 'Frame', paths: [{ points: [[9, 9], [20, 20]] }] }, { name: 'Wave', paths: [{ points: [[0, 0], [1, 1]] }] }] }));
    await link.watcher.check();
    expect(firstPoint(frame)).toMatchObject({ x: 9, y: 9 });
    expect(window.document.querySelector('.file-link-chip').dataset.state).toBe('watching');
    FL.unlink(link.id);
  });

  test('new groups become new layers at the same offset; dropped groups empty their layer but keep it', async () => {
    app.engine.layers.length = 0;
    const h = makeHandle('sketch.json', doc());
    const link = await FL.linkFromHandle(h);
    const [frame, wave] = app.engine.layers;
    h.write(doc({ layers: [
      { name: 'Frame', paths: [{ points: [[0, 0], [100, 0]] }] },
      { name: 'Extra', paths: [{ points: [[10, 10], [20, 20]] }] },
    ] }));
    await link.watcher.check();
    // "Extra" takes the leftover Wave layer by position; Wave's group is gone from the file name-wise
    expect(app.engine.layers).toHaveLength(2);
    expect(wave.sourcePaths[0][0]).toMatchObject({ x: 10, y: 10 });
    h.write(doc({ layers: [
      { name: 'Frame', paths: [{ points: [[0, 0], [100, 0]] }] },
      { name: 'Extra', paths: [{ points: [[10, 10], [20, 20]] }] },
      { name: 'Third', paths: [{ points: [[30, 30], [40, 40]] }] },
    ] }));
    await link.watcher.check();
    expect(app.engine.layers).toHaveLength(3);
    const third = app.engine.layers[2];
    expect(third.params.posX).toBe(frame.params.posX); // same offset as the first import
    h.write(doc({ layers: [{ name: 'Frame', paths: [{ points: [[0, 0], [100, 0]] }] }] }));
    await link.watcher.check();
    expect(app.engine.layers).toHaveLength(3); // layers kept (with their settings)...
    expect(wave.sourcePaths).toEqual([]); // ...but emptied
    FL.unlink(link.id);
  });

  test('without a file handle the chip says to use Reload, and the link is removed when its layers are all deleted', async () => {
    app.engine.layers.length = 0;
    const text = doc();
    const file = { name: 'manual.json', lastModified: 1, size: text.length, text: async () => text };
    const link = await FL.linkFromHandle(file);
    expect(link.watcher).toBeNull();
    expect(window.document.querySelector('.file-link-chip').textContent).toMatch(/Use Reload/);
    FL.unlink(link.id);

    const h = makeHandle('gone.json', doc());
    const l2 = await FL.linkFromHandle(h);
    app.engine.layers.length = 0;
    h.write(doc({ layers: [{ name: 'Frame', paths: [{ points: [[0, 0], [1, 1]] }] }] }));
    await l2.watcher.check();
    expect(FL.links().find((x) => x.id === l2.id)).toBeUndefined();
  });

  test('only .svg and .json can be linked', async () => {
    const before = FL.links().length;
    const res = await FL.linkFromHandle({ name: 'a.png', lastModified: 1, size: 1, text: async () => 'x' });
    expect(res).toBeNull();
    expect(FL.links()).toHaveLength(before);
  });
});
