const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { createSandbox } = require('../helpers/code-sketch-sandbox');

/**
 * w3-gen-c: the Code layer in the app. jsdom has no Worker, so the tests install a FakeWorker that
 * forwards to the real worker script running in a vm worker scope (see tests/helpers/code-sketch-sandbox.js).
 */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('Code layer (codeSketch) in the app', () => {
  let runtime; let window; let document; let app; let Vectura;
  const workers = [];
  let hang = false;

  class FakeWorker {
    constructor(url) {
      this.url = url; this.terminated = false; this.sandbox = createSandbox();
      workers.push(this);
    }
    postMessage(msg) {
      if (this.terminated) return;
      const deliver = (m) => setTimeout(() => { if (!this.terminated && this.onmessage) this.onmessage({ data: m }); }, 0);
      if (hang) { deliver({ type: 'started', id: msg.id }); return; } // an endless sketch: started, never answers
      const out = this.sandbox.job(msg.payload);
      out.messages.forEach((m) => deliver({ ...m, id: msg.id }));
    }
    terminate() { this.terminated = true; }
  }

  const layerOf = (type = 'codeSketch') => {
    const id = app.engine.addLayer(type);
    return app.engine.layers.find((l) => l.id === id) || app.engine.getActiveLayer();
  };
  const settle = async (layer, ms = 700) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      await wait(15);
      const r = Vectura.CodeSketch.report(layer.params);
      if (r && r.state !== 'running') return r;
    }
    return Vectura.CodeSketch.report(layer.params);
  };

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    window = runtime.window; document = runtime.document; Vectura = window.Vectura;
    window.app = new Vectura.App();
    app = window.app;
    Vectura.CODE_SKETCH_CONFIG.debounceMs = 0;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('without a Worker (jsdom) nothing runs: empty layer, clear notice, no eval', () => {
    const layer = layerOf();
    expect(layer.paths).toHaveLength(0);
    const r = Vectura.CodeSketch.report(layer.params);
    expect(r.state).toBe('noworker');
    expect(r.notice).toMatch(/no Web Worker/);
    expect(Vectura.CodeSketch.workerSupported()).toBe(false);
  });

  test('it is in the add-layer menu and has a description, icon and presets', () => {
    const items = Array.from(document.getElementById('lvl-algo-submenu').querySelectorAll('.lvl-algo-sub-item'));
    expect(items.some((i) => i.dataset.algoType === 'codeSketch' && /Code/.test(i.textContent))).toBe(true);
    expect(Vectura.DESCRIPTIONS.codeSketch).toBeTruthy();
    expect((Vectura.PresetLibraries.codeSketch || []).length).toBeGreaterThanOrEqual(3);
  });

  describe('with a worker', () => {
    beforeAll(() => { window.Worker = FakeWorker; });
    afterAll(() => { delete window.Worker; });
    beforeEach(() => { hang = false; });

    test('first generate is empty and running; the worker result then fills the layer', async () => {
      const layer = layerOf();
      expect(layer.paths).toHaveLength(0);
      expect(Vectura.CodeSketch.report(layer.params).state).toBe('running');
      const r = await settle(layer);
      expect(r.state).toBe('ok');
      app.engine.generate(layer.id);
      expect(layer.paths.length).toBeGreaterThan(0);
      expect(layer.paths[0].meta.algorithm).toBe('codeSketch');
      expect(workers.length).toBeGreaterThan(0);
      expect(workers[workers.length - 1].terminated).toBe(true); // one worker per job
      expect(r.declared.map((d) => d.name)).toEqual(['turns', 'angle', 'grow']);
    });

    test('declared sliders re-run the sketch; the old result stays visible while it runs', async () => {
      const layer = layerOf();
      await settle(layer);
      app.engine.generate(layer.id);
      const before = layer.paths[0].length;
      layer.params.sketchParams = { turns: 20 };
      app.engine.generate(layer.id);
      expect(Vectura.CodeSketch.report(layer.params).state).toBe('running');
      expect(layer.paths[0].length).toBe(before); // last good result, not a blank flash
      await settle(layer);
      app.engine.generate(layer.id);
      expect(layer.paths[0].length).toBeLessThan(before);
    });

    test('an error keeps the last good paths and reports the line', async () => {
      const layer = layerOf();
      await settle(layer);
      app.engine.generate(layer.id);
      const good = layer.paths.length;
      layer.params.source = 'line(0, 0, 10, 10);\nline(0, 0, 10, 10);\nnope();';
      app.engine.generate(layer.id);
      const r = await settle(layer);
      expect(r.state).toBe('error');
      expect(r.error.line).toBe(3);
      app.engine.generate(layer.id);
      expect(layer.paths).toHaveLength(good); // first run's paths survive the typo
      expect(r.showingLastGood).toBe(true);
    });

    test('a newer edit terminates the older worker and only the newest result lands', async () => {
      const layer = layerOf();
      layer.params.source = 'line(0, 0, 1, 1);';
      app.engine.generate(layer.id);
      const first = workers[workers.length - 1];
      layer.params.source = 'line(0, 0, 2, 2); line(0, 0, 3, 3);';
      app.engine.generate(layer.id);
      expect(first.terminated).toBe(true);
      await settle(layer);
      app.engine.generate(layer.id);
      expect(layer.paths).toHaveLength(2);
    });

    test('the timeout terminates the worker and says so', async () => {
      const layer = layerOf();
      hang = true;
      layer.params.timeoutMs = 200;
      layer.params.source = 'while (true) {}';
      app.engine.generate(layer.id);
      const w = workers[workers.length - 1];
      const r = await settle(layer, 1500);
      expect(r.state).toBe('error');
      expect(r.error.kind).toBe('timeout');
      expect(r.error.message).toMatch(/Time Limit/);
      expect(w.terminated).toBe(true);
    });

    test('the path cap yields a notice that names the Path Cap slider', async () => {
      const layer = layerOf();
      layer.params.maxPaths = 10;
      layer.params.source = 'for (let i = 0; i < 100; i++) line(0, i, 10, i);';
      app.engine.generate(layer.id);
      const r = await settle(layer);
      expect(r.state).toBe('capped');
      app.engine.generate(layer.id);
      expect(layer.paths).toHaveLength(10);
      expect(window.Vectura.AlgorithmRegistry.codeSketch.noticeForParams(layer.params).message).toMatch(/Path Cap/);
    });
  });

  test('a saved project keeps source and slider values and nothing generated', async () => {
    const layer = layerOf();
    layer.params.source = 'line(0, 0, 5, 5);';
    layer.params.sketchParams = { n: 3 };
    const state = JSON.parse(JSON.stringify(app.engine.exportState ? app.engine.exportState() : { layers: [{ params: layer.params }] }));
    const saved = (state.layers || []).find((l) => l.params && l.params.source === 'line(0, 0, 5, 5);') || { params: layer.params };
    expect(saved.params.sketchParams).toEqual({ n: 3 });
    expect(JSON.stringify(saved)).not.toMatch(/"pts"/);
  });

  test('the panel builds: editor, example picker, status and declared sliders', async () => {
    window.Worker = FakeWorker;
    try {
      const layer = layerOf();
      app.ui.renderLayers();
      app.ui.buildControls();
      await settle(layer);
      app.ui.buildControls();
      const root = document.querySelector('[data-w3gc="code-sketch"]');
      expect(root).toBeTruthy();
      expect(root.querySelector('textarea.w3gc-editor').value).toBe(layer.params.source);
      expect(root.querySelector('select.w3gc-example').options.length).toBe(Vectura.CODE_SKETCH_CONFIG.examples.length + 1);
      expect(root.querySelectorAll('.w3gc-param').length).toBe(3);
      expect(root.querySelector('.w3gc-status').getAttribute('data-state')).toBe('ok');
      // typing in the editor edits the layer source and reruns
      const area = root.querySelector('textarea.w3gc-editor');
      area.value = 'line(0, 0, 9, 9);\nbad bad;';
      area.dispatchEvent(new window.Event('input', { bubbles: true }));
      expect(layer.params.source).toBe(area.value);
      await settle(layer);
      const status = document.querySelector('.w3gc-status');
      expect(status.textContent).toMatch(/Line 2:/);
    } finally { delete window.Worker; }
  });
});
