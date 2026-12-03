/*
 * w3 ink-a: the stroke opacity profile travels into the SVG as metadata (data-vectura-opacity) and only when set.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('w3 ink-a SVG metadata', () => {
  let runtime;
  beforeAll(async () => { runtime = await loadVecturaRuntime({ includeUi: true }); });
  afterAll(() => { runtime.cleanup(); });

  const exportSvg = async (layers) => {
    let captured = null;
    const w = runtime.window;
    const origBlob = w.Blob; const origUrl = w.URL.createObjectURL; const origCreate = runtime.document.createElement.bind(runtime.document);
    w.Blob = class { constructor(parts = []) { this.parts = parts; } text() { return Promise.resolve(this.parts.map((p) => `${p ?? ''}`).join('')); } };
    w.URL.createObjectURL = (b) => { captured = b; return 'blob:t'; };
    runtime.document.createElement = (t, o) => { const el = origCreate(t, o); if (`${t}`.toLowerCase() === 'a') el.click = () => {}; return el; };
    try {
      const { SETTINGS, UI } = w.Vectura;
      Object.assign(SETTINGS, { margin: 10, cropExports: false, truncate: false, removeHiddenGeometry: false, optimizationExport: false, plotterOptimize: 0, strokeWidthOverride: false, strokeWidth: 0.3 });
      SETTINGS.pens = [{ id: 'pen-1', name: 'PenOne', color: '#111111', width: 0.3 }];
      const app = { engine: { currentProfile: { width: 190, height: 150 }, layers, optimizeLayers() {}, hasCompoundAncestor: () => false }, computeDisplayGeometry() {} };
      await UI.prototype.exportSVG.call({ app });
      return await captured.text();
    } finally { w.Blob = origBlob; w.URL.createObjectURL = origUrl; runtime.document.createElement = origCreate; }
  };
  const path = (x, meta) => { const p = [{ x, y: 20 }, { x: x + 30, y: 22 }, { x: x + 60, y: 20 }]; if (meta) p.meta = meta; return p; };
  const layer = (o = {}) => ({ id: 'l1', name: 'L1', visible: true, isGroup: false, penId: 'pen-1', strokeWidth: 0.3, lineCap: 'round', params: { curves: false }, paths: [], ...o });

  test('profile appears as data-vectura-opacity on layer and path level; absent otherwise', async () => {
    const svg = await exportSvg([
      layer({ id: 'a', name: 'A', opacityProfile: { kind: 'middle', low: 0.2, high: 1 }, paths: [path(10)] }),
      layer({ id: 'b', name: 'B', paths: [path(20, { opacityProfile: { kind: 'wave', low: 0.1, high: 0.9, cycles: 4 } }), path(30)] }),
    ]);
    const marks = svg.match(/data-vectura-opacity="[^"]*"/g) || [];
    expect(marks).toContain('data-vectura-opacity="middle:0.2-1"');
    expect(marks).toContain('data-vectura-opacity="wave:0.1-0.9x4"');
    expect(marks).toHaveLength(2);
    const off = await exportSvg([layer({ paths: [path(10)] })]);
    expect(off).not.toContain('data-vectura-opacity');
  });
});
