/**
 * Layer Effects x preset corpus (layer-effects W5/5C, plan P4).
 *
 * For a bundled preset: a layer of the preset's type gets Ripple + Mirror + Noise displace
 * (through the real EffectsCommands), then
 *   1. applying the preset keeps the effects (the preset owns the figure, not the effects);
 *   2. saving the layer as a user preset writes a doc with no `effects` key anywhere;
 *   3. switching the algorithm keeps the effects;
 *   4. save + reopen the project gives deep-equal effects and the same exported SVG.
 *
 * Default: the first preset of every system (fast sample). PRESET_CORPUS_RT=all sweeps every
 * bundled preset (run it when touching effects, presets or import/export):
 *   PRESET_CORPUS_RT=all npm run test:vitest -- run tests/integration/effects-preset-corpus.test.js
 * Scene3D families are out of scope: effects on scene3d are a documented non-goal (plan D7).
 */
const { bootPresetCorpusApp, presetIdsFor, EMPTY_BY_DESIGN } = require('../helpers/preset-corpus');

const SCENE3D_FAMILY = new Set(['scene3d', 'object3d', 'sceneGround3d', 'sceneLight3d', 'booleanGroup3d']);
const ALL = process.env.PRESET_CORPUS_RT === 'all';
const clone = (v) => JSON.parse(JSON.stringify(v));

const allIds = presetIdsFor(['attractor', 'boids', 'flowfield', 'grid', 'halftone', 'harmonograph', 'hyphae',
  'imageWeave', 'lissajous', 'pendula', 'petalisDesigner', 'polyhedron', 'rainfall', 'rasterPlane', 'rings',
  'shapePack', 'spiral', 'spiralizer', 'spirograph', 'svgDistort', 'terrain', 'text', 'topoform', 'phylla',
  'topo', 'wavetable']);

describe(`Layer Effects x preset corpus (${ALL ? 'every bundled preset' : 'first preset per system'})`, () => {
  let ctx; let V; let ids;
  beforeAll(async () => {
    ctx = await bootPresetCorpusApp();
    V = ctx.window.Vectura;
    const seen = new Set();
    ids = allIds.filter((id) => {
      const p = V.PRESETS.find((x) => x.id === id);
      if (!p || SCENE3D_FAMILY.has(p.preset_system)) return false;
      if (ALL) return true;
      if (seen.has(p.preset_system)) return false;
      seen.add(p.preset_system);
      return true;
    });
  }, 60000);
  afterAll(() => { ctx?.cleanup(); });

  const layerOf = (id) => ctx.app.engine.layers.find((l) => l.id === id);
  const fxState = (layer) => clone({ effects: layer.effects, on: layer.effectsEnabled });
  const finite = (layer) => layer.paths.every((p) => (Array.isArray(p) ? p : []).every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)));

  test('the sample is non-trivial and skips only the Scene3D family', () => {
    expect(ids.length).toBeGreaterThanOrEqual(ALL ? 100 : 20);
    expect(ids.some((id) => V.PRESETS.find((p) => p.id === id).preset_system === 'petalisDesigner')).toBe(true);
  });

  test('every id of the sample', async () => {
    const failures = [];
    const ran = { saved: 0, switched: 0, reopened: 0 };
    for (const presetId of ids) {
      const preset = V.PRESETS.find((p) => p.id === presetId);
      const type = preset.preset_system;
      try {
        ctx.reset();
        ctx.window.localStorage.clear();
        const { app } = ctx;
        const id = app.engine.addLayer(type);
        app.engine.activeLayerId = id;
        app.ui.buildControls();
        ['ripple', 'mirror', 'noise'].forEach((t) => app.ui.effects.run('add', { type: t, ownerIds: [id], focus: false }));
        const before = fxState(layerOf(id));
        if (before.effects.length !== 3) throw new Error(`attached ${before.effects.length} effects, expected 3`);

        // 1. apply the preset: effects kept, still drawn.
        app.ui._applyActivePreset(presetId);
        let layer = layerOf(id);
        if (layer.params.preset !== presetId) throw new Error('preset did not land');
        if (JSON.stringify(fxState(layer)) !== JSON.stringify(before)) throw new Error('apply preset changed the effects');
        if (!finite(layer)) throw new Error('non-finite geometry after apply');
        if (!EMPTY_BY_DESIGN.has(type) && !(layer.paths.length > 0)) throw new Error('layer drew nothing after apply');

        // 2. save as a preset: the document has no effects key.
        const pip = ctx.window.document.querySelector('.hg-preset-save-pip');
        const numKey = Object.keys(layer.params).find((k) => typeof layer.params[k] === 'number' && !['posX', 'posY', 'seed', 'rotation', 'scaleX', 'scaleY'].includes(k));
        if (pip && numKey) {
          layer.params[numKey] += 1;
          app.regen();
          pip.click();
          const name = ctx.window.document.getElementById('preset-save-name');
          if (name) {
            name.value = `Corpus ${presetId}`;
            ctx.window.document.querySelector('.preset-save-confirm').click();
            const saved = JSON.parse(ctx.window.localStorage.getItem(`vectura.user_presets.${type}`) || '[]');
            if (!saved.length) throw new Error('save as preset wrote nothing');
            const text = JSON.stringify(saved);
            ran.saved += 1;
            if (/"effects"|"effectsEnabled"|"effectsCollapsed"/.test(text)) throw new Error('saved preset carries an effects key');
          }
        }
        layer = layerOf(id);
        if (JSON.stringify(fxState(layer)) !== JSON.stringify(before)) throw new Error('saving a preset changed the effects');

        // 3. switch the algorithm: effects kept.
        const select = ctx.window.document.getElementById('generator-module');
        const next = type === 'lissajous' ? 'spirograph' : 'lissajous';
        select.value = next;
        select.onchange({ target: select });
        layer = layerOf(id);
        if (layer.type !== next) throw new Error(`algorithm did not switch (${layer.type})`);
        if (JSON.stringify(fxState(layer)) !== JSON.stringify(before)) throw new Error('switching algorithm changed the effects');
        if (!(layer.paths.length > 0) || !finite(layer)) throw new Error('no finite geometry after the switch');
        ran.switched += 1;

        // 4. export / import: deep-equal effects, identical SVG.
        const first = await ctx.exportSvg();
        await ctx.openProject(await ctx.saveProject());
        layer = layerOf(id);
        if (!layer) throw new Error('layer lost on reopen');
        if (JSON.stringify(fxState(layer)) !== JSON.stringify(before)) throw new Error('effects not deep-equal after save + reopen');
        const second = await ctx.exportSvg();
        ran.reopened += 1;
        if (second.svg !== first.svg) throw new Error('exported SVG changed after save + reopen');
        if (ctx.errors.length) throw new Error(`console.error: ${ctx.errors[0].slice(0, 160)}`);
      } catch (err) {
        failures.push(`${presetId}: ${err.message}`);
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
    // Not vacuous: each step really ran for (nearly) every preset.
    console.log(`effects corpus: ${ids.length} presets`, JSON.stringify(ran));
    expect(ran.switched).toBe(ids.length);
    expect(ran.reopened).toBe(ids.length);
    expect(ran.saved).toBeGreaterThanOrEqual(Math.floor(ids.length / 2));
  }, 1800000);
});
