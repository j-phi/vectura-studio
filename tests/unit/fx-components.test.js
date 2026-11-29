/*
 * Shared design-system components (layer-effects 1C, spec 11.5): StackRow, TypePicker, PictureToggle,
 * PairedSlider, DialSlider, FalloffBlock and the category palette. Each builder's markup, plus the
 * behavior the plan names: StackRow keyboard (Enter selects, Space toggles), TypePicker search filter and
 * Current tag, DialSlider keyboard-independent nudge/reset, FalloffBlock emitting Falloff objects.
 */
const { loadUIComponent } = require('../helpers/load-ui-component');

const NAMES = ['utils', 'motion', 'slider', 'pointer-reorder', 'paired-slider', 'dial-slider',
  'picture-toggle', 'sw-toggle', 'stack-row', 'type-picker', 'falloff-block'];

describe('design-system components', () => {
  let rt, UI, doc, win;
  beforeEach(() => {
    rt = loadUIComponent(NAMES);
    win = rt.window;
    UI = win.Vectura.UI;
    doc = rt.document;
  });
  afterEach(() => rt.cleanup());

  const mkHost = (html) => {
    const host = doc.createElement('div');
    host.className = 'vx-root';
    if (html) host.innerHTML = html;
    doc.body.appendChild(host);
    return host;
  };
  const ev = (type, init) => new win.Event(type, { bubbles: true, ...init });
  const key = (el, k) => el.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  describe('StackRow', () => {
    const base = { id: 'a1', name: 'Ripple', summary: 'Ripple · 3.2 mm', color: 'var(--fx-cat-distort)', enabled: true, locked: false, selected: false };

    test('html: grip, thumb, dot, name, summary, eye / lock / trash with the Mirror classes plus vx-*', () => {
      const host = mkHost(UI.StackRow.html({ ...base, selected: true, thumbSvg: '<svg id="t"></svg>' }));
      const row = host.querySelector('.vx-row.mp-row');
      expect(row.classList.contains('is-selected')).toBe(true);
      expect(row.style.getPropertyValue('--vx-row-color')).toBe('var(--fx-cat-distort)');
      expect(row.style.getPropertyValue('--mp-row-color')).toBe('var(--fx-cat-distort)');
      expect(row.querySelector('.mp-row-name-text').textContent).toBe('Ripple');
      expect(row.querySelector('.mp-row-summary').textContent).toBe('Ripple · 3.2 mm');
      expect(row.querySelector('.mp-row-thumb #t')).toBeTruthy();
      expect([...row.querySelectorAll('[data-act]')].map((b) => b.dataset.act)).toEqual(['toggle', 'lock', 'delete']);
      expect(row.querySelector('[data-act="toggle"]').getAttribute('aria-pressed')).toBe('true');
    });

    test('html: disabled and locked states, category glyph, menu button, custom id attribute', () => {
      const host = mkHost(UI.StackRow.html({ ...base, enabled: false, locked: true, catIcon: '<svg id="g"></svg>', menu: true, idAttr: 'data-fx-id' }));
      const row = host.querySelector('.vx-row');
      expect(row.classList.contains('is-disabled')).toBe(true);
      expect(row.querySelector('.vx-row-cat #g')).toBeTruthy();
      expect(row.getAttribute('data-fx-id')).toBe('a1');
      expect(row.querySelector('[data-act="toggle"]').getAttribute('aria-pressed')).toBe('false');
      expect(row.querySelector('[data-act="lock"]').getAttribute('aria-pressed')).toBe('true');
      expect(row.querySelector('[data-act="menu"]')).toBeTruthy();
    });

    test('keyscope: focusable, Enter selects, Space toggles, arrows move focus, keys never bubble', () => {
      const rows = UI.StackRow.html({ ...base, keyscope: true }) + UI.StackRow.html({ ...base, id: 'a2', keyscope: true });
      const host = mkHost(UI.StackRow.stackHtml({ label: 'Effects', count: 2, rowsHtml: rows, addLabel: 'Add effect' }));
      const calls = [];
      UI.StackRow.bind(host, { onSelect: (id) => calls.push(['select', id]), onToggle: (id) => calls.push(['toggle', id]) });
      const [r1, r2] = host.querySelectorAll('.vx-row');
      expect(r1.getAttribute('tabindex')).toBe('0');
      expect(r1.hasAttribute('data-fx-keyscope')).toBe(true);
      const leaked = [];
      doc.addEventListener('keydown', (e) => leaked.push(e.key));
      key(r1, 'Enter');
      key(r1, ' ');
      key(r1, 'ArrowDown');
      key(r1, 'Backspace');
      expect(calls).toEqual([['select', 'a1'], ['toggle', 'a1']]);
      expect(doc.activeElement).toBe(r2);
      expect(leaked).toEqual([]);
    });

    test('without keyscope the row is not focusable (Mirror keeps its markup)', () => {
      const host = mkHost(UI.StackRow.html(base));
      expect(host.querySelector('.vx-row').hasAttribute('tabindex')).toBe(false);
      expect(host.querySelector('.vx-row').hasAttribute('data-fx-keyscope')).toBe(false);
    });

    test('bind: clicks route to select / toggle / lock / delete / add and the grip never selects', () => {
      const host = mkHost(UI.StackRow.stackHtml({ id: 's', label: 'Mirror stack', count: 1, rowsHtml: UI.StackRow.html(base), addLabel: 'Add mirror', addActive: true }));
      const calls = [];
      UI.StackRow.bind(host, {
        onSelect: (id) => calls.push('select:' + id), onToggle: (id) => calls.push('toggle:' + id),
        onLock: (id) => calls.push('lock:' + id), onDelete: (id) => calls.push('delete:' + id), onAdd: () => calls.push('add'),
      });
      const row = host.querySelector('.vx-row');
      row.querySelector('.vx-row-grip').click();
      row.querySelector('[data-act="toggle"]').click();
      row.querySelector('[data-act="lock"]').click();
      row.querySelector('[data-act="delete"]').click();
      row.querySelector('.mp-row-meta').click();
      host.querySelector('.vx-stack-add').click();
      expect(calls).toEqual(['toggle:a1', 'lock:a1', 'delete:a1', 'select:a1', 'add']);
      expect(host.querySelector('.vx-stack-add').classList.contains('is-active')).toBe(true);
      expect(host.querySelector('.vx-stack-count').textContent).toBe('1');
    });

    test('FxCategories: six categories, each with a token color and its own glyph', () => {
      const C = UI.FxCategories;
      expect(Object.keys(C).sort()).toEqual(['clip', 'distort', 'extra', 'mirror', 'noise', 'shape']);
      Object.values(C).forEach((c) => expect(c.color).toBe(`var(--fx-cat-${c.id})`));
    });
  });

  describe('PictureToggle', () => {
    test('html: pressed state, data-set / data-val, side variant with drawings', () => {
      const host = mkHost(UI.PictureToggle.html({ param: 'replacedSide', value: 'outer', options: [
        { value: 'outer', label: 'Outer', href: '#mp-side-inner' }, { value: 'inner', label: 'Inner', href: '#mp-side-outer' }] }));
      const tiles = host.querySelectorAll('.mp-side-tile');
      expect(host.querySelector('.mp-side-row')).toBeTruthy();
      expect([...tiles].map((t) => t.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
      expect(tiles[0].classList.contains('active')).toBe(true);
      expect(tiles[0].dataset.set).toBe('replacedSide');
      expect(tiles[1].dataset.val).toBe('inner');
      expect(tiles[0].querySelector('svg use').getAttribute('href')).toBe('#mp-side-inner');
    });

    test('options without drawings become the text variant; bind parses booleans', () => {
      const host = mkHost(UI.PictureToggle.html({ param: 'clipToArc', value: 'false', options: [
        { value: 'true', label: 'Clip to arc' }, { value: 'false', label: 'Free' }] }));
      expect(host.querySelector('.mp-side-row--text')).toBeTruthy();
      expect(host.querySelector('.mp-side-tile--text.active .mp-st-name').textContent).toBe('Free');
      const got = [];
      UI.PictureToggle.bind(host, (param, value, raw) => got.push([param, value, raw]));
      host.querySelector('[data-val="true"]').click();
      expect(got).toEqual([['clipToArc', true, 'true']]);
    });

    test('mount toggles the active tile itself and reports the value', () => {
      const host = mkHost();
      const seen = [];
      UI.PictureToggle.mount(host, { param: 'mode', value: 'a', variant: 'mode', options: [
        { value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }], onChange: (v) => seen.push(v) });
      host.querySelector('[data-val="c"]').click();
      expect(host.querySelector('.mp-mode-tile.active').dataset.val).toBe('c');
      expect(seen).toEqual(['c']);
    });
  });

  describe('PairedSlider', () => {
    test('pairHtml: two labeled slider hosts, right may be an empty cell', () => {
      const host = mkHost(UI.PairedSlider.pairHtml({ left: { param: 'a', label: 'A', min: 0, max: 10 }, right: null }));
      expect(host.querySelectorAll('.mp-ctrl-row-2 > .mp-ctrl-grp')).toHaveLength(2);
      const h = host.querySelector('[data-vx-slider="a"]');
      expect(h.dataset.mpSlider).toBe('a');
      expect(h.dataset.min).toBe('0');
    });

    test('mount: slider onChange flags the first change of a gesture, onCommit closes it', () => {
      const host = mkHost();
      const log = [];
      UI.PairedSlider.mount(host, {
        left: { param: 'x', label: 'X', min: 0, max: 100, value: 10, defaultValue: 10 },
        right: { param: 'y', label: 'Y', min: 0, max: 100, value: 20, fmt: 'pct' },
        onChange: (p, v, info) => log.push(['c', p, v, info.first]),
        onCommit: (p) => log.push(['k', p]),
      });
      const x = host.querySelector('input[data-param="x"]');
      [30, 40].forEach((v) => { x.value = String(v); x.dispatchEvent(ev('input')); });
      x.dispatchEvent(ev('change'));
      x.value = '50'; x.dispatchEvent(ev('input'));
      expect(log.filter((l) => l[0] === 'c')).toEqual([['c', 'x', 30, true], ['c', 'x', 40, false], ['c', 'x', 50, true]]);
      expect(log.some((l) => l[0] === 'k' && l[1] === 'x')).toBe(true);
      expect(host.querySelector('[data-vx-slider="y"] .slider-val').value ?? host.querySelector('[data-vx-slider="y"] .slider-val').textContent).toMatch(/20%/);
    });

    test('locked sliders are disabled', () => {
      const host = mkHost(UI.PairedSlider.fieldHtml({ param: 'h', label: 'H', min: 0, max: 5, locked: true }));
      UI.PairedSlider.hydrate(host, { value: () => 1 });
      expect(host.querySelector('input[data-param="h"]').disabled).toBe(true);
    });
  });

  describe('DialSlider', () => {
    test('pure helpers: compass angle, touch fine rule, range gauge', () => {
      const D = UI.DialSlider;
      const rect = { left: 0, top: 0, width: 50, height: 50 };
      expect(D.pointToAngleDeg(45, 25, rect)).toBe(90);
      expect(D.pointToAngleDeg(25, 45, rect)).toBe(180);
      expect(D.pointToAngleDeg(25 + 10, 25 - 20, { ...rect }, true) % 15).toBe(0);
      expect(D.touchDialValue(350, 40, 'compass', 0, 360)).toBe(10);
      expect(D.touchDialValue(130, 100, 'range', 45, 135)).toBe(135);
      expect(D.rangePinAngle(90, 45, 135)).toBe(0);
      expect(D.rangeValueFromCompass(90, 45, 135)).toBe(135);
    });

    test('html: ticks, pin angle, aria; range dials drop the 180 tick', () => {
      const host = mkHost(UI.DialSlider.html({ param: 'angle', label: 'Angle', value: 40 }) + UI.DialSlider.html({ param: 'tileAngle', label: 'Tile', value: 90, mode: 'range', min: 45, max: 135 }));
      const [d1, d2] = host.querySelectorAll('.mp-dial');
      expect(d1.getAttribute('aria-valuenow')).toBe('40');
      expect(d1.querySelectorAll('.mp-dial-tick')).toHaveLength(4);
      expect(d1.querySelector('.mp-dial-pin').style.getPropertyValue('--angle')).toBe('40deg');
      expect(d2.dataset.dialMode).toBe('range');
      expect(d2.querySelectorAll('.mp-dial-tick')).toHaveLength(3);
      expect(d2.querySelector('.mp-dial-pin').style.getPropertyValue('--angle')).toBe('0deg');
    });

    test('mount: slider changes move the pin; double-click resets to the default', () => {
      const host = mkHost();
      const seen = [];
      UI.DialSlider.mount(host, { label: 'Angle', value: 10, defaultValue: 45, onChange: (v, i) => seen.push([v, i.first]) });
      const slider = host.querySelector('input[type=range]');
      slider.value = '120'; slider.dispatchEvent(ev('input'));
      const dial = host.querySelector('.mp-dial');
      expect(dial.getAttribute('aria-valuenow')).toBe('120');
      expect(dial.querySelector('.mp-dial-pin').style.getPropertyValue('--angle')).toBe('120deg');
      dial.dispatchEvent(new win.MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      expect(slider.value).toBe('45');
      expect(seen[seen.length - 1][0]).toBe(45);
    });
  });

  describe('TypePicker', () => {
    const groups = [
      { label: 'Distort', items: [{ id: 'ripple', label: 'Ripple', desc: 'Waves along the path' }, { id: 'twist', label: 'Twist', desc: 'Rotate by distance' }] },
      { label: 'Clip', items: [{ id: 'circle', label: 'Clip circle', desc: 'Keep what is inside' }] },
    ];
    const mk = (extra) => {
      const host = mkHost();
      const picks = []; let cancelled = 0;
      const api = UI.TypePicker.mount(host, { title: 'Pick an effect', resetNote: 'Parameters reset.', groups, current: 'twist', searchable: true, onPick: (id) => picks.push(id), onCancel: () => { cancelled += 1; }, ...extra });
      return { host, api, picks, get cancelled() { return cancelled; } };
    };

    test('renders header, groups and cards; marks the current card', () => {
      const { host } = mk();
      expect(host.querySelector('.mp-editor-hdr.is-picker .mp-type-chip').textContent).toContain('Pick an effect');
      expect(host.querySelectorAll('.vx-picker-group')).toHaveLength(2);
      expect(host.querySelectorAll('.mp-type-card')).toHaveLength(3);
      expect(host.querySelectorAll('.mp-type-card.is-current')).toHaveLength(1);
      expect(host.querySelector('.mp-type-card.is-current').dataset.pick).toBe('twist');
      expect(host.querySelector('.mp-picker-prompt').textContent).toBe('Parameters reset.');
    });

    test('a lone unlabeled group renders the bare Mirror grid (no group wrapper, no search)', () => {
      const host = mkHost();
      UI.TypePicker.mount(host, { title: 'T', groups: [{ items: [{ id: 'line', label: 'Line' }] }], onPick() {} });
      expect(host.querySelector('.vx-picker-group')).toBeNull();
      expect(host.querySelector('.mp-picker-wrap > .mp-picker-grid .mp-type-card')).toBeTruthy();
      expect(host.querySelector('.vx-picker-search')).toBeNull();
    });

    test('search filters cards by name or description, hides empty groups, shows the empty note', () => {
      const { host } = mk();
      const input = host.querySelector('.vx-picker-search');
      input.value = 'inside'; input.dispatchEvent(ev('input'));
      expect([...host.querySelectorAll('.mp-type-card')].filter((c) => !c.hidden).map((c) => c.dataset.pick)).toEqual(['circle']);
      expect([...host.querySelectorAll('.vx-picker-group')].map((g) => g.hidden)).toEqual([true, false]);
      input.value = 'zzz'; input.dispatchEvent(ev('input'));
      expect(host.querySelector('.vx-picker-empty').hidden).toBe(false);
      input.value = ''; input.dispatchEvent(ev('input'));
      expect(host.querySelectorAll('.mp-type-card:not([hidden])')).toHaveLength(3);
    });

    test('pick and cancel callbacks', () => {
      const t = mk();
      t.host.querySelector('[data-pick="ripple"]').click();
      t.host.querySelector('[data-act="picker-cancel"]').click();
      expect(t.picks).toEqual(['ripple']);
      expect(t.cancelled).toBe(1);
    });
  });

  describe('FalloffBlock', () => {
    test('emits Falloff objects: add, mode switch, slider edit, invert, remove', () => {
      const host = mkHost();
      const changes = []; const commits = [];
      const blk = UI.FalloffBlock.mount(host, { falloffs: [], onChange: (l) => changes.push(l), onCommit: (l) => commits.push(l) });
      host.querySelector('[data-fo-add]').click();
      let list = blk.getValue();
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ mode: 'edges', side: 'both', amount: 100, threshold: 0, feather: 0, invert: false });
      expect(list[0].id).toMatch(/^fo_/);

      host.querySelector('[data-fo-mode="radial"]').click();
      list = blk.getValue();
      expect(list[0]).toMatchObject({ mode: 'radial', from: 0, to: 100 });

      const amount = host.querySelector('input[data-param="amount"]');
      amount.value = '60'; amount.dispatchEvent(ev('input')); amount.dispatchEvent(ev('change'));
      expect(blk.getValue()[0].amount).toBe(60);
      expect(changes[changes.length - 1][0].amount).toBe(60);

      const inv = host.querySelector('[data-fo-invert]');
      inv.checked = true; inv.dispatchEvent(ev('change'));
      expect(blk.getValue()[0].invert).toBe(true);

      host.querySelector('[data-fo-add]').click();
      expect(blk.getValue()).toHaveLength(2);
      host.querySelectorAll('[data-fo-remove]')[0].click();
      expect(blk.getValue()).toHaveLength(1);
      expect(commits.length).toBeGreaterThanOrEqual(5);
      // emitted copies are detached from the block's own state
      const out = blk.getValue(); out[0].amount = 1;
      expect(blk.getValue()[0].amount).not.toBe(1);
    });

    test('edges falloff shows a side toggle; lockedMode hides the mode switch; single-falloff hides add', () => {
      const host = mkHost();
      UI.FalloffBlock.mount(host, { falloffs: [{ id: 'fo_x', mode: 'edges', side: 'left', amount: 100, threshold: 0, feather: 0, invert: false }], lockedMode: 'edges', multi: false });
      expect(host.querySelector('[data-fo-mode]')).toBeNull();
      expect(host.querySelector('[data-fo-add]')).toBeNull();
      expect(host.querySelector('.mp-side-tile.active').dataset.val).toBe('left');
      host.querySelector('[data-val="right"]').click();
      expect(host.querySelector('.mp-side-tile.active').dataset.val).toBe('right');
    });
  });
});
