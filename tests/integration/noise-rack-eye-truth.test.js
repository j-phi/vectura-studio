const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { pathSignature } = require('../helpers/path-signature');

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

// Invariant: what the Noise Rack panel shows (eye state + values) is exactly what the engine renders.
// Opening the panel must never change the output, an open eye must mean the noise is applied, and
// hide+show must round-trip to the identical output.
// Params that gate whether an enabled noise row has any visible effect (Phylla's Noise Influence defaults to 0).
const EFFECT_GATE = { phylla: { noiseInf: 4 } };
const ALGOS = ['rainfall', 'wavetable', 'flowfield', 'rings', 'topo', 'spiral', 'grid', 'phylla', 'rasterPlane', 'terrain'];

describe('noise rack eye tells the truth (every noise algorithm, every entry path)', () => {
  let runtime; let app; let engine; let doc; let win;
  const sig = (l) => pathSignature(l.paths);
  const regen = async () => { app.regen(); await wait(); };
  const eye = (label) => doc.querySelector(`#left-panel-content button[aria-label="${label} noise 1"]`);
  const click = async (label) => { eye(label).click(); await wait(); };

  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    await wait();
    app = win.app; engine = app.engine;
  });
  afterEach(() => runtime.cleanup());

  const fresh = async (algo) => {
    const id = engine.addLayer(algo);
    engine.activeLayerId = id;
    await regen();
    return engine.getLayerById(id);
  };

  // Entry paths that put a layer in front of the panel. Each returns the layer to inspect.
  const ENTRIES = {
    'fresh layer': async (algo) => fresh(algo),
    'switch algorithm of an existing layer': async (algo) => {
      const l = await fresh('lissajous');
      app.ui.buildControls();
      const sel = doc.getElementById('generator-module');
      sel.value = algo;
      sel.dispatchEvent(new win.Event('change', { bubbles: true }));
      await wait();
      return engine.getLayerById(l.id);
    },
    'apply the factory preset': async (algo) => {
      const l = await fresh(algo);
      app.ui.buildControls();
      app.ui._applyActivePreset(`${algo}-default`);
      await wait();
      return engine.getLayerById(l.id);
    },
    'legacy document with an empty noise list': async (algo) => {
      const l = await fresh(algo);
      l.params.noises = [];
      await regen();
      return l;
    },
  };

  ALGOS.forEach((algo) => {
    Object.entries(ENTRIES).forEach(([entry, make]) => {
      it(`${algo} via ${entry}: opening the panel does not change output; eye matches render`, async () => {
        const layer = await make(algo);
        expect(layer.type).toBe(algo);
        Object.assign(layer.params, EFFECT_GATE[algo] || {});
        await regen();
        const initial = sig(layer);
        app.ui.renderLayers(); app.ui.buildControls();
        await regen();
        expect(sig(layer)).toBe(initial); // opening the panel changes nothing
        const open = !!eye('Disable');
        const closed = !!eye('Enable');
        if (!open && !closed) return; // no stack rendered for this algorithm
        if (open) {
          const n = layer.params.noises[0];
          await click('Disable');
          const hidden = sig(layer);
          if (n.amplitude) expect(hidden).not.toBe(initial); // open eye => noise really applied
          await click('Enable');
          expect(sig(layer)).toBe(initial); // hide + show round-trips
        } else {
          const n = layer.params.noises[0];
          await click('Enable');
          if (n.amplitude && n.type !== 'imageSource') expect(sig(layer)).not.toBe(initial); // a closed eye really is "not applied"
          await click('Disable');
          expect(sig(layer)).toBe(initial);
        }
      }, 20000);
    });
  });
});
