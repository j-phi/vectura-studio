/**
 * TUX-006: layout classifier. Pure table test plus apply() DOM/event contract.
 */
const path = require('path');
const { JSDOM } = require('jsdom');

const MODULE = path.resolve(__dirname, '../../src/ui/shell/layout-classifier.js');

const loadClassifier = () => {
  delete require.cache[MODULE];
  // The module registers on window.Vectura; give it a window-like global.
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/' });
  global.window = dom.window;
  const mod = require(MODULE);
  return { mod, dom };
};

const ROWS = [
  [834, 1210, true, 'tablet'],
  [1210, 834, true, 'touch-wide'],
  [1366, 1024, true, 'touch-wide'],
  [1024, 1366, true, 'touch-wide'], // ADJ-2: 13-inch portrait stays touch-wide
  [600, 834, true, 'tablet'],
  [599, 834, true, 'phone'],
  [402, 874, true, 'phone'],
  [544, 1183, true, 'phone'], // Chromium iPhone portrait inflated viewport
  [874, 402, true, 'phone'],
  [874, 330, true, 'phone'],
  [1210, 499, true, 'phone'],
  [1600, 1000, false, 'desktop'],
  [900, 700, false, 'desktop'],
  [899, 700, false, 'tablet'],
  [540, 800, false, 'tablet'],
  [539, 800, false, 'phone'],
  [402, 874, false, 'phone'],
];

describe('LayoutClassifier.classify', () => {
  let C, dom;
  beforeAll(() => { ({ mod: C, dom } = loadClassifier()); });
  afterAll(() => { dom.window.close(); delete global.window; });

  test.each(ROWS)('%ix%i coarse=%s -> %s', (width, height, coarsePointer, expected) => {
    expect(C.classify({ width, height, coarsePointer })).toBe(expected);
  });
});

// TUX-007: short-phone hook. Coarse pointer AND height < TOUCH_LAYOUT.coarsePhoneMaxHeight (500).
const SHORT_ROWS = [
  [874, 402, true, true],
  [874, 330, true, true],
  [874, 499, true, true],
  [874, 500, true, false], // 500 is not short: tablet per TUX-006 rule 4
  [402, 874, true, false],
  [874, 402, false, false], // fine pointer keeps today's mobile-layout, no short class
  [1210, 499, true, true],
  [1600, 1000, false, false],
];

describe('LayoutClassifier.isShort (TUX-007)', () => {
  let C, dom;
  beforeAll(() => { ({ mod: C, dom } = loadClassifier()); });
  afterAll(() => { dom.window.close(); delete global.window; });

  test.each(SHORT_ROWS)('%ix%i coarse=%s -> short=%s', (width, height, coarsePointer, expected) => {
    expect(C.isShort({ width, height, coarsePointer })).toBe(expected);
  });

  test('apply() toggles phone-short in the same call as phone-layout', () => {
    const doc = dom.window.document;
    const set = (w, h, coarse) => {
      Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: w });
      Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: h });
      dom.window.matchMedia = () => ({ matches: coarse });
    };
    const cls = () => [...doc.body.classList].sort();
    set(874, 402, true);
    C.apply(doc);
    expect(cls()).toEqual(['mobile-layout', 'phone-layout', 'phone-short', 'touch-ui']);
    set(874, 500, true);
    C.apply(doc);
    expect(cls()).toEqual(['mobile-layout', 'tablet-layout', 'touch-ui']);
    set(874, 402, false);
    C.apply(doc);
    expect(cls()).toEqual(['mobile-layout', 'tablet-layout']);
    set(402, 874, true);
    C.apply(doc);
    expect(cls()).toEqual(['mobile-layout', 'phone-layout', 'touch-ui']);
  });
});

