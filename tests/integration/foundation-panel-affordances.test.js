const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

/*
 * Wave 1 foundation: four generic control-panel affordances.
 *   1. Seed-relevance notice (dice greyed + one line when the seed cannot matter)
 *   2. Live / Generate switch for heavy algorithms
 *   3. Per-control reset arrows + lock-aware "Reset to Defaults" (reset algorithm)
 *   4. Draft-then-refine status chip
 */
describe('Foundation panel affordances', () => {
  let runtime, window, document, app;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    window.Vectura.LiveGate.reset();
    window.Vectura.UI.PreviewStatus.reset();
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const addAndBuild = (type) => {
    app.engine.addLayer(type);
    app.ui.renderLayers();
    app.ui.buildControls();
    return app.engine.getActiveLayer();
  };

  describe('1. seed-relevance notice', () => {
    test('an exact-math algorithm greys the dice and says why', () => {
      addAndBuild('spirograph');
      const dice = document.getElementById('btn-rand-seed');
      expect(dice.disabled).toBe(true);
      expect(dice.getAttribute('aria-disabled')).toBe('true');
      const note = document.querySelector('#seed-controls .seed-inert-info');
      expect(note).toBeTruthy();
      expect(note.textContent).toContain('This result is exact math, so the seed has no effect.');
    });

    test('an algorithm that uses the seed keeps the dice live and shows no notice', () => {
      addAndBuild('flowfield');
      expect(document.getElementById('btn-rand-seed').disabled).toBe(false);
      expect(document.querySelector('#seed-controls .seed-inert-info')).toBeNull();
    });

    test('the notice is re-evaluated when a setting changes', () => {
      const layer = addAndBuild('harmonograph');
      // harmonograph hides its seed row entirely, so drive the evaluator the regen path calls
      const SR = window.Vectura.SeedRelevance;
      layer.params.gapRandomness = 0;
      expect(SR.evaluate(layer.type, layer.params).affects).toBe(false);
      layer.params.gapRandomness = 0.4;
      expect(SR.evaluate(layer.type, layer.params).affects).toBe(true);
    });

    test('regen refreshes the seed row for the active layer', () => {
      const layer = addAndBuild('spirograph');
      const spy = vi.spyOn(app.ui, 'updateSeedReach');
      app.regen();
      expect(spy).toHaveBeenCalledWith(layer);
    });
  });

  describe('2. Live / Generate', () => {
    const gate = () => document.querySelector('.live-gate');
    const sw = () => document.querySelector('.live-gate-switch');
    const genBtn = () => document.querySelector('.live-gate-generate');

    test('only heavy algorithms get the switch; it starts Live', () => {
      addAndBuild('spiral');
      expect(gate()).toBeNull();
      addAndBuild('flowfield');
      expect(gate()).toBeTruthy();
      expect(sw().getAttribute('aria-checked')).toBe('true');
      expect(genBtn().hidden).toBe(true);
    });

    test('Live off queues edits; Generate (button) runs exactly one regeneration', () => {
      const layer = addAndBuild('flowfield');
      app.regen();
      expect(layer.paths.length).toBeGreaterThan(0);
      sw().click();
      expect(sw().getAttribute('aria-checked')).toBe('false');
      const gen = vi.spyOn(app.engine, 'generate');
      layer.params.density = (layer.params.density || 1) + 1;
      app.regen();
      app.regen();
      expect(gen).not.toHaveBeenCalled();
      expect(document.querySelector('.live-gate-pending').hidden).toBe(false);
      expect(genBtn().disabled).toBe(false);
      genBtn().click();
      expect(gen).toHaveBeenCalledTimes(1);
      expect(document.querySelector('.live-gate-pending').hidden).toBe(true);
    });

    test('G outside a text field generates; G in a text field does not', () => {
      const layer = addAndBuild('flowfield');
      app.regen();
      sw().click();
      layer.params.density = (layer.params.density || 1) + 1;
      app.regen();
      const gen = vi.spyOn(app.engine, 'generate');
      const input = document.getElementById('inp-seed');
      input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'g', bubbles: true }));
      expect(gen).not.toHaveBeenCalled();
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'g', bubbles: true }));
      expect(gen).toHaveBeenCalledTimes(1);
    });

    test('turning Live back on flushes pending edits once', () => {
      const layer = addAndBuild('flowfield');
      app.regen();
      sw().click();
      layer.params.density = (layer.params.density || 1) + 1;
      app.regen();
      const gen = vi.spyOn(app.engine, 'generate');
      sw().click();
      expect(gen).toHaveBeenCalledTimes(1);
    });

    test('a heavy layer with no geometry yet is never held', () => {
      const layer = addAndBuild('flowfield');
      layer.paths = [];
      window.Vectura.LiveGate.setLive(app, layer, false);
      const gen = vi.spyOn(app.engine, 'generate');
      app.regen();
      expect(gen).toHaveBeenCalled();
    });

    test('regen({ force: true }) bypasses the gate', () => {
      const layer = addAndBuild('flowfield');
      app.regen();
      window.Vectura.LiveGate.setLive(app, layer, false);
      const gen = vi.spyOn(app.engine, 'generate');
      app.regen({ force: true });
      expect(gen).toHaveBeenCalledTimes(1);
    });

    test('an edit held by Live off is still recorded for undo', () => {
      const layer = addAndBuild('flowfield');
      app.regen();
      window.Vectura.LiveGate.setLive(app, layer, false);
      const gen = vi.spyOn(app.engine, 'generate');
      const hist = vi.spyOn(app, 'pushHistory');
      app.regen({ pushHistory: true });
      expect(gen).not.toHaveBeenCalled();
      expect(hist).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. reset arrows and Reset algorithm', () => {
    const rowFor = (label) => {
      for (const el of document.querySelectorAll('.control-label')) {
        if (el.textContent.trim().startsWith(label)) return el.closest('div');
      }
      return null;
    };

    test('arrow appears only when the value differs, and restores it in one undo step', () => {
      const layer = addAndBuild('rasterPlane');
      const factory = window.Vectura.factoryParams('rasterPlane');
      expect(rowFor('Amplitude').querySelector('.control-modified')).toBeNull();
      layer.params.amplitude = factory.amplitude + 25;
      app.ui.buildControls();
      const arrow = rowFor('Amplitude').querySelector('.control-modified');
      expect(arrow).toBeTruthy();
      expect(arrow.getAttribute('aria-label')).toMatch(/^Reset Amplitude/);
      const hist = vi.spyOn(app, 'pushHistory');
      arrow.dispatchEvent(new window.Event('click', { bubbles: true }));
      expect(layer.params.amplitude).toBe(factory.amplitude);
      expect(hist).toHaveBeenCalledTimes(1);
    });

    test('Reset algorithm restores everything except locked controls', () => {
      const layer = addAndBuild('rasterPlane');
      const factory = window.Vectura.factoryParams('rasterPlane');
      layer.params.amplitude = factory.amplitude + 25;
      layer.params.paramLocks = { amplitude: true };
      const other = Object.keys(factory).find((k) => typeof factory[k] === 'number' && k !== 'amplitude' && !['seed', 'posX', 'posY', 'scaleX', 'scaleY', 'rotation'].includes(k));
      layer.params[other] = factory[other] + 3;
      app.ui.buildControls();
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Reset to Defaults');
      expect(btn.title).toMatch(/Reset algorithm/);
      btn.click();
      expect(layer.params.amplitude).toBe(factory.amplitude + 25);
      expect(layer.params[other]).toBe(factory[other]);
    });
  });

  describe('4. draft-then-refine chip', () => {
    const chip = () => document.getElementById('preview-status-chip');

    test('Draft preview, then a percentage, then Ready', () => {
      const S = window.Vectura.UI.PreviewStatus;
      S.draft('k');
      expect(chip().hidden).toBe(false);
      expect(chip().textContent).toBe('Draft preview');
      S.progress('k', 0.5);
      expect(chip().textContent).toBe('Refining 50%');
      expect(chip().dataset.phase).toBe('refining');
      S.ready('k');
      expect(chip().textContent).toBe('Ready');
      expect(chip().dataset.phase).toBe('ready');
    });

    test('the Scene3D bake hooks in the engine drive the chip', () => {
      const S = window.Vectura.UI.PreviewStatus;
      app.engine._previewStatus('refine', { id: 'g1' });
      expect(S.state().phase).toBe('refining');
      app.engine._previewStatus('ready', { id: 'g1' });
      expect(S.state().phase).toBe('ready');
    });

    test('a draft-tier layer shows the chip after regen and a full pass settles it', () => {
      const layer = addAndBuild('flowfield');
      layer._pathsFromDraft = true;
      window.Vectura.UI.PreviewStatus.syncLayer(app.engine, layer);
      expect(chip().textContent).toBe('Draft preview');
      layer._pathsFromDraft = false;
      window.Vectura.UI.PreviewStatus.syncLayer(app.engine, layer);
      expect(chip().textContent).toBe('Ready');
    });
  });
});
