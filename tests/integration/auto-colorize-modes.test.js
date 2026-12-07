const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('auto-colorize: modes, scope, and pen-list independence', () => {
  let runtime, window, ui, engine, S;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window } = runtime);
    window.app = new window.Vectura.App();
    ui = window.app.ui;
    engine = window.app.engine;
    S = window.Vectura.SETTINGS;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const resetDoc = (penCount = 3, layerCount = 4) => {
    S.pens = Array.from({ length: penCount }, (_, i) => ({ id: `t${i + 1}`, name: `T${i + 1}`, color: `#00000${i}`, width: 0.3 + i / 10 }));
    engine.layers.length = 0;
    for (let i = 0; i < layerCount; i++) engine.addLayer({ type: 'harmonograph' });
    engine.layers.forEach((l) => { l.penId = 't1'; l.color = '#000000'; });
    delete S.autoColorization;
    return ui.getAutoColorizationConfig();
  };
  const penIds = () => engine.layers.map((l) => l.penId);

  test('None (First Pen) assigns every in-scope layer the first pen, even with penOffset/stride params set', () => {
    const cfg = resetDoc();
    engine.layers.forEach((l, i) => { l.penId = `t${(i % 3) + 1}`; });
    cfg.mode = 'none';
    ui.applyAutoColorization({ force: true, source: 'manual' });
    expect(new Set(penIds())).toEqual(new Set(['t1']));
    expect(engine.layers.every((l) => l.color === '#000000')).toBe(true);
  });

  test('None mode honours Pen Offset (offset picks which pen is "first")', () => {
    const cfg = resetDoc();
    cfg.mode = 'none';
    cfg.params.penOffset = 1;
    ui.applyAutoColorization({ force: true, source: 'manual' });
    expect(new Set(penIds())).toEqual(new Set(['t2']));
  });

  test('None mode with continuous on stays first-pen across regen-triggered re-applies', () => {
    const cfg = resetDoc();
    cfg.mode = 'none';
    cfg.enabled = true;
    ui.applyAutoColorization({ force: true });
    ui.applyAutoColorization({ commit: false });
    expect(new Set(penIds())).toEqual(new Set(['t1']));
  });

  test('adding a pen with continuous OFF does not recolor any layer', () => {
    const cfg = resetDoc();
    cfg.enabled = false;
    cfg.mode = 'order';
    const before = engine.layers.map((l) => [l.penId, l.color, l.strokeWidth]);
    ui.addPen();
    ui.addPen();
    expect(engine.layers.map((l) => [l.penId, l.color, l.strokeWidth])).toEqual(before);
  });

  test('adding a pen with continuous ON recolors per the selected mode', () => {
    const cfg = resetDoc(2, 4);
    cfg.enabled = true;
    cfg.mode = 'order';
    ui.applyAutoColorization({ force: true });
    expect(penIds()).toEqual(['t1', 't2', 't1', 't2']);
    ui.addPen();
    expect(penIds().slice(0, 3)).toEqual(['t1', 't2', S.pens[2].id]);
    cfg.mode = 'none';
    ui.applyAutoColorization({ force: true });
    ui.addPen();
    expect(new Set(penIds())).toEqual(new Set(['t1']));
  });

  test('order / reverse / algorithm / random / size / angle / spiral / concentric / horizontal / vertical produce valid pens', () => {
    ['order', 'reverse', 'algorithm', 'random', 'size', 'angle', 'spiral', 'concentric', 'horizontal', 'vertical'].forEach((mode) => {
      const cfg = resetDoc(3, 5);
      cfg.mode = mode;
      ui.applyAutoColorization({ force: true, source: 'manual' });
      engine.layers.forEach((l) => expect(S.pens.some((p) => p.id === l.penId)).toBe(true));
      if (mode === 'reverse') expect(penIds()).toEqual(['t3', 't2', 't1', 't3', 't2']);
      if (mode === 'order') expect(penIds()).toEqual(['t1', 't2', 't3', 't1', 't2']);
      if (mode === 'algorithm') expect(new Set(penIds()).size).toBe(1);
    });
  });

  test('scope active only recolors the active layer; scope all recolors all', () => {
    const cfg = resetDoc(3, 4);
    cfg.mode = 'reverse';
    cfg.scope = 'active';
    engine.activeLayerId = engine.layers[2].id;
    ui.applyAutoColorization({ force: true, source: 'manual' });
    expect(engine.layers.filter((l) => l.penId !== 't1').map((l) => l.id)).toEqual([engine.layers[2].id]);
    cfg.scope = 'all';
    ui.applyAutoColorization({ force: true, source: 'manual' });
    expect(penIds()).toEqual(['t3', 't2', 't1', 't3']);
  });

  test('Apply button (click) applies even with continuous off', () => {
    const cfg = resetDoc(3, 3);
    cfg.mode = 'order';
    ui.initAutoColorizationPanel();
    window.document.getElementById('auto-colorization-apply').click();
    expect(penIds()).toEqual(['t1', 't2', 't3']);
    expect(cfg.enabled).toBe(false);
  });

  test('UI: choosing None in the dropdown with continuous on makes all layers first pen', () => {
    const cfg = resetDoc(3, 4);
    cfg.enabled = true;
    cfg.mode = 'order';
    ui.initAutoColorizationPanel();
    ui.applyAutoColorization({ force: true });
    expect(new Set(penIds()).size).toBeGreaterThan(1);
    const sel = window.document.getElementById('auto-colorization-mode');
    sel.value = 'none';
    sel.onchange();
    expect(new Set(penIds())).toEqual(new Set(['t1']));
  });

  test('controls edit the LIVE config after undo/open replaces SETTINGS.autoColorization (no stale reference)', () => {
    const cfg = resetDoc(3, 4);
    ui.initAutoColorizationPanel();
    // Simulate applyState/undo: the settings object is swapped for a restored clone.
    S.autoColorization = JSON.parse(JSON.stringify({ ...cfg, enabled: true, mode: 'order' }));
    ui.syncAutoColorizationPanel();
    const toggle = window.document.getElementById('auto-colorization-enabled');
    const sel = window.document.getElementById('auto-colorization-mode');
    expect(toggle.checked).toBe(true);
    expect(sel.value).toBe('order');
    sel.value = 'none';
    sel.onchange();
    expect(S.autoColorization.mode).toBe('none');
    expect(new Set(penIds())).toEqual(new Set(['t1']));
    toggle.checked = false;
    toggle.onchange();
    expect(S.autoColorization.enabled).toBe(false);
  });

  test('controls still edit the live config when replaced WITHOUT a sync call', () => {
    const cfg = resetDoc(3, 4);
    ui.initAutoColorizationPanel();
    S.autoColorization = JSON.parse(JSON.stringify({ ...cfg, enabled: true, mode: 'order' }));
    const toggle = window.document.getElementById('auto-colorization-enabled');
    toggle.checked = false;
    toggle.onchange();
    expect(S.autoColorization.enabled).toBe(false);
    const before = penIds();
    ui.addPen();
    expect(penIds()).toEqual(before);
  });
});
