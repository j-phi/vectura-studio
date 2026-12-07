/*
 * History entries for pen drags and regen():
 *
 *   - A pen color/width drag pushes exactly one history entry on commit
 *     (on `change`, not on every `input` event).
 *   - `regen()` does not push history by default (callers pre-push); with
 *     `app.regen({ pushHistory: true })` it pushes exactly one.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true,
  includeUi: true,
  includeApp: true,
  includeMain: false,
  useIndexHtml: true,
};

const waitForUi = () => new Promise((resolve) => setTimeout(resolve, 80));

const fireEvent = (window, el, type) => {
  const event = new window.Event(type, { bubbles: true });
  el.dispatchEvent(event);
};

const firePointerEvent = (window, el, type) => {
  // jsdom doesn't implement PointerEvent — fall back to a plain Event with
  // bubbles. The pens panel only checks for the event firing, not its details.
  const Ctor = typeof window.PointerEvent === 'function' ? window.PointerEvent : window.Event;
  const event = new Ctor(type, { bubbles: true });
  el.dispatchEvent(event);
};

describe('History entries for pen drags and regen()', () => {
  let runtime, window;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window } = runtime);
    window.app = new window.Vectura.App();
    await waitForUi();
  });

  afterEach(() => {
    runtime?.cleanup?.();
    runtime = null;
  });

  describe('pen color/width drag pushes one history entry on commit', () => {
    test('color input: 50 input events do not grow history; trailing change pushes exactly 1', () => {
      const app = window.app;
      const SETTINGS = window.Vectura.SETTINGS;
      SETTINGS.pens = [{ id: 'pen-x', name: 'Pen X', color: '#000000', width: 0.5 }];
      app.ui.renderPens();

      const colorInput = window.document.querySelector('#pen-list .pen-color');
      expect(colorInput).toBeTruthy();

      const before = app.history.length;

      // User presses the picker (drag begins).
      firePointerEvent(window, colorInput, 'pointerdown');

      // Simulate a drag: many input events as the user drags the color picker.
      for (let i = 0; i < 50; i++) {
        colorInput.value = `#${i.toString(16).padStart(2, '0')}0000`;
        fireEvent(window, colorInput, 'input');
      }

      // History MUST NOT have grown from the intermediate drag events.
      expect(app.history.length).toBe(before);

      // Final commit fires `change` once on drag release.
      colorInput.value = '#ff0000';
      fireEvent(window, colorInput, 'change');

      // Exactly one history entry added.
      expect(app.history.length).toBe(before + 1);
      // Final value is what the user committed.
      expect(SETTINGS.pens[0].color).toBe('#ff0000');
    });

    test('width input: 50 input events do not grow history; trailing change pushes exactly 1', () => {
      const app = window.app;
      const SETTINGS = window.Vectura.SETTINGS;
      SETTINGS.pens = [{ id: 'pen-y', name: 'Pen Y', color: '#000000', width: 0.5 }];
      app.ui.renderPens();

      const widthInput = window.document.querySelector('#pen-list .pen-width');
      expect(widthInput).toBeTruthy();

      const before = app.history.length;

      // User grabs the slider thumb.
      firePointerEvent(window, widthInput, 'pointerdown');

      for (let i = 0; i < 50; i++) {
        widthInput.value = (0.1 + i * 0.01).toFixed(2);
        fireEvent(window, widthInput, 'input');
      }
      expect(app.history.length).toBe(before);

      widthInput.value = '1.20';
      fireEvent(window, widthInput, 'change');

      expect(app.history.length).toBe(before + 1);
      expect(SETTINGS.pens[0].width).toBeCloseTo(1.2, 5);
    });
  });

  describe('pen models: legacy files stay plain, model state round-trips through undo', () => {
    test('a legacy pen loads plain (no model keys); a model pick is undone in one step', () => {
      const app = window.app;
      const SETTINGS = window.Vectura.SETTINGS;
      const legacy = [{ id: 'pen-1', name: 'Pen 1', color: '#000000', width: 0.3, themeManaged: false }];
      const state = app.captureState();
      state.settings.pens = JSON.parse(JSON.stringify(legacy));
      app.applyState(state);
      expect(JSON.stringify(SETTINGS.pens)).toBe(JSON.stringify(legacy));
      // The project snapshot of a plain-pen document is byte-identical.
      expect(JSON.stringify(app.captureState().settings.pens)).toBe(JSON.stringify(legacy));

      const before = app.history.length;
      app.pushHistory();
      window.Vectura.PenModel.applyModel(SETTINGS.pens[0], 'sakura-pigma-micron', '08');
      SETTINGS.pens[0].ink = { wetness: 0.9 };
      expect(app.history.length).toBe(before + 1);
      // Model fields survive a capture/apply round trip (a .vectura save/load).
      const saved = JSON.parse(JSON.stringify(app.captureState()));
      app.applyState(saved);
      expect(SETTINGS.pens[0]).toMatchObject({ model: 'sakura-pigma-micron', size: '08', width: 0.55 });
      expect(SETTINGS.pens[0].ink.wetness).toBe(0.9);
      app.undo();
      expect(JSON.stringify(SETTINGS.pens)).toBe(JSON.stringify(legacy));
    });
  });

  describe('regen() history control', () => {
    test('app.regen() with default args does NOT push history (preserves convention)', () => {
      const app = window.app;
      app.engine.addLayer('harmonograph');
      const before = app.history.length;
      app.regen();
      expect(app.history.length).toBe(before);
    });

    test('app.regen({ pushHistory: true }) pushes exactly one history entry', () => {
      const app = window.app;
      app.engine.addLayer('harmonograph');
      const before = app.history.length;
      app.regen({ pushHistory: true });
      expect(app.history.length).toBe(before + 1);
    });
  });
});
