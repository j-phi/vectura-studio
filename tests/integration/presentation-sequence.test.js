/*
 * Snapshot sequence (w2-presentation): capture, play with interpolation, stop restores the document exactly,
 * edit the strip, and the optional `presentation` field of a .vectura file (old files open unchanged).
 * Full app stack in JSDOM.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('Snapshot sequence in the app', () => {
  let runtime; let window; let document; let app; let P; let ctl; let layerId; let numKey;

  const docKey = () => JSON.stringify([app.engine.exportState(), window.Vectura.SETTINGS.bgColor]);
  const cards = () => Array.from(document.querySelectorAll('#presentation-strip .pres-card'));
  const names = () => cards().map((c) => c.querySelector('.pres-name').textContent);
  const layer = () => app.engine.layers.find((l) => l.id === layerId);
  const loadPayload = (payload) => app.ui.loadVecturaPayload(JSON.parse(JSON.stringify(payload)), { quiet: true });

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    P = window.Vectura.UI.Presentation;
    ctl = P.init(app);
    await wait(60);
    layerId = app.engine.addLayer('harmonograph');
    // Building the panel for a new layer fills its per-algorithm param cache; settle that first so "before" is what a user would have.
    app.applyState(app.captureState());
    const l = layer();
    numKey = Object.keys(l.params).find((k) => typeof l.params[k] === 'number' && l.params[k] > 1 && !['seed'].includes(k));
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('init exposes the controller and the strip is closed until asked for', () => {
    expect(ctl).toBeTruthy();
    expect(app.presentation).toBe(ctl);
    expect(document.getElementById('presentation-strip').hidden).toBe(true);
    expect(document.getElementById('btn-view-snapshot-sequence')).toBeTruthy();
    expect(document.getElementById('btn-export-sequence')).toBeTruthy();
  });

  test('capture stores whole-document frames and the strip shows them', () => {
    P.show(true);
    expect(document.getElementById('presentation-strip').hidden).toBe(false);
    ctl.capture();
    layer().params[numKey] += 10;
    window.Vectura.SETTINGS.bgColor = '#336699';
    ctl.capture();
    app.applyState(app.captureState()); // settle the panel's own per-algorithm cache after the direct edits above
    expect(ctl.sequence.snapshots).toHaveLength(2);
    expect(names()).toEqual(['Snapshot 1', 'Snapshot 2']);
    const [a, b] = ctl.sequence.snapshots;
    expect(b.state.engine.layers.find((l) => l.id === layerId).params[numKey]).toBeCloseTo(a.state.engine.layers.find((l) => l.id === layerId).params[numKey] + 10);
  });

  test('play interpolates, and when it ends the document is exactly what the user had', async () => {
    ctl.setDuration(ctl.sequence.snapshots[0].id, 1200);
    const before = docKey();
    const clean = app.isDocumentDirty();
    const a = ctl.sequence.snapshots[0].state.engine.layers.find((l) => l.id === layerId).params[numKey];
    const b = a + 10;
    const seen = [];
    expect(ctl.play()).toBe(true);
    expect(document.body.classList.contains('presentation-playing')).toBe(true);
    for (let i = 0; i < 300 && ctl.isPlaying(); i += 1) { seen.push(layer().params[numKey]); await wait(10); }
    expect(ctl.isPlaying()).toBe(false);
    expect(document.body.classList.contains('presentation-playing')).toBe(false);
    expect(seen.some((v) => v > a + 0.01 && v < b - 0.01)).toBe(true);
    expect(docKey()).toBe(before);
    expect(app.isDocumentDirty()).toBe(clean);
  });

  test('stopping a looping playback part-way restores the document exactly', async () => {
    ctl.setLoop(true);
    ctl.setDuration(ctl.sequence.snapshots[0].id, 400);
    const before = docKey();
    ctl.play();
    await wait(120);
    expect(docKey()).not.toBe(before);
    expect(ctl.stop()).toBe(true);
    expect(docKey()).toBe(before);
    expect(ctl.isPlaying()).toBe(false);
  });

  test('saving during playback writes the document the user had, not a frame', async () => {
    const before = docKey();
    const pre = layer().params[numKey];
    ctl.play();
    await wait(80);
    const payload = app.ui.buildVecturaPayload();
    expect(payload.state.engine.layers.find((l) => l.id === layerId).params[numKey]).toBe(pre);
    ctl.stop();
    expect(docKey()).toBe(before);
  });

  test('the strip edits: rename, reorder by drag and by keyboard, delete', () => {
    ctl.setLoop(false);
    const first = cards()[0];
    first.querySelector('.pres-name').dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    const input = first.querySelector('.pres-name-input');
    input.value = 'Intro';
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(names()).toEqual(['Intro', 'Snapshot 2']);

    // Pointer drag needs layout, which JSDOM has none of: the drag itself is checked in the browser run. Here the strip's move path.
    ctl.move(ctl.sequence.snapshots[1].id, 0);
    expect(names()).toEqual(['Snapshot 2', 'Intro']);

    cards()[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
    expect(names()).toEqual(['Intro', 'Snapshot 2']);

    // Touch alternatives: the Move and Rename buttons do what drag and double-click do.
    cards()[0].querySelector('.pres-move-later').click();
    expect(names()).toEqual(['Snapshot 2', 'Intro']);
    cards()[1].querySelector('.pres-move-earlier').click();
    expect(names()).toEqual(['Intro', 'Snapshot 2']);
    expect(cards()[0].querySelector('.pres-move-earlier').disabled).toBe(true);
    cards()[1].querySelector('.pres-rename').click();
    expect(cards()[1].querySelector('.pres-name-input')).toBeTruthy();
    cards()[1].querySelector('.pres-name-input').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(names()).toEqual(['Intro', 'Snapshot 2']);

    cards()[1].querySelector('.pres-del').click();
    expect(names()).toEqual(['Intro']);
    expect(document.getElementById('pres-play').disabled).toBe(true);
    ctl.capture();
    expect(ctl.sequence.snapshots).toHaveLength(2);
  });

  test('export renders every frame through the Animated SVG export and leaves the document as it was', async () => {
    ctl.setLoop(false);
    ctl.setDuration(ctl.sequence.snapshots[0].id, 1000);
    const before = docKey();
    const real = window.Vectura.Download.saveBlob;
    let blob = null;
    window.Vectura.Download.saveBlob = async (b) => { blob = b; return 'downloaded'; };
    try {
      expect(await ctl.exportAnimated()).toBe(true);
    } finally { window.Vectura.Download.saveBlob = real; }
    const svg = await new Promise((resolve) => { const r = new window.FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
    expect(svg).toContain('<svg');
    expect(svg.match(/<g display=/g).length).toBe(8); // 1 s at 8 frames a second
    expect(svg).toContain('repeatCount="indefinite"');
    expect(svg).toContain('#336699'); // page colour of the last frame
    expect(docKey()).toBe(before);
    expect(ctl.isBusy()).toBe(false);
  });

  test('margin, stroke width and precision are applied per frame', async () => {
    const [a, b] = ctl.sequence.snapshots;
    const prev = [a.state.settings.margin, b.state.settings.margin, a.state.settings.precision, b.state.settings.precision, a.state.settings.strokeWidth, b.state.settings.strokeWidth];
    Object.assign(a.state.settings, { margin: 5, precision: 2, strokeWidth: 0.2 });
    Object.assign(b.state.settings, { margin: 25, precision: 4, strokeWidth: 0.8 });
    const seen = [];
    const realSnap = app.ui.getExportSnapshot.bind(app.ui);
    app.ui.getExportSnapshot = (...args) => { const S = window.Vectura.SETTINGS; seen.push([S.margin, S.precision, S.strokeWidth]); return realSnap(...args); };
    const real = window.Vectura.Download.saveBlob;
    window.Vectura.Download.saveBlob = async () => 'downloaded';
    try { await ctl.exportAnimated(); } finally { window.Vectura.Download.saveBlob = real; app.ui.getExportSnapshot = realSnap; }
    expect(seen[0]).toEqual([5, 2, 0.2]);
    expect(seen[seen.length - 1]).toEqual([25, 4, 0.8]);
    [a.state.settings.margin, b.state.settings.margin, a.state.settings.precision, b.state.settings.precision, a.state.settings.strokeWidth, b.state.settings.strokeWidth] = prev;
  });

  test('a sequence over 96 s keeps its true duration and the toast says so', async () => {
    const [a, b] = ctl.sequence.snapshots;
    const old = [a.durationMs, b.durationMs];
    const third = ctl.capture(); // the last card's own duration is not played: 60 + 60 s before it
    a.durationMs = 60000; b.durationMs = 60000;
    ctl.setLoop(false);
    let blob = null;
    const real = window.Vectura.Download.saveBlob;
    window.Vectura.Download.saveBlob = async (x) => { blob = x; return 'downloaded'; };
    try { await ctl.exportAnimated(); } finally { window.Vectura.Download.saveBlob = real; }
    const svg = await new Promise((resolve) => { const r = new window.FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
    const dur = Number(/dur="([\d.]+)s"/.exec(svg)[1]);
    expect(dur).toBeGreaterThan(115); // a 1 fps floor would have played it in 96 s
    expect(document.getElementById('canvas-toast').textContent).toMatch(/one frame every 1\.3 seconds/);
    [a.durationMs, b.durationMs] = old;
    ctl.remove(third.id);
  });

  test('a document replaced during an export is not overwritten, and the UI is locked while it runs', async () => {
    const real = window.Vectura.Download.saveBlob;
    let saves = 0;
    window.Vectura.Download.saveBlob = async () => { saves += 1; return 'downloaded'; };
    const realSnap = app.ui.getExportSnapshot.bind(app.ui);
    let calls = 0; let lockedSeen = false;
    app.ui.getExportSnapshot = (...args) => {
      calls += 1;
      lockedSeen = lockedSeen || document.body.classList.contains('presentation-playing');
      return realSnap(...args);
    };
    let marker;
    try {
      const run = ctl.exportAnimated();
      await wait(0);
      app.engine.layers.find((l) => l.id === layerId).params[numKey] += 123;
      marker = docKey();
      ctl.beforeDocumentReplace();
      const ok = await run;
      expect(ok).toBe(false);
    } finally { window.Vectura.Download.saveBlob = real; app.ui.getExportSnapshot = realSnap; }
    expect(lockedSeen).toBe(true);
    expect(saves).toBe(0);
    expect(docKey()).toBe(marker);
    expect(ctl.isBusy()).toBe(false);
    expect(document.body.classList.contains('presentation-playing')).toBe(false);
    layer().params[numKey] -= 123;
  });

  test('the sequence is saved in an optional field and comes back on open', () => {
    ctl.setEasing('cubic-out');
    ctl.setLoop(true);
    const payload = app.ui.buildVecturaPayload();
    expect(payload.presentation.snapshots).toHaveLength(2);
    expect(payload.presentation.easing).toBe('cubic-out');
    expect(payload.presentation.loop).toBe(true);
    const saved = JSON.parse(JSON.stringify(payload));
    ctl.remove(ctl.sequence.snapshots[0].id);
    ctl.remove(ctl.sequence.snapshots[0].id);
    expect(loadPayload(saved)).toBe(true);
    expect(ctl.sequence.snapshots).toHaveLength(2);
    expect(ctl.sequence.easing).toBe('cubic-out');
    expect(ctl.sequence.loop).toBe(true);
    expect(names()).toEqual(['Intro', 'Snapshot 2']);
  });

  test('an old file with no presentation field opens unchanged and re-saves without one', () => {
    const payload = JSON.parse(JSON.stringify(app.ui.buildVecturaPayload()));
    delete payload.presentation;
    const engineBefore = JSON.stringify(payload.state.engine);
    expect(loadPayload(payload)).toBe(true);
    expect(ctl.sequence.snapshots).toHaveLength(0);
    expect(JSON.stringify(app.engine.exportState())).toBe(engineBefore);
    const resaved = app.ui.buildVecturaPayload();
    expect('presentation' in resaved).toBe(false);
    expect(Object.keys(resaved).sort()).toEqual(['created', 'images', 'state', 'type', 'version']);
  });

  test('a corrupt presentation field is ignored and the document still opens', () => {
    const payload = JSON.parse(JSON.stringify(app.ui.buildVecturaPayload()));
    payload.presentation = { snapshots: [{ id: 'x', state: { engine: 5 } }, 'junk', null] };
    expect(loadPayload(payload)).toBe(true);
    expect(ctl.sequence.snapshots).toHaveLength(0);
  });
});
