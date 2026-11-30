/**
 * Command palette app sources (wave 1, palette lane): algorithms, presets, panels and
 * context-aware layer commands, driven by a fake app so the contract is explicit.
 */
const { loadUIComponent } = require('../helpers/load-ui-component');

const PANEL_HTML = `
<button id="btn-pane-toggle-left" aria-expanded="true" aria-label="Toggle left pane"></button>
<button id="btn-pane-toggle-right" aria-expanded="false" aria-label="Toggle right pane"></button>
<div id="left-tabs"><button role="tab" data-fx-tab="algorithm">Flowfield</button><button role="tab" data-fx-tab="effects" aria-disabled="true" title="Pick a layer first">Effects <span data-fx-count>(2)</span></button></div>
<div id="left-section-algorithm" class="left-panel-section"><button id="left-section-algorithm-header" class="left-panel-section-header" aria-expanded="false"><span id="left-section-primary-title" class="left-panel-section-title">Algorithm</span></button></div>
<div id="left-section-paint-bucket" class="left-panel-section is-hidden"><button id="left-section-paint-bucket-header" class="left-panel-section-header" aria-expanded="true"><span class="left-panel-section-title">Paint Bucket</span></button></div>
<select id="generator-module"><option value="flowfield">Flowfield</option><option value="spiral">Spiral</option><option value="wavetable">Wavetable</option></select>`;

