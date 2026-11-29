/**
 * Top menubar keyboard + click behavior on the real index.html DOM: item click
 * closes the menu, ArrowDown focuses the first VISIBLE row (not the hidden
 * phone "Back" row), ArrowLeft/Right hop to the neighbouring trigger, an item
 * activated by keyboard hands focus to the canvas, and Tab is not stolen by the
 * scene V/A toggle.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('top menubar keyboard and click behavior', () => {
  let runtime; let win; let doc; let ui;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ useIndexHtml: true });
    win = runtime.window; doc = win.document;
    const V = win.Vectura;
    V.UI.MenuBar.bind({ getEl: (id) => doc.getElementById(id) });
    // jsdom has no layout: rows count as rendered unless their panel is hidden or they are the touch-only Back row.
    win.Element.prototype.getClientRects = function rects() {
      // Like a browser: rows in a hidden panel have no boxes.
      if (this.closest && this.closest('[data-top-menu-panel][hidden]')) return [];
      return this.classList && this.classList.contains('top-menu-back') ? [] : [{ width: 1, height: 1 }];
    };
    ui = { activeTool: 'select' };
    V.UI.MenuBar.installOn(Object.getPrototypeOf(ui) === Object.prototype ? ui.constructor.prototype : ui);
    ['setTopMenuOpen', 'initTopMenuBar', 'refreshTopMenuItemStates', 'wireTopMenuCommands', 'triggerTopMenuAction']
      .forEach((m) => { ui[m] = (...a) => V.UI.MenuBar[m].apply(ui, a); });
    ui.wireTopMenuCommands = () => {};
    ui.refreshTopMenuItemStates = () => {};
    // A phone-layout Back row ahead of the real items, as header.js injects.
    const panel = doc.querySelector('#btn-menu-insert').parentElement.querySelector('[data-top-menu-panel]');
    const back = doc.createElement('button');
    back.className = 'top-menu-item top-menu-back';
    panel.insertBefore(back, panel.firstChild);
    ui.initTopMenuBar();
  });

  afterAll(() => runtime.cleanup());

  const key = (el, k, opts = {}) => {
    const e = new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts });
    el.dispatchEvent(e);
    return e;
  };
  const trigger = (id) => doc.getElementById(id);
  const panelOf = (t) => t.parentElement.querySelector('[data-top-menu-panel]');

  test('clicking a menu item closes the menu', () => {
    const t = trigger('btn-menu-insert');
    ui.setTopMenuOpen(t, true);
    expect(panelOf(t).hidden).toBe(false);
    const item = [...panelOf(t).querySelectorAll('.top-menu-item')].find((el) => !el.classList.contains('top-menu-back') && !el.disabled && !el.hasAttribute('aria-haspopup'));
    item.addEventListener('click', (e) => e.stopPropagation());
    item.click();
    expect(panelOf(t).hidden).toBe(true);
    expect(ui.openTopMenuTrigger).toBeNull();
  });

  test('ArrowDown from the trigger focuses the first visible item, not Back', () => {
    const t = trigger('btn-menu-insert');
    t.focus();
    key(t, 'ArrowDown');
    expect(doc.activeElement.classList.contains('top-menu-back')).toBe(false);
    expect(panelOf(t).contains(doc.activeElement)).toBe(true);
  });

  test('ArrowRight / ArrowLeft from an open menu open the neighbouring menu and focus its first visible item', () => {
    const t = trigger('btn-menu-insert');
    ui.setTopMenuOpen(t, true);
    const items = [...panelOf(t).querySelectorAll('.top-menu-item:not(.top-menu-back)')];
    items[0].focus();
    const triggers = ui.topMenuTriggers;
    const idx = triggers.indexOf(t);
    const next = triggers[(idx + 1) % triggers.length];
    key(items[0], 'ArrowRight');
    expect(ui.openTopMenuTrigger.id).toBe(next.id);
    const nextFirst = [...panelOf(next).querySelectorAll('.top-menu-item:not([disabled])')]
      .find((el) => !el.classList.contains('top-menu-back') && !el.closest('.top-menu-subpanel'));
    expect(doc.activeElement.id || doc.activeElement.textContent).toBe(nextFirst.id || nextFirst.textContent);
    // ArrowLeft from the neighbouring trigger comes back to the first menu.
    next.focus();
    key(next, 'ArrowLeft');
    expect(doc.activeElement.id).toBe(t.id);
  });

  test('activating an item by keyboard moves focus to the canvas', async () => {
    const t = trigger('btn-menu-insert');
    ui.setTopMenuOpen(t, true);
    const item = [...panelOf(t).querySelectorAll('.top-menu-item')].find((el) => !el.classList.contains('top-menu-back') && !el.disabled && !el.hasAttribute('aria-haspopup'));
    item.focus();
    item.click();
    await new Promise((r) => setTimeout(r, 10));
    expect(doc.activeElement.id).toBe('main-canvas');
  });

  test('Tab enters the menu with a scene3d layer active (not stolen by the V/A toggle)', () => {
    const V = win.Vectura;
    V.UI.Shortcuts.bind({
      getEl: (id) => doc.getElementById(id), SETTINGS: {}, isPrimitiveShapeLayer: () => false,
      getContrastTextColor: () => '#000', openColorPickerAnchoredTo: () => {},
    });
    const toggled = [];
    const host = {
      activeTool: 'select',
      app: { renderer: { getSceneShortcutLayer: () => ({ id: 's' }), activeTool: 'select' }, startPage: null, render: () => {}, history: [] },
      setActiveTool: (t) => toggled.push(t),
      handleTopMenuShortcut: () => false,
    };
    // The keydown listener is installed before the later layer-menu wiring needs
    // deps this fixture does not provide.
    try { V.UI.Shortcuts.bindShortcuts.call(host); } catch (_e) { /* later wiring only */ }
    const t = trigger('btn-menu-insert');
    t.focus();
    const e = key(t, 'Tab');
    expect(toggled).toEqual([]);
    expect(e.defaultPrevented).toBe(false);
    // …while Tab from the bare body still toggles V/A.
    const e2 = key(doc.body, 'Tab');
    expect(toggled).toEqual(['direct']);
    expect(e2.defaultPrevented).toBe(true);
  });
});
