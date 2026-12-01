const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

// Tutorial copy must name the controls the way the UI does today. The File menu has "Save" and
// "Save As…" (no "Save Project"); the algorithm button reads "Randomize"; the layer action is
// "Make clipping mask".
const SRC = fs.readFileSync(path.resolve(__dirname, '../../src/ui/ui-tutorial.js'), 'utf8');
const HTML = fs.readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');
const ALGO_PANEL = fs.readFileSync(path.resolve(__dirname, '../../src/ui/panels/algo-config-panel.js'), 'utf8');

const steps = () => {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  dom.window.eval(SRC);
  return dom.window.Vectura.Tutorial.getSteps();
};
const textDoc = new JSDOM('<!doctype html><body></body>').window.document;
const text = (html) => {
  const el = textDoc.createElement('div');
  el.innerHTML = String(html || '');
  return el.textContent;
};
const allBodies = () => steps().flatMap((s) => (s.phases || []).map((p) => text(p.body)));
const step = (title) => steps().find((s) => s.title === title);

describe('tutorial copy matches current UI labels', () => {
  test('no stale "Save Project"; the export step names File > Save', () => {
    const bodies = allBodies().join('\n');
    expect(bodies).not.toMatch(/Save Project/);
    expect(text(step('Export for Your Plotter').phases[0].body)).toMatch(/File ▸ Save\b(?! As)/);
    expect(HTML).toMatch(/id="btn-save-vectura"[\s\S]{0,120}<span>Save<\/span>/);
  });
  test('Randomize copy matches the button label', () => {
    expect(ALGO_PANEL).toMatch(/randomBtn\.textContent = 'Randomize'/);
    expect(text(step('Tune & Re-Seed').phases[0].body)).not.toMatch(/Randomize Params/);
  });
  test('layers step uses the real mask action name', () => {
    expect(text(step('Build with Layers').phases[0].body)).toMatch(/Make clipping mask/);
  });
  test('effect step mentions both the Effect menu and the layer right-click path', () => {
    const body = text(step('Add a Mirror effect').phases[0].body);
    expect(body).toMatch(/Effect ▸ Mirror ▸ Line/);
    expect(body).toMatch(/right-click/);
    expect(body).toMatch(/Add effect/);
  });
});
