const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

// Isometric Voxel Field panel: a face group whose Fill Style is a library style shows that style's own controls.
describe('Isometric Voxel Field fill style controls', () => {
  let runtime;
  let window;
  let document;
  let app;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true });
    window = runtime.window;
    document = runtime.document;
    window.app = new window.Vectura.App();
    app = window.app;
  });
  afterAll(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  const labels = () => Array.from(document.getElementById('dynamic-controls').querySelectorAll('.control-label')).map((el) => el.textContent.trim());
  const open = (params = {}) => {
    app.engine.addLayer('isoVoxel');
    Object.assign(app.engine.getActiveLayer().params, params);
    app.ui.renderLayers();
    app.ui.buildControls();
    return labels();
  };

  test('hatch groups show no style controls', () => {
    const l = open();
    expect(l).toContain('Shadow Fill');
    expect(l.some((t) => /^(Top Face|Left Face|Right Face|Shadow) (Dot|Amplitude|Wave)/.test(t))).toBe(false);
  });

  test('Shadow Fill = Dots shows dot controls for the shadow group only', () => {
    const l = open({ shadowFillStyle: 'dots' });
    ['Shadow Dot Size', 'Shadow Dot Pattern', 'Shadow Dot Shape', 'Shadow Dot Jitter'].forEach((t) => expect(l).toContain(t));
    expect(l.some((t) => /^(Top Face|Left Face|Right Face) Dot/.test(t))).toBe(false);
    expect(l.some((t) => /^Shadow (Amplitude|Wave)/.test(t))).toBe(false);
  });

  test('a different style shows its own controls instead', () => {
    const l = open({ topFillStyle: 'wave', shadowFillStyle: 'maze' });
    expect(l).toEqual(expect.arrayContaining(['Top Face Amplitude', 'Top Face Wave Frequency', 'Top Face Wave Smoothing']));
    expect(l.some((t) => /^Top Face Dot/.test(t))).toBe(false);
    expect(l).toEqual(expect.arrayContaining(['Shadow Cell Spacing', 'Shadow Algorithm']));
    expect(l.some((t) => /^Shadow Dot/.test(t))).toBe(false);
  });

  test('every style that has its own capability flags shows at least one control', () => {
    const IV = window.Vectura.ISO_VOXEL_FILL;
    const CAPS = window.Vectura.FillPanel.FILL_CAPS;
    const styles = app.ui.controls.isoVoxel.find((d) => d.id === 'topFillStyle').options.map((o) => o.value).filter((v) => v !== 'hatch');
    expect(styles.length).toBeGreaterThan(15);
    const defs = app.ui.controls.isoVoxel.filter((d) => d.id && IV.PARAMS.some(([r]) => d.id === IV.paramKey('top', r)));
    const generic = ['angle', 'shift', 'density', 'toneFill', 'lineCount'];
    let withControls = 0;
    styles.forEach((style) => {
      const shown = defs.filter((d) => d.showIf({ topFillStyle: style }));
      const own = Object.keys(CAPS[style] || {}).filter((k) => CAPS[style][k] === true && !generic.includes(k));
      if (shown.length) withControls += 1;
      if (own.includes('dotShape') || own.includes('amplitude') || own.includes('mazeCellSize')) expect(shown.length, style).toBeGreaterThan(0);
    });
    expect(withControls).toBeGreaterThan(12);
  });

  // One spacing row per group ("<name> Fill Spacing"). Its value is null by default and the row shows the spacing it
  // follows: Hatch Spacing, or the group's own spacing when Per-Face Spacing is on. Styles with no spacing hide it.
  test('the library Fill Spacing row follows the group spacing and hides for styles without spacing', () => {
    const row = (label) => {
      const el = Array.from(document.getElementById('dynamic-controls').querySelectorAll('.control-label')).find((n) => n.textContent.trim() === label);
      return el ? el.closest('.mb-4') : null;
    };
    const shown = (label) => labels().filter((t) => t === label).length;
    const value = (label) => Number(row(label).querySelector('input[type="range"]').value);
    open({ rightFillStyle: 'dots', hatchSpacing: 2.3 });
    expect(app.engine.getActiveLayer().params.rightLibSpacing).toBe(null);
    expect(shown('Right Face Fill Spacing')).toBe(1);
    expect(shown('Right Face Dot Spacing')).toBe(0);
    expect(value('Right Face Fill Spacing')).toBeCloseTo(2.3, 6);
    open({ rightFillStyle: 'dots', hatchSpacing: 2.3, perFaceSpacing: true, rightSpacing: 3.1 });
    expect(value('Right Face Fill Spacing')).toBeCloseTo(3.1, 6);
    open({ rightFillStyle: 'wave' });
    expect(shown('Right Face Fill Spacing')).toBe(1);
    const CAPS = window.Vectura.FillPanel.FILL_CAPS;
    const noSpacing = app.ui.controls.isoVoxel.find((d) => d.id === 'rightFillStyle').options.map((o) => o.value).filter((v) => CAPS[v] && CAPS[v].density === false);
    expect(noSpacing.length).toBeGreaterThan(0);
    noSpacing.forEach((style) => {
      open({ rightFillStyle: style });
      expect(shown('Right Face Fill Spacing'), style).toBe(0);
    });
    const def = app.ui.controls.isoVoxel.find((d) => d.id === 'rightLibSpacing');
    expect(def.default).toBe(null);
    expect(app.ui.controls.isoVoxel.filter((d) => d.id === 'rightLibSpacing')).toHaveLength(1);
  });

  test('editing a control writes the group key and changing the style rebuilds the panel', () => {
    open({ shadowFillStyle: 'dots' });
    const layer = app.engine.getActiveLayer();
    const root = document.getElementById('dynamic-controls');
    const row = Array.from(root.querySelectorAll('.control-label')).find((el) => el.textContent.trim() === 'Shadow Dot Size').closest('.mb-4');
    const input = row.querySelector('input[type="range"], input[type="number"]');
    expect(input).toBeTruthy();
    input.value = '2';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
    expect(layer.params.shadowDotLength).toBe(2);
    const select = Array.from(root.querySelectorAll('.control-label')).find((el) => el.textContent.trim() === 'Shadow Fill').closest('.mb-4').querySelector('select');
    select.value = 'wave';
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
    const after = labels();
    expect(after).toContain('Shadow Wave Frequency');
    expect(after).not.toContain('Shadow Dot Size');
  });
});
