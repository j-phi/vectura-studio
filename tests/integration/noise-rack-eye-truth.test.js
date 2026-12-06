const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const crypto = require('crypto');

// Full-geometry signature: points AND path.meta. The shared pathSignature serializes with
// JSON.stringify, which drops the non-index `meta` property of an array, so a circle path
// (an empty point list whose centre and radius live in meta) contributed nothing to the hash.
// Phylla dots are circles: the old hash then compared only the NUMBER of dots, which a noise
// displacement changes or not depending on the random layer seed (the intermittent failure).
const round = (n) => Math.round(Number(n) * 1e4) / 1e4;
const pathSignature = (paths) => crypto.createHash('sha256').update(JSON.stringify((paths || []).map((path) => ({
  pts: Array.from(path).map((pt) => [round(pt.x), round(pt.y)]),
  meta: path.meta ? JSON.parse(JSON.stringify(path.meta, (_, v) => (typeof v === 'number' ? round(v) : v))) : null,
})))).digest('hex');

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
      const l = await fresh('harmonograph');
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
        Object.assign(layer.params, EFFECT_GATE[algo] || {}, { seed: 4242 }); // pinned: no run-to-run variation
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
