/*
 * FalloffBlock Rotation control: the Mirror panel's angle control (UI.DialSlider), shown only for the
 * rotatable modes (edges, vertical, band, noise), hidden for radial and for the wavetable legacy adapter.
 */
const { loadUIComponent } = require('../helpers/load-ui-component');

const NAMES = ['utils', 'motion', 'slider', 'pointer-reorder', 'paired-slider', 'dial-slider',
  'picture-toggle', 'sw-toggle', 'stack-row', 'type-picker', 'src/core/falloff', 'falloff-block'];

describe('FalloffBlock rotation control', () => {
  let rt; let UI; let doc; let win;
  beforeEach(() => {
    rt = loadUIComponent(NAMES);
    win = rt.window; UI = win.Vectura.UI; doc = rt.document;
  });
  afterEach(() => rt.cleanup());
  const host = () => { const h = doc.createElement('div'); h.className = 'vx-root'; doc.body.appendChild(h); return h; };
  const ev = (type) => new win.Event(type, { bubbles: true });
  const card = (mode, extra) => ({ id: `fo_${mode}`, mode, amount: 100, threshold: 50, feather: 0, invert: false, side: 'both', from: 0, to: 100, axis: 'x', ...extra });
  const ALL = ['edges', 'vertical', 'radial', 'band', 'noise'];

  test('rotation dial shows for edges, vertical, band and noise only', () => {
    ['edges', 'vertical', 'band', 'noise'].forEach((m) => {
      const h = host();
      UI.FalloffBlock.mount(h, { falloffs: [card(m)], modes: ALL });
      expect(h.querySelector('.mp-dial[data-dial-param="rotation"]')).not.toBeNull();
      expect(h.querySelector('input[type=range][data-param="rotation"]')).not.toBeNull();
    });
    const r = host();
    UI.FalloffBlock.mount(r, { falloffs: [card('radial')] });
    expect(r.querySelector('[data-dial-param="rotation"]')).toBeNull();
    expect(r.querySelector('[data-param="rotation"]')).toBeNull();
  });

  test('it is the same component Mirror uses (UI.DialSlider markup)', () => {
    const h = host();
    UI.FalloffBlock.mount(h, { falloffs: [card('band', { rotation: 45 })] });
    const dial = h.querySelector('.mp-dial[data-dial-param="rotation"]');
    expect(dial.classList.contains('vx-dial')).toBe(true);
    expect(dial.closest('.mp-dial-row.vx-dial-row')).not.toBeNull();
    // the markup the Mirror panel's dialRow emits for its line Angle (UI.DialSlider.html), modulo param and label
    const mirror = doc.createElement('div');
    mirror.innerHTML = UI.DialSlider.html({ param: 'angle', label: 'Angle', value: 45, fmt: 'deg' });
    const m = mirror.querySelector('.mp-dial');
    expect([...dial.classList].sort()).toEqual([...m.classList].sort());
    expect(dial.querySelectorAll('.mp-dial-tick').length).toBe(m.querySelectorAll('.mp-dial-tick').length);
    expect(dial.getAttribute('aria-valuenow')).toBe('45');
  });

  test('legacy adapter (wavetable keys) and allowRotation:false hide it', () => {
    const h = host();
    UI.FalloffBlock.legacy.mount(h, { kind: 'edges', getParams: () => ({ edgeFadeMode: 'both', edgeFade: 50, edgeFadeThreshold: 20, edgeFadeFeather: 0 }), onWrite() {} });
    expect(h.querySelector('[data-dial-param="rotation"]')).toBeNull();
    const h2 = host();
    UI.FalloffBlock.mount(h2, { falloffs: [card('edges')], allowRotation: false });
    expect(h2.querySelector('[data-dial-param="rotation"]')).toBeNull();
  });

  test('editing the spinner writes falloff.rotation and commits; switching modes keeps it only if rotatable', () => {
    const h = host();
    const commits = [];
    const blk = UI.FalloffBlock.mount(h, { falloffs: [card('band')], modes: ALL, onCommit: (l) => commits.push(l) });
    const slider = h.querySelector('input[data-param="rotation"]');
    slider.value = '45'; slider.dispatchEvent(ev('input')); slider.dispatchEvent(ev('change'));
    expect(blk.getValue()[0].rotation).toBe(45);
    expect(commits.length).toBeGreaterThan(0);
    expect(h.querySelector('.mp-dial[data-dial-param="rotation"]').getAttribute('aria-valuenow')).toBe('45');
    h.querySelector('[data-fo-mode="vertical"]').click();
    expect(blk.getValue()[0].rotation).toBe(45);
    expect(h.querySelector('input[data-param="rotation"]').value).toBe('45');
    h.querySelector('[data-fo-mode="radial"]').click();
    expect(blk.getValue()[0].rotation).toBeUndefined();
    expect(h.querySelector('[data-dial-param="rotation"]')).toBeNull();
  });

  test('update() follows an external rotation change without rebuilding', () => {
    const h = host();
    const blk = UI.FalloffBlock.mount(h, { falloffs: [card('edges')] });
    const dial = h.querySelector('.mp-dial[data-dial-param="rotation"]');
    blk.update([card('edges', { rotation: 120 })]);
    expect(h.querySelector('.mp-dial[data-dial-param="rotation"]')).toBe(dial);
    expect(dial.getAttribute('aria-valuenow')).toBe('120');
    expect(h.querySelector('input[data-param="rotation"]').value).toBe('120');
  });
});
