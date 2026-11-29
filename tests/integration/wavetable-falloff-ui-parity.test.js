// Parity P3b (layer-effects 4C): wavetable's Edge / Vertical Noise Dampening are shared FalloffBlocks in
// locked mode. Driving the block with real input events must write exactly the params the legacy
// sliders wrote (same keys, same values), and the 1B golden output must still match.
const fs = require('fs');
const path = require('path');
const { buildCases, renderCase, exactHash, loadVecturaRuntime } = require('../helpers/wavetable-dampening-grid');

const golden = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'falloff', 'wavetable-dampening-golden.json'), 'utf8'));
const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const KEYS = ['edgeFade', 'edgeFadeThreshold', 'edgeFadeFeather', 'edgeFadeMode', 'verticalFade', 'verticalFadeThreshold', 'verticalFadeFeather', 'verticalFadeMode'];

describe('wavetable falloff UI parity (P3b)', () => {
  let runtime; let window; let document; let app;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    app.engine.addLayer('wavetable');
    app.ui.renderLayers();
    app.ui.buildControls();
  });
  afterEach(() => { runtime?.cleanup?.(); runtime = null; });

  const layer = () => app.engine.getActiveLayer();
  const blockFor = (kind) => {
    const hosts = document.querySelectorAll('#dynamic-controls .algo-falloff-host');
    return hosts[kind === 'edges' ? 0 : 1];
  };
  const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
  const setSlider = (block, param, v) => {
    const input = block.querySelector(`[data-vx-slider="${param}"] input[type="range"]`);
    input.value = String(v);
    fire(input, 'input');
    fire(input, 'change');
  };
  const drive = (kind, c) => {
    // c: { side, amount, threshold, feather }; 'none' removes the falloff.
    let block = blockFor(kind);
    if (c.side === 'none') {
      block.querySelector('[data-fo-remove]').click();
      return;
    }
    block.querySelector(`[data-set="side"][data-val="${c.side}"]`).click();
    block = blockFor(kind);
    setSlider(block, 'amount', c.amount);
    setSlider(block, 'threshold', c.threshold);
    setSlider(block, 'feather', c.feather);
  };

  test('the block is locked: no mode switcher, no invert, remove is available', () => {
    const block = blockFor('edges');
    expect(block).toBeTruthy();
    expect(block.querySelector('[data-fo-mode]')).toBeNull();
    expect(block.querySelector('[data-fo-invert]')).toBeNull();
    expect(block.querySelector('[data-fo-remove]')).toBeTruthy();
    expect(blockFor('vertical')).toBeTruthy();
    // the legacy per-key rows are gone from the panel
    expect(document.querySelector('#dynamic-controls [data-param="edgeFadeThreshold"]')).toBeNull();
  });

  test('driving the block writes the same keys and values as setting them directly (grid)', () => {
    const grid = [];
    ['left', 'right', 'both'].forEach((side) => [0, 40, 100].forEach((amount) => [0, 30].forEach((threshold) => [0, 50].forEach((feather) => grid.push({ side, amount, threshold, feather })))));
    grid.forEach((c) => {
      app.engine.getActiveLayer().params.edgeFadeMode = 'both';
      app.ui.buildControls();
      const before = JSON.stringify(KEYS.map((k) => layer().params[k]));
      drive('edges', c);
      const expected = { edgeFadeMode: c.side, edgeFade: c.amount, edgeFadeThreshold: c.threshold, edgeFadeFeather: c.feather };
      Object.keys(expected).forEach((k) => expect(layer().params[k]).toBe(expected[k]));
      // vertical keys untouched
      expect(KEYS.filter((k) => k.startsWith('vertical')).map((k) => layer().params[k])).toEqual(JSON.parse(before).slice(4));
    });
  });

  test('vertical block writes verticalFade* and removing it is mode none (numbers kept)', () => {
    drive('vertical', { side: 'top', amount: 60, threshold: 30, feather: 20 });
    expect(['verticalFadeMode', 'verticalFade', 'verticalFadeThreshold', 'verticalFadeFeather'].map((k) => layer().params[k])).toEqual(['top', 60, 30, 20]);
    drive('vertical', { side: 'none' });
    expect(layer().params.verticalFadeMode).toBe('none');
    expect(layer().params.verticalFade).toBe(60);
  });

  test('one undo per gesture restores the previous value', () => {
    drive('edges', { side: 'left', amount: 40, threshold: 10, feather: 0 });
    const before = layer().params.edgeFadeThreshold;
    setSlider(blockFor('edges'), 'threshold', 30);
    expect(layer().params.edgeFadeThreshold).toBe(30);
    app.undo();
    expect(app.engine.getActiveLayer().params.edgeFadeThreshold).toBe(before);
  });

  test('UI-driven params reproduce the 1B golden hashes', () => {
    const wanted = [
      ['edge-left-f40-t30-s50', 'edges', { side: 'left', amount: 40, threshold: 30, feather: 50 }],
      ['edge-both-f100-t30-s0', 'edges', { side: 'both', amount: 100, threshold: 30, feather: 0 }],
      ['vert-top-f40-t30-s50', 'vertical', { side: 'top', amount: 40, threshold: 30, feather: 50 }],
      ['vert-bottom-f100-t0-s0', 'vertical', { side: 'bottom', amount: 100, threshold: 0, feather: 0 }],
    ];
    const cases = Object.fromEntries(buildCases().map((c) => [c.id, c]));
    wanted.forEach(([id, kind, c]) => {
      expect(cases[id]).toBeTruthy();
      app.ui.buildControls();
      drive(kind, c);
      const p = layer().params;
      const picked = {};
      Object.keys(cases[id].params).forEach((k) => { picked[k] = p[k]; });
      expect(picked).toEqual(cases[id].params);
      const paths = renderCase(runtime, picked);
      expect({ paths: paths.length, points: paths.reduce((n, q) => n + q.length, 0), hash: exactHash(paths) }).toEqual(golden[id]);
    });
  });
  test('Threshold and Feather are disabled while the fade Amount is 0', () => {
    let block = blockFor('edges');
    block.querySelector('[data-set="side"][data-val="both"]').click();
    block = blockFor('edges');
    const range = (b, param) => b.querySelector(`[data-vx-slider="${param}"] input[type="range"]`);
    setSlider(block, 'amount', 40);
    expect(range(blockFor('edges'), 'threshold').disabled).toBe(false);
    expect(range(blockFor('edges'), 'feather').disabled).toBe(false);
    setSlider(blockFor('edges'), 'amount', 0);
    block = blockFor('edges');
    expect(range(block, 'threshold').disabled).toBe(true);
    expect(range(block, 'feather').disabled).toBe(true);
    expect(range(block, 'amount').disabled).toBe(false);
    setSlider(block, 'amount', 25);
    expect(range(blockFor('edges'), 'threshold').disabled).toBe(false);
  });
});
