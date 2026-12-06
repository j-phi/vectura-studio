/**
 * Param info tooltips (w5): derived info keys, the illustrated hover tooltip, and the split copy table.
 *   (a) a control def with no explicit infoKey gets an info button when the derived '<type>.<id>' key exists
 *   (b) hover tooltip html carries a before/after pair for illustrate:true and none for illustrate:false
 *   (c) the merged INFO table still holds keys moved into src/config/param-info/ (e.g. flowfield.noiseScale)
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('param info tooltips', () => {
  let runtime;
  let window;
  let document;
  let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    app = new window.Vectura.App();
    window.app = app;
  }, 60000);
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('(a) a def without infoKey gets an info button from the derived key', () => {
    const def = window.Vectura.UI.CONTROL_DEFS.conformal.find((d) => d.id === 'airfoilCamber');
    expect(def.infoKey).toBeUndefined();
    expect(window.Vectura.UI.resolveInfoKey('conformal', def)).toBe('conformal.airfoilCamber');
    expect(window.Vectura.UI.infoButtonHtml('conformal', def)).toContain('data-info="conformal.airfoilCamber"');
    // No entry, no button.
    expect(window.Vectura.UI.infoButtonHtml('conformal', { id: 'noSuchParamForInfo', label: 'Nothing', type: 'range' })).toBe('');
    // End to end: the real panel renders the button.
    app.engine.addLayer('conformal');
    const layer = app.engine.getActiveLayer();
    layer.params.mapType = 'joukowski';
    app.ui.buildControls();
    expect(document.querySelector('.info-btn[data-info="conformal.airfoilCamber"]')).toBeTruthy();
  });

  test('(b) hover tooltip shows the pair for illustrate:true and none for illustrate:false', async () => {
    const mk = (key) => {
      const btn = document.createElement('button');
      btn.className = 'info-btn';
      btn.dataset.info = key;
      document.body.appendChild(btn);
      return btn;
    };
    const hover = async (btn) => {
      btn.dispatchEvent(new window.Event('pointerenter', { bubbles: false }));
      await wait(320);
      return document.querySelector('.vectura-tooltip');
    };
    const tip1 = await hover(mk('conformal.airfoilCamber'));
    expect(tip1.innerHTML).toContain('Airfoil Camber');
    expect(tip1.querySelectorAll('.info-tip-fig').length).toBe(2);
    expect(tip1.querySelectorAll('.info-tip-fig svg').length).toBe(2);
    expect(tip1.textContent).toContain('Camber 0.3');
    const tip2 = await hover(mk('global.posX'));
    expect(tip2.innerHTML).toContain('Pos X');
    expect(tip2.querySelector('.info-tip-pair')).toBeNull();
  });

  test('(c) the merged INFO table still holds moved keys', () => {
    const INFO = window.Vectura.UI.Modals.InfoModals.INFO;
    expect(INFO['flowfield.noiseScale']).toBeTruthy();
    expect(INFO['flowfield.noiseScale']).toBe(window.Vectura.PARAM_INFO['flowfield.noiseScale']);
    expect(INFO['global.algorithm']).toBeTruthy();
  });

  test('(d) wavetable falloff blocks render an info button on every control, with real copy', () => {
    app.engine.addLayer('wavetable');
    app.ui.buildControls();
    const INFO = window.Vectura.UI.Modals.InfoModals.INFO;
    const hosts = document.querySelectorAll('#dynamic-controls .algo-falloff-host');
    expect(hosts.length).toBe(2);
    const want = [
      ['edgeFadeMode', 'edgeFade', 'edgeFadeThreshold', 'edgeFadeFeather'],
      ['verticalFadeMode', 'verticalFade', 'verticalFadeThreshold', 'verticalFadeFeather'],
    ];
    hosts.forEach((host, i) => {
      const keys = [...host.querySelectorAll('.info-btn')].map((b) => b.dataset.info).sort();
      expect(keys).toEqual(want[i].map((k) => `wavetable.${k}`).sort());
      keys.forEach((k) => expect(INFO[k] && INFO[k].description).toBeTruthy());
    });
  });

  test('(e) text panel scrub fields carry info buttons backed by real copy', () => {
    app.engine.addLayer('text');
    app.ui.buildControls();
    const INFO = window.Vectura.UI.Modals.InfoModals.INFO;
    const scrubs = [...document.querySelectorAll('#dynamic-controls .vtp-scrub-name')];
    expect(scrubs.length).toBeGreaterThan(20);
    const without = scrubs.filter((n) => !n.querySelector('.info-btn')).map((n) => n.dataset.scrubname);
    expect(without).toEqual([]);
    scrubs.forEach((n) => {
      const key = n.querySelector('.info-btn').dataset.info;
      expect(INFO[key] && INFO[key].description, key).toBeTruthy();
    });
  });

  test('(f) Petal Designer structure and ring controls carry info buttons', () => {
    app.engine.addLayer('petalisDesigner');
    app.ui.buildControls();
    const root = document.querySelector('#dynamic-controls .petal-designer-inline');
    expect(root).toBeTruthy();
    const keys = new Set([...root.querySelectorAll('.info-btn')].map((b) => b.dataset.info));
    ['petalis.innerCount', 'petalis.outerCount', 'petalis.profileTransitionFeather', 'petalis.innerOuterLock', 'petalis.petalScale', 'petalis.edgeWaveFreq']
      .forEach((k) => expect(keys.has(k), k).toBe(true));
  });
});
