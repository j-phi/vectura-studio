const { loadFoundationModules } = require('../helpers/load-foundation-modules');

const load = () => loadFoundationModules([
  'src/config/hints.js',
  'src/config/onboarding.js',
  'src/ui/shell/canvas-onboarding.js',
]);

describe('canvas onboarding (w2 workflow)', () => {
  test('config offers exactly Draw, Write, Import and Start from algorithm', () => {
    const V = load();
    expect(V.ONBOARDING.actions.map((a) => a.id)).toEqual(['algorithm', 'import', 'draw', 'write']);
    expect(V.ONBOARDING.actions.find((a) => a.id === 'algorithm').picker).toBe('algorithm'); // w3-start-algo
    expect(V.ONBOARDING.actions.find((a) => a.id === 'import').action).toBe('btn-import-svg');
    expect(V.ONBOARDING.actions.find((a) => a.id === 'write').tool).toBe('type');
  });

  test('empty sheet with an idle tool shows the card; a chosen tool shows the pill', () => {
    const C = load().UI.CanvasOnboarding;
    expect(C.decide({ empty: true, startPage: false, tour: false, tool: 'select' })).toBe('card');
    expect(C.decide({ empty: true, startPage: false, tour: false, tool: 'shape-rect' })).toBe('pill');
    expect(C.decide({ empty: true, startPage: false, tour: false, tool: 'pen' })).toBe('pill');
  });

  test('never shows over the Start Page, the tour, or a non-empty sheet', () => {
    const C = load().UI.CanvasOnboarding;
    expect(C.decide({ empty: true, startPage: true, tour: false, tool: 'select' })).toBe(null);
    expect(C.decide({ empty: true, startPage: false, tour: true, tool: 'pen' })).toBe(null);
    expect(C.decide({ empty: false, startPage: false, tour: false, tool: 'select' })).toBe(null);
  });

  test('gesture text spells out the exact gesture from the shared hint copy', () => {
    const C = load().UI.CanvasOnboarding;
    expect(C.gestureText('shape-rect', 'mouse')).toContain('Drag to draw a rectangle');
    expect(C.gestureText('shape-rect', 'mouse')).toContain('Shift+Drag to draw a square');
    expect(C.gestureText('shape-rect', 'touch')).toContain('Constrain + Drag');
    expect(C.gestureText('nope', 'mouse')).toBe('');
  });

  test('pen resolves to its mode-aware hint key', () => {
    const C = load().UI.CanvasOnboarding;
    expect(C.resolveToolKey({ activeTool: 'pen', penMode: 'add' })).toBe('pen-add');
    expect(C.resolveToolKey({ activeTool: 'pen' })).toBe('pen-draw');
    expect(C.resolveToolKey({ activeTool: 'shape-oval' })).toBe('shape-oval');
  });
});