describe('LayoutClassifier.apply', () => {
  let C, dom, doc;
  beforeEach(() => {
    ({ mod: C, dom } = loadClassifier());
    doc = dom.window.document;
  });
  afterEach(() => { dom.window.close(); delete global.window; });

  const setEnv = (width, height, coarse) => {
    Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: width });
    Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: height });
    dom.window.matchMedia = () => ({ matches: coarse });
  };
  const cls = () => [...doc.body.classList].sort();

  test('maps layouts to body classes and data-layout; touch-ui iff coarse', () => {
    setEnv(402, 874, true);
    expect(C.apply(doc)).toBe('phone');
    expect(cls()).toEqual(['mobile-layout', 'phone-layout', 'touch-ui']);
    expect(doc.body.dataset.layout).toBe('phone');

    setEnv(834, 1210, true);
    expect(C.apply(doc)).toBe('tablet');
    expect(cls()).toEqual(['mobile-layout', 'tablet-layout', 'touch-ui']);

    setEnv(1210, 834, true);
    expect(C.apply(doc)).toBe('touch-wide');
    expect(cls()).toEqual(['touch-ui', 'touch-wide-layout']);
    expect(C.current()).toBe('touch-wide');

    setEnv(1600, 1000, false);
    expect(C.apply(doc)).toBe('desktop');
    expect(cls()).toEqual([]);
    expect(doc.body.dataset.layout).toBe('desktop');
  });

  test('vectura:layoutchange fires once per real change, not on no-op', () => {
    const events = [];
    dom.window.addEventListener('vectura:layoutchange', (e) => events.push(e.detail));
    setEnv(1210, 834, true);
    C.apply(doc);
    C.apply(doc);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ to: 'touch-wide', coarsePointer: true });
    setEnv(834, 1210, true);
    C.apply(doc);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ from: 'touch-wide', to: 'tablet' });
  });

  test('force() updates current(), body classes and fires one event', () => {
    const events = [];
    dom.window.addEventListener('vectura:layoutchange', (e) => events.push(e.detail));
    setEnv(800, 900, false);
    C.apply(doc);
    events.length = 0;
    expect(C.force('desktop', doc)).toBe('desktop');
    expect(C.current()).toBe('desktop');
    expect(doc.body.dataset.layout).toBe('desktop');
    expect(doc.body.classList.contains('mobile-layout')).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ from: 'tablet', to: 'desktop' });
    C.force('desktop', doc);
    expect(events).toHaveLength(1);
  });

  test('missing matchMedia defaults to fine pointer and does not throw', () => {
    Object.defineProperty(dom.window, 'innerWidth', { configurable: true, value: 1000 });
    Object.defineProperty(dom.window, 'innerHeight', { configurable: true, value: 800 });
    dom.window.matchMedia = undefined;
    expect(C.readInput()).toEqual({ width: 1000, height: 800, coarsePointer: false });
  });

  // ipad-number-keyboard: a keyboard that shrinks an iPad landscape window must not flip it to phone
  // while a field has focus (the drawer closed and the field blurred, so the keyboard closed again).
  test('a focused field holds the pre-keyboard height; blur or rotation releases it', () => {
    const input = doc.createElement('input');
    input.type = 'text';
    doc.body.appendChild(input);
    setEnv(1210, 834, true);
    expect(C.apply(doc)).toBe('touch-wide');
    input.focus();
    setEnv(1210, 434, true); // keyboard open
    expect(C.apply(doc)).toBe('touch-wide');
    expect(C.isHoldingForKeyboard()).toBe(true);
    expect(doc.body.classList.contains('phone-short')).toBe(false);
    input.blur(); // focus gone, window still short: classify the real height
    expect(C.apply(doc)).toBe('phone');
    expect(C.isHoldingForKeyboard()).toBe(false);
    setEnv(1210, 834, true);
    expect(C.apply(doc)).toBe('touch-wide');
    // A width change is a rotation, never a keyboard.
    input.focus();
    setEnv(834, 400, true);
    expect(C.apply(doc)).toBe('phone');
    // A fine pointer never holds.
    setEnv(1210, 834, false);
    C.apply(doc);
    setEnv(1210, 434, false);
    expect(C.isHoldingForKeyboard()).toBe(false);
    C.apply(doc);
    expect(C.isHoldingForKeyboard()).toBe(false);
  });
});
