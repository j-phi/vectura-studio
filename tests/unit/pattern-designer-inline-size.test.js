/*
 * The inline Pattern Designer is built while its pane may still be a sliver. The canvas must end at the size the
 * wrap finally gets, not at a size the wrap only had on the way there (nightly 53165111127: a 1 px canvas for good).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadUIComponent } = require('../helpers/load-ui-component');

const SOURCE = fs.readFileSync(path.resolve(__dirname, '../../src/ui/ui-pattern-designer.js'), 'utf8');

describe('Pattern Designer inline canvas sizing', () => {
  let runtime, w, mixin, timers, observers, wrap, canvas, pd, ui;

  beforeEach(() => {
    runtime = loadUIComponent([]);
    w = runtime.window;
    w.Vectura = { Utils: { clone: (v) => v }, UI: { utils: { escapeHtml: String } } };
    vm.runInContext(SOURCE, runtime.context);
    mixin = w.Vectura._UIPatternDesignerMixin;
    timers = [];
    observers = [];
    w.setTimeout = (fn) => timers.push(fn);
    w.clearTimeout = (id) => { if (id) timers[id - 1] = null; };
    runtime.context.setTimeout = w.setTimeout;
    runtime.context.clearTimeout = w.clearTimeout;
    const RO = function RO(cb) {
      const o = { cb, on: false, observe() { o.on = true; }, disconnect() { o.on = false; } };
      observers.push(o);
      return o;
    };
    w.ResizeObserver = RO;
    runtime.context.ResizeObserver = RO;
    w.Vectura.AlgorithmRegistry = { patternGetGroups: () => ({ vbW: 100, vbH: 100 }) };
    wrap = { clientWidth: 0, clientHeight: 0 };
    canvas = { width: 0, height: 0, style: {}, isConnected: true, parentElement: wrap };
    pd = { view: {}, layer: { params: {} }, root: { querySelector: () => canvas } };
    ui = { ...mixin, _renderPatternDesigner: () => {} };
  });
  afterEach(() => runtime.cleanup());

  // The wrap takes a size, the observer fires, and the settle delay passes.
  const resize = (cw, ch) => {
    wrap.clientWidth = cw;
    wrap.clientHeight = ch;
    observers.filter((o) => o.on).forEach((o) => o.cb());
    timers.splice(0).forEach((fn) => fn && fn());
  };

  test.each([['closed pane (0 x 0)', 0, 0], ['40 px sliver (1 px wide)', 1, 258]])('built in a %s, it re-fits when the pane opens', (_n, cw, ch) => {
    wrap.clientWidth = cw;
    wrap.clientHeight = ch;
    ui._initPatternDesignerView(pd);
    resize(1, 258); // pane shown, width transition not started yet
    resize(251, 258);
    expect([canvas.width, canvas.height]).toEqual([251, 258]);
    expect(pd.view.zoom).toBeGreaterThan(0);
  });

  test('a size it only had part-way through the transition is replaced by the final one', () => {
    ui._initPatternDesignerView(pd);
    resize(130, 258);
    resize(251, 258);
    expect(canvas.width).toBe(251);
  });

  test('after the user pans, a later resize keeps the user view', () => {
    ui._initPatternDesignerView(pd);
    resize(251, 258);
    pd.view.offsetX += 60;
    const mine = { ...pd.view };
    resize(300, 258);
    expect(pd.view).toEqual(mine);
    expect(observers.some((o) => o.on)).toBe(false);
  });
});
