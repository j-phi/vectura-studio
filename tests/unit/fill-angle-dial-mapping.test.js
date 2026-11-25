/*
 * Adversarial-review fix A5, now on the shared UI.DialSlider (layer-effects W5): the fill-control-surface
 * angle controls mount the dial + slider + value box. The slider and chip read PARAM degrees; the pin is
 * offset by 90 (DialSlider `offset`). This file PINS the convention mapping:
 *
 *   Fill params are stored screen-atan2 style: 0° = east (3 o'clock), growing
 *   clockwise. the dial's pin is 0° = up (12 o'clock), clockwise.
 *   The legacy dial rendered its needle at `--angle:(param+90)deg` in that
 *   same 0°-up space, so:
 *
 *       dial-space = param + 90     (mod 360)
 *
 *   This is the recorded 90° fillAngle convention gotcha (the reason fillAngle
 *   was excluded from the Text panel's shared surface). If a refactor drops
 *   the offset, every hatch rotates 90° out from under its needle — these
 *   tests exist to fail loudly when that happens.
 *
 * Also pinned: dblclick resets to the HOST default (paint bucket
 * DEFAULTS.fillAngle = 45), not a hardcoded 0; the host `.slider-val` chip
 * keeps showing/accepting PARAM-convention degrees.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..', '..');

const buildHarness = () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="grid"></div><div id="controls"></div></body></html>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
    runScripts: 'outside-only',
  });
  const ctx = dom.getInternalVMContext();
  for (const rel of [
    'src/ui/ui-fill-panel.js',
    'src/ui/components/slider.js',
    'src/ui/components/paired-slider.js',
    'src/ui/components/dial-slider.js',
    'src/ui/fill-control-surface.js',
  ]) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: path.basename(rel) });
  }
  return dom;
};

const mountHatch = (dom, params = {}, opts = {}) => {
  const { document } = dom.window;
  const merged = Object.assign({ fillMode: 'hatch', fillDensity: 1, fillAngle: 0 }, params);
  const surface = dom.window.Vectura.UI.FillControlSurface.mount(Object.assign({
    gridEl: document.getElementById('grid'),
    controlsEl: document.getElementById('controls'),
    params: merged,
    typeKey: 'fillMode',
    idPrefix: 'pb',
  }, opts));
  return { surface, params: merged, document };
};

const dialFor = (document, id = 'fillAngle') =>
  document.querySelector(`[data-fcs-angle="${id}"] .mp-dial`);
const sliderFor = (document, id = 'fillAngle') =>
  document.querySelector(`[data-fcs-angle="${id}"] input[type="range"]`);
const pinOf = (dial) => dial.querySelector('.mp-dial-pin').style.getPropertyValue('--angle');
const rect = { left: 0, top: 0, right: 50, bottom: 50, width: 50, height: 50, x: 0, y: 0 };

describe('FillControlSurface angle controls: shared DialSlider with pinned convention mapping', () => {
  test('mounts the shared DialSlider; no legacy AngleDial; the host chip id lives on the value box', () => {
    const dom = buildHarness();
    const { document } = mountHatch(dom, { fillAngle: 0 });
    const dial = dialFor(document);
    expect(dial).toBeTruthy();
    expect(dial.getAttribute('role')).toBe('slider');
    expect(document.querySelector('[data-fcs-angle="fillAngle"] svg.angle-dial')).toBeFalsy();
    const chip = document.getElementById('pb-fillAngle-chip');
    expect(chip).toBeTruthy();
    expect(chip.classList.contains('slider-val')).toBe(true);
    expect(chip.value).toBe('0°');
    expect(sliderFor(document).id || '').not.toBe('pb-fillAngle-chip');
  });

  test('PINNED param to pin mapping: pin = param + 90 while slider/aria stay in param degrees', () => {
    const dom = buildHarness();
    let h = mountHatch(dom, { fillAngle: 0 });
    let dial = dialFor(h.document);
    expect(pinOf(dial)).toBe('90deg'); // east, exactly the legacy --angle:(0+90)deg
    expect(dial.getAttribute('aria-valuenow')).toBe('0');
    expect(sliderFor(h.document).value).toBe('0');
    h = mountHatch(dom, { fillAngle: 45 });
    expect(pinOf(dialFor(h.document))).toBe('135deg');
    h = mountHatch(dom, { fillAngle: 270 });
    expect(pinOf(dialFor(h.document))).toBe('360deg');
  });

  test('PINNED pointer to param mapping: pointing the dial east commits param 0, south 90', () => {
    const dom = buildHarness();
    const changes = [];
    const { document, params } = mountHatch(dom, { fillAngle: 45 }, { onChange: (committed) => changes.push(committed) });
    const dial = dialFor(document);
    dial.getBoundingClientRect = () => rect;
    dial.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 50, clientY: 25 }));
    expect(params.fillAngle).toBeCloseTo(0, 5);
    expect(changes[changes.length - 1]).toBe(false); // live frame
    dial.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: 50, clientY: 25 }));
    expect(changes[changes.length - 1]).toBe(true); // release commits
    dial.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 25, clientY: 50 }));
    expect(params.fillAngle).toBeCloseTo(90, 5);
    dial.dispatchEvent(new dom.window.MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: 25, clientY: 50 }));
  });

  test('slider keyboard nudges the PARAM by 1 and commits; onEdit fires before the first write', () => {
    const dom = buildHarness();
    const calls = [];
    const { document, params } = mountHatch(dom, { fillAngle: 45 }, {
      onEdit: () => calls.push('edit'),
      onChange: (committed) => calls.push(committed ? 'commit' : 'live'),
    });
    const slider = sliderFor(document);
    slider.value = '46';
    slider.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    slider.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    expect(params.fillAngle).toBe(46);
    expect(calls[0]).toBe('edit');
    expect(calls).toContain('commit');
    expect(document.getElementById('pb-fillAngle-chip').value).toBe('46°');
  });

  test('dblclick resets to the host default (DEFAULTS.fillAngle = 45), not hardcoded 0', () => {
    const dom = buildHarness();
    const { document, params } = mountHatch(dom, { fillAngle: 10 }, { defaults: { fillAngle: 45 } });
    const dial = dialFor(document);
    dial.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    expect(params.fillAngle).toBe(45);
    expect(pinOf(dial)).toBe('135deg');
    expect(document.getElementById('pb-fillAngle-chip').value).toBe('45°');
  });

  test('chip edits accept PARAM-convention degrees and re-aim the pin with the +90 offset', () => {
    const dom = buildHarness();
    const { document, params } = mountHatch(dom, { fillAngle: 0 });
    const chip = document.getElementById('pb-fillAngle-chip');
    // The shared value box commits on blur / Enter (not a `change` event).
    chip.value = '180';
    chip.dispatchEvent(new dom.window.Event('blur'));
    expect(params.fillAngle).toBe(180);
    expect(pinOf(dialFor(document))).toBe('270deg');
  });
});
