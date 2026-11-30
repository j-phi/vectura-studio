/**
 * F12: the preset trigger must read the preset's own name right after it is applied
 * (and "Default" on a new layer), never "Custom". The gallery compares the layer to
 * the preset; layers normalize their noise stacks (ensure*Noises adds keys), so the
 * compare must be insensitive to normalization-only keys.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('preset trigger label after apply', () => {
  let runtime; let win; let app; let engine; let doc;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    await wait(50);
    app = win.app; engine = app.engine;
  });
  afterEach(() => runtime.cleanup());

  const label = () => doc.querySelector('.hg-preset-trigger-label')?.textContent;
  const libs = () => win.Vectura.PresetLibraries || {};

  // One test per algorithm that mounts the preset gallery (3D scenes and text have their own UI).
  const TYPES = ['attractor', 'boids', 'flowfield', 'grid', 'halftone', 'harmonograph', 'hyphae', 'imageWeave', 'lissajous', 'pendula',
    'petalisDesigner', 'rainfall', 'rings', 'shapePack', 'spiral', 'spirograph', 'svgDistort', 'phylla', 'topo', 'wavetable', 'terrain', 'rasterPlane', 'pattern', 'squiggleSpiral', 'waveInterference'];
  it.each(TYPES)('%s: a new layer and every preset show their own name, never Custom', (type) => {
    const lib = (libs()[type] || []).filter((p) => p && p.id && p.id !== 'custom');
    if (!lib.length) return;
    const id = engine.addLayer(type);
    engine.activeLayerId = id;
    app.ui.buildControls();
    const bad = [];
    const defId = win.Vectura.ALGO_DEFAULTS[type]?.preset;
    const def = lib.find((p) => p.id === defId);
    if (def && label() !== def.name) bad.push(`new layer: "${label()}" != "${def.name}"`);
    lib.forEach((p) => {
      app.ui._applyActivePreset(p.id);
      if (label() !== p.name) bad.push(`${p.id}: "${label()}" != "${p.name}"`);
    });
    engine.removeLayer(id);
    expect(bad).toEqual([]);
  }, 600000);
});
