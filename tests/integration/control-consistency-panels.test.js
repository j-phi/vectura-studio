/*
 * control-consistency guard (rendered panels). For every algorithm, add a layer, build the Algorithm
 * Configuration panel, and check what actually rendered:
 *   - every visible angle or rotation parameter is the shared DialSlider (.mp-dial for that param);
 *   - no hand-rolled widget: no raw number box, no bare range input outside the shared slider and dial
 *     rows, no bare checkbox outside the shared toggle.
 * Exemptions, each with a reason, live in tests/fixtures/control-consistency-exemptions.json.
 * The Marbling gesture editor is checked with one card of every gesture type.
 * The registry half of this guard is tests/unit/control-consistency-registry.test.js.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const EXEMPT = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/control-consistency-exemptions.json'), 'utf8'));
const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const ANGLE_WORDS = /angle|rotat|direction|heading|tilt|twist|spin|bearing|orient|azimuth|phase|sweep|\brot[xyz]\b|turn/i;
const DEGREE_UNITS = new Set(['°', 'deg', 'degrees', 'rad']);
const isAngleLike = (def) => !!(def && def.id && (def.type === 'angle' || DEGREE_UNITS.has(def.displayUnit)
  || ANGLE_WORDS.test(def.id) || ANGLE_WORDS.test(typeof def.label === 'string' ? def.label : '')));
const exempt = (map, algo, id) => Boolean(map[`${algo}.${id}`] || map[`*.${id}`]);

describe('control consistency: rendered panels', () => {
  let runtime; let window; let document; let app;
  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const show = (type, params) => {
    const e = app.engine;
    e.layers.slice().forEach((l) => e.removeLayer(l.id));
    const id = e.addLayer(type);
    e.activeLayerId = id;
    if (params) Object.assign(e.getLayerById(id).params, params);
    app.ui.renderLayers();
    app.ui.buildControls();
    return e.getLayerById(id);
  };
  const host = () => document.getElementById('dynamic-controls');

  const rawWidgets = (type) => {
    const allowed = [EXEMPT.rawWidgets[type], EXEMPT.rawWidgets['*']].filter(Boolean).map((x) => x.selector);
    const bad = [];
    host().querySelectorAll('input').forEach((el) => {
      if (allowed.some((sel) => el.matches(sel))) return;
      const t = el.type;
      let ok = true;
      if (t === 'number') ok = false;
      else if (t === 'range') ok = !!el.closest('.slider-row, .mp-dial-row');
      else if (t === 'checkbox') ok = !!el.closest('.sw-toggle');
      if (!ok) bad.push(`${type}: input[type=${t}] .${String(el.className).split(' ')[0] || '(no class)'} in .${el.parentElement?.className || ''}`);
    });
    return bad;
  };

  test('every algorithm panel: angles on the dial, no hand-rolled widgets', () => {
    const D = window.Vectura.UI.CONTROL_DEFS;
    const types = Object.keys(D).filter((t) => window.Vectura.ALGO_DEFAULTS[t]);
    expect(types.length).toBeGreaterThan(40);
    const problems = [];
    let checkedAngles = 0;
    types.forEach((type) => {
      const layer = show(type);
      problems.push(...rawWidgets(type));
      (D[type] || []).forEach((def) => {
        if (!isAngleLike(def) || exempt(EXEMPT.notAngles, type, def.id) || exempt(EXEMPT.deferredDials, type, def.id)) return;
        if (def.uiHidden) return;
        let visible = true;
        try { visible = !def.showIf || def.showIf(layer.params); } catch (_) { visible = false; }
        if (!visible) return;
        // Only defs the generic renderer owns (a section may be collapsed, so search the whole host).
        const row = host().querySelector(`[data-control-id="${def.id}"]`);
        const dial = host().querySelector(`.mp-dial[data-dial-param="${def.id}"]`);
        if (!row && !dial) return; // not rendered by this panel state
        checkedAngles += 1;
        if (!dial) problems.push(`${type}.${def.id}: angle is not on the dial`);
      });
    });
    expect(problems).toEqual([]);
    expect(checkedAngles).toBeGreaterThan(40);
  });

  test('Marbling gesture cards use the shared slider, dial and icon buttons', () => {
    show('marbling', {
      gestures: [
        { type: 'drop', x: 0, y: 0, radius: 24, rings: 6 },
        { type: 'rake', x: 0, y: 0, angle: 30, alpha: 40, lambda: 12 },
        { type: 'comb', x: 0, y: 0, angle: 90, alpha: 30, spacing: 14, tines: 7 },
        { type: 'swirl', x: 0, y: 0, angle: 120, radius: 50 },
      ],
    });
    const root = host().querySelector('[data-w2gc="marbling-gestures"]');
    expect(root).toBeTruthy();
    expect(root.querySelectorAll('input[type="number"]').length).toBe(0);
    const cards = root.querySelectorAll('[data-gesture-index]');
    expect(cards.length).toBe(4);
    // Every number field is a shared slider row with a value box; every angle is a dial.
    const cfg = window.Vectura.GEN_C_CONFIG.marbling;
    ['drop', 'rake', 'comb', 'swirl'].forEach((type, i) => {
      const card = cards[i];
      cfg.gestures[type].fields.forEach((f) => {
        const isAngle = f.key === 'angle';
        const dial = card.querySelector(`.mp-dial[data-dial-param="gesture-${i}-${f.key}"]`);
        if (isAngle) expect(dial, `${type}.${f.key} dial`).toBeTruthy();
        else {
          expect(dial).toBeNull();
          const row = card.querySelector(`[data-field="${f.key}"]`);
          expect(row, `${type}.${f.key} row`).toBeTruthy();
          expect(row.querySelector('.slider-row input.ctrl-slider'), `${type}.${f.key} slider`).toBeTruthy();
          expect(row.querySelector('input.slider-val'), `${type}.${f.key} value box`).toBeTruthy();
          expect(row.querySelector('.control-label')).toBeTruthy();
        }
      });
      // Icon buttons: the shared vx-icon-btn with an svg glyph and a label, not text arrows.
      const btns = card.querySelectorAll('button[data-gesture-act]');
      expect(btns.length).toBe(3);
      btns.forEach((b) => {
        expect(b.classList.contains('vx-icon-btn')).toBe(true);
        expect(b.querySelector('svg')).toBeTruthy();
        expect(b.getAttribute('aria-label')).toBeTruthy();
        expect(/[↑↓×]/.test(b.textContent)).toBe(false);
      });
    });
    expect(rawWidgets('marbling')).toEqual([]);
  });

  test('Marbling gesture dial and slider commit one undoable history entry; output keys unchanged', () => {
    const layer = show('marbling', { gestures: [{ type: 'swirl', x: 0, y: 0, angle: 120, radius: 50 }] });
    const card = host().querySelector('[data-gesture-index="0"]');
    const dial = card.querySelector('.mp-dial[data-dial-param="gesture-0-angle"]');
    const fire = (el, t) => el.dispatchEvent(new window.Event(t, { bubbles: true }));
    // Swirl Twist spans +-720: the dial keeps whole turns, the slider covers the full span.
    expect(dial.getAttribute('aria-valuemin')).toBe('-720');
    expect(dial.getAttribute('aria-valuemax')).toBe('720');
    const slider = dial.closest('.mp-dial-row').querySelector('input[type="range"]');
    let pushes = 0;
    const orig = app.pushHistory.bind(app);
    app.pushHistory = (...a) => { pushes += 1; return orig(...a); };
    slider.value = '480';
    fire(slider, 'input');
    fire(slider, 'change');
    app.pushHistory = orig;
    expect(layer.params.gestures[0].angle).toBe(480);
    expect(Object.keys(layer.params.gestures[0]).sort()).toEqual(['angle', 'radius', 'type', 'x', 'y']);
    expect(pushes).toBe(1);
    app.undo();
    expect(app.engine.getActiveLayer().params.gestures[0].angle).toBe(120);

    const l2 = show('marbling', { gestures: [{ type: 'drop', x: 0, y: 0, radius: 24, rings: 6 }] });
    const radiusRow = host().querySelector('[data-gesture-index="0"] [data-field="radius"]');
    const rs = radiusRow.querySelector('input.ctrl-slider');
    rs.value = '30.5';
    fire(rs, 'input');
    fire(rs, 'change');
    expect(l2.params.gestures[0].radius).toBe(30.5);
  });
});
