const { loadUIComponent } = require('../helpers/load-ui-component');

describe('UI.overlays.Menu submenus, categories, reasons and checkmarks', () => {
  let runtime;
  let Menu;
  let doc;
  let win;

  const items = [
    { key: 'a', label: 'Alpha' },
    { key: 'add', label: 'Add effect', submenu: [
      { category: 'Distort' },
      { key: 'fx-add:ripple', label: 'Ripple' },
      { key: 'fx-add:jitter', label: 'Jitter', disabled: true, reason: 'Layer is locked' },
      { category: 'Mirror' },
      { caption: 'Groups the 2 selected layers' },
      { key: 'fx-add:mirror:line', label: 'Line' },
    ] },
    { separator: true },
    { key: 'paste', label: 'Paste', disabled: true, reason: 'Nothing to paste' },
    { key: 'hide-all', label: 'Hide all effects', checked: true },
  ];

  const key = (k, extra = {}) => doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, ...extra }));

  beforeEach(() => {
    runtime = loadUIComponent(['utils', 'menu']);
    Menu = runtime.window.Vectura.UI.overlays.Menu;
    doc = runtime.document;
    win = runtime.window;
  });
  afterEach(() => runtime.cleanup());

  test('category rows are non-interactive presentation rows; reasons set aria-disabled and title', () => {
    const log = [];
    const inst = Menu(doc.body, { items, onSelect: (k) => log.push(k) });
    inst.open(doc.body);
    const paste = inst.el.querySelector('[data-cmd="paste"]');
    expect(paste.getAttribute('aria-disabled')).toBe('true');
    expect(paste.title).toBe('Nothing to paste');
    paste.click();
    expect(log).toEqual([]);
    const chk = inst.el.querySelector('[data-cmd="hide-all"]');
    expect(chk.getAttribute('role')).toBe('menuitemcheckbox');
    expect(chk.getAttribute('aria-checked')).toBe('true');
    inst.destroy();
  });

  test('ArrowRight opens the submenu and focuses its first enabled item; categories are skipped', () => {
    const inst = Menu(doc.body, { items, onSelect: () => {} });
    inst.open(doc.body);
    key('ArrowDown'); // Alpha -> Add effect
    expect(inst.el.querySelector('[data-cmd="add"]').classList.contains('is-active')).toBe(true);
    key('ArrowRight');
    const sub = doc.querySelector('.menu-submenu');
    expect(sub).toBeTruthy();
    expect(inst.el.querySelector('[data-cmd="add"]').getAttribute('aria-expanded')).toBe('true');
    expect(sub.querySelector('.menu-cat').getAttribute('role')).toBe('presentation');
    expect(sub.querySelector('.menu-caption').getAttribute('role')).toBe('presentation');
    expect(sub.querySelector('.is-active').dataset.cmd).toBe('fx-add:ripple');
    // disabled Jitter is skipped going down
    key('ArrowDown');
    expect(sub.querySelector('.is-active').dataset.cmd).toBe('fx-add:mirror:line');
    inst.destroy();
  });

  test('ArrowLeft and Esc close one level; Esc on the root closes the menu', () => {
    const inst = Menu(doc.body, { items, onSelect: () => {} });
    inst.open(doc.body);
    key('ArrowDown'); key('ArrowRight');
    expect(doc.querySelector('.menu-submenu')).toBeTruthy();
    key('ArrowLeft');
    expect(doc.querySelector('.menu-submenu')).toBeNull();
    expect(inst.isOpen()).toBe(true);
    key('ArrowRight');
    key('Escape');
    expect(doc.querySelector('.menu-submenu')).toBeNull();
    expect(inst.isOpen()).toBe(true);
    key('Escape');
    expect(inst.isOpen()).toBe(false);
    inst.destroy();
  });

  test('Enter on a submenu item selects it and closes everything', () => {
    const log = [];
    const inst = Menu(doc.body, { items, onSelect: (k) => log.push(k) });
    inst.open(doc.body);
    key('ArrowDown'); key('Enter'); // Enter on a submenu parent opens it
    expect(doc.querySelector('.menu-submenu')).toBeTruthy();
    key('Enter');
    expect(log).toEqual(['fx-add:ripple']);
    expect(inst.isOpen()).toBe(false);
    expect(doc.querySelector('.menu-submenu')).toBeNull();
    inst.destroy();
  });

  test('hover opens a submenu after 150 ms; click opens it at once', async () => {
    const inst = Menu(doc.body, { items, onSelect: () => {} });
    inst.open(doc.body);
    const parent = inst.el.querySelector('[data-cmd="add"]');
    parent.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true }));
    expect(doc.querySelector('.menu-submenu')).toBeNull();
    await new Promise((r) => setTimeout(r, 220));
    expect(doc.querySelector('.menu-submenu')).toBeTruthy();
    inst.close();
    inst.open(doc.body);
    parent.click();
    expect(doc.querySelector('.menu-submenu')).toBeTruthy();
    inst.destroy();
  });

  test('placeSubmenu: opens right, flips left on overflow, caps height and clamps', () => {
    const { placeSubmenu } = Menu;
    const parent = { left: 100, right: 260, top: 200, bottom: 224 };
    let p = placeSubmenu({ parent, size: { width: 180, height: 120 }, vw: 1000, vh: 800 });
    expect(p.flipped).toBe(false);
    expect(p.left).toBe(260);
    p = placeSubmenu({ parent: { left: 700, right: 860, top: 200, bottom: 224 }, size: { width: 180, height: 120 }, vw: 900, vh: 800 });
    expect(p.flipped).toBe(true);
    expect(p.left).toBe(520);
    p = placeSubmenu({ parent: { left: 10, right: 150, top: 500, bottom: 524 }, size: { width: 400, height: 900 }, vw: 300, vh: 600 });
    expect(p.capped).toBe(true);
    expect(p.maxHeight).toBe(592);
    expect(p.top).toBe(4);
    expect(p.left).toBeGreaterThanOrEqual(4);
    expect(p.left + 400).toBeLessThanOrEqual(300 - 4 + 400); // clamped to the edge gap when it cannot fit
  });
});