describe('CommandSources', () => {
  let rt; let S; let win;
  beforeEach(() => {
    rt = loadUIComponent(['src/ui/shell/command-registry', 'src/ui/shell/command-sources'], { html: `<!doctype html><html><body>${PANEL_HTML}</body></html>` });
    win = rt.window; S = win.Vectura.UI.CommandSources;
    win.Vectura.UI.utils = { getDrawableAlgorithmOptions: () => [{ type: 'flowfield', label: 'Flowfield' }, { type: 'spiral', label: 'Spiral' }, { type: 'wavetable', label: 'Wavetable' }] };
  });
  afterEach(() => rt.cleanup());

  const fakeApp = (layer, extra = {}) => {
    const calls = [];
    const engine = {
      layers: layer ? [layer] : [],
      getActiveLayer: () => layer || null,
      addLayer: (t) => { calls.push(['addLayer', t]); return 'new-1'; },
    };
    const ui = {
      getLayerById: () => ({ id: 'new-1', type: 'x' }),
      rememberDrawableLayerType: () => calls.push(['remember']),
      isModifierLayer: () => false,
      renderLayers: () => calls.push(['renderLayers']),
      buildControls: () => calls.push(['buildControls']),
      _applyActivePreset: (id) => calls.push(['preset', id]),
      ...extra.ui,
    };
    const app = { engine, ui, pushHistory: () => calls.push(['history']), render: () => calls.push(['render']), renderer: { setSelection: (ids) => calls.push(['select', ids]) } };
    return { app, ui, calls };
  };
  const ctxFor = (a) => ({ app: a.app, ui: a.ui, doc: rt.document });
  const ids = (cmds) => cmds.map((c) => c.id);

  test('algorithm source offers New layer for every algorithm and runs addLayer with history + selection', () => {
    const a = fakeApp(null);
    const cmds = S.algorithmSource(ctxFor(a));
    expect(cmds.map((c) => c.label)).toEqual(['New layer: Flowfield', 'New layer: Spiral', 'New layer: Wavetable']);
    expect(cmds.every((c) => c.group === 'Algorithms')).toBe(true);
    cmds[1].run();
    expect(a.calls[0]).toEqual(['history']);
    expect(a.calls).toContainEqual(['addLayer', 'spiral']);
    expect(a.calls).toContainEqual(['select', ['new-1']]);
    expect(a.calls.map((c) => c[0])).toContain('render');
  });

  test('switch-algorithm commands appear only for a switchable active layer and skip its own type', () => {
    expect(ids(S.algorithmSource(ctxFor(fakeApp(null)))).some((i) => i.startsWith('algo:switch:'))).toBe(false);
    const layer = { id: 'l1', type: 'flowfield', name: 'Waves', params: {} };
    const cmds = S.algorithmSource(ctxFor(fakeApp(layer)));
    const sw = cmds.filter((c) => c.id.startsWith('algo:switch:'));
    expect(sw.map((c) => c.label)).toEqual(['Switch layer to: Spiral', 'Switch layer to: Wavetable']);
    const select = rt.document.getElementById('generator-module');
    let changed = 0; select.addEventListener('change', () => { changed += 1; });
    sw[0].run();
    expect(select.value).toBe('spiral');
    expect(changed).toBe(1);
  });

  test('groups and scene leaves are never switch targets', () => {
    const group = { id: 'g', type: 'group', isGroup: true, name: 'G', params: {} };
    expect(ids(S.algorithmSource(ctxFor(fakeApp(group)))).some((i) => i.startsWith('algo:switch:'))).toBe(false);
  });

  test('preset source lists the active layer type presets, marks the current one and applies via the UI', () => {
    win.Vectura.PresetLibraries = { flowfield: [{ id: 'flowfield-calm', name: 'Calm' }, { id: 'flowfield-storm', name: 'Storm' }], spiral: [{ id: 'spiral-a', name: 'A' }] };
    const layer = { id: 'l1', type: 'flowfield', name: 'Waves', params: { preset: 'flowfield-storm' } };
    const a = fakeApp(layer);
    const cmds = S.presetSource(ctxFor(a));
    expect(cmds.map((c) => c.label)).toEqual(['Preset: Calm', 'Preset: Storm']);
    expect(cmds.map((c) => c.checked)).toEqual([false, true]);
    expect(cmds[0].group).toBe('Presets');
    cmds[0].run();
    expect(a.calls).toEqual([['history'], ['preset', 'flowfield-calm']]);
  });

  test('preset source is empty without a layer or library, and disabled when the applier is missing', () => {
    win.Vectura.PresetLibraries = { flowfield: [{ id: 'p', name: 'P' }] };
    expect(S.presetSource(ctxFor(fakeApp(null)))).toEqual([]);
    const layer = { id: 'l1', type: 'flowfield', name: 'W', params: {} };
    const a = fakeApp(layer, { ui: { _applyActivePreset: undefined } });
    expect(S.presetSource(ctxFor(a))[0].enabled).toBe(false);
    expect(S.presetSource(ctxFor(fakeApp({ id: 'l', type: 'nope', params: {} })))).toEqual([]);
  });

  test('panel source: pane toggles read their state, tabs and visible sections are listed', () => {
    const cmds = S.panelSource(ctxFor(fakeApp(null)));
    const label = (id) => cmds.find((c) => c.id === id).label;
    expect(label('panel:pane-left')).toBe('Hide Generator panel');
    expect(label('panel:pane-right')).toBe('Show Layers panel');
    expect(label('panel:tab:algorithm')).toBe('Go to tab: Flowfield');
    expect(label('panel:tab:effects')).toBe('Go to tab: Effects');
    expect(cmds.find((c) => c.id === 'panel:tab:effects')).toMatchObject({ enabled: false, reason: 'Pick a layer first' });
    expect(label('panel:section:left-section-algorithm')).toBe('Go to panel: Algorithm');
    expect(cmds.find((c) => c.id === 'panel:section:left-section-paint-bucket')).toBeUndefined();
    expect(cmds.every((c) => c.group === 'Panels')).toBe(true);
  });

  test('a section command expands a collapsed section and focuses its header', () => {
    const cmds = S.panelSource(ctxFor(fakeApp(null)));
    const header = rt.document.getElementById('left-section-algorithm-header');
    header.addEventListener('click', () => header.setAttribute('aria-expanded', 'true'));
    cmds.find((c) => c.id === 'panel:section:left-section-algorithm').run();
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(rt.document.activeElement).toBe(header);
  });

  test('layer source: context-aware names from the layer context menu, run through its action runner', () => {
    const layer = { id: 'l1', type: 'flowfield', name: 'Waves', params: {}, visible: true };
    const ran = [];
    const a = fakeApp(layer);
    win.Vectura.UI.Menus = { LayerContext: {
      _itemsFor: () => [{ key: 'rename', label: 'Rename' }, { key: 'toggle-visibility', label: 'Hide layer' }, { key: 'toggle-lock', label: 'Lock' }],
      _runAction: (ui, l, key) => ran.push([l.id, key]),
    } };
    const cmds = S.layerSource(ctxFor(a));
    expect(cmds.map((c) => c.label)).toEqual(["Hide layer 'Waves'", "Lock layer 'Waves'"]);
    cmds[0].run();
    expect(ran).toEqual([['l1', 'toggle-visibility']]);
  });

  test('layer source: multi-selection labels pass through untouched, and nothing without a layer or menu', () => {
    const layer = { id: 'l1', type: 'flowfield', name: 'Waves', params: {} };
    win.Vectura.UI.Menus = { LayerContext: { _itemsFor: () => [{ key: 'toggle-visibility', label: 'Show 3 layers' }], _runAction() {} } };
    expect(S.layerSource(ctxFor(fakeApp(layer))).map((c) => c.label)).toEqual(['Show 3 layers']);
    expect(S.layerSource(ctxFor(fakeApp(null)))).toEqual([]);
    delete win.Vectura.UI.Menus;
    expect(S.layerSource(ctxFor(fakeApp(layer)))).toEqual([]);
  });

  test('registerDefaults wires menus + every app source into a registry', () => {
    const reg = win.Vectura.UI.CommandRegistry.createRegistry({ storage: { getItem: () => null, setItem() {} } });
    S.registerDefaults(reg);
    const all = reg.collect(ctxFor(fakeApp({ id: 'l1', type: 'flowfield', name: 'W', params: {} })));
    const groups = new Set(all.map((c) => c.group));
    expect(groups.has('Algorithms')).toBe(true);
    expect(groups.has('Panels')).toBe(true);
  });
});
