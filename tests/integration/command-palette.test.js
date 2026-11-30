/**
 * Command palette (wave 1, palette lane): the shortcut opens it, typing filters the live menu
 * commands, Enter runs one, Esc restores focus. Full app stack in JSDOM.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const nextFrames = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe('Command palette', () => {
  let runtime; let window; let document; let app; let CP;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    CP = window.Vectura.UI.CommandPalette;
    await nextFrames();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });
  beforeEach(() => { window.localStorage.removeItem('vectura.palette.recents'); });
  afterEach(() => { CP.close({ restoreFocus: false }); });

  const press = (opts, target = document.body) => {
    const e = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...opts });
    target.dispatchEvent(e);
    return e;
  };
  const openPalette = () => press({ key: 'P', code: 'KeyP', ctrlKey: true, shiftKey: true });
  const root = () => document.querySelector('.cmdk');
  const input = () => document.querySelector('.cmdk-input');
  const type = (text) => { input().value = text; input().dispatchEvent(new window.Event('input', { bubbles: true })); };
  const rows = () => Array.from(document.querySelectorAll('.cmdk-item'));
  const labels = () => rows().map((r) => r.querySelector('.cmdk-label').textContent);
  const active = () => document.querySelector('.cmdk-item.is-active');

  test('Ctrl/Cmd+Shift+P opens a focus-trapped dialog and toggles closed', () => {
    const e = openPalette();
    expect(e.defaultPrevented).toBe(true);
    expect(root()).toBeTruthy();
    expect(root().getAttribute('role')).toBe('dialog');
    expect(root().getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(input());
    expect(CP.isOpen()).toBe(true);
    press({ key: 'P', code: 'KeyP', metaKey: true, shiftKey: true }, input());
    expect(CP.isOpen()).toBe(false);
    expect(root()).toBeNull();
  });

  test('existing shortcuts are untouched: Cmd+K still opens Document Setup, Cmd+I imports SVG', () => {
    const settings = vi.spyOn(app.ui, 'toggleSettingsPanel').mockImplementation(() => {});
    press({ key: 'k', code: 'KeyK', ctrlKey: true });
    expect(settings).toHaveBeenCalledTimes(1);
    expect(CP.isOpen()).toBe(false);
    settings.mockRestore();
    const importSpy = vi.fn((e) => e.preventDefault());
    const btn = document.getElementById('btn-import-svg');
    btn.addEventListener('click', importSpy);
    press({ key: 'i', code: 'KeyI', ctrlKey: true });
    expect(importSpy).toHaveBeenCalledTimes(1);
    expect(CP.isOpen()).toBe(false);
  });

  test('lists live menu commands with shortcut hints and group headers', () => {
    openPalette();
    const headers = Array.from(document.querySelectorAll('.cmdk-header')).map((h) => h.textContent);
    expect(headers).toEqual(expect.arrayContaining(['Commands', 'Algorithms', 'Panels']));
    const reset = rows().find((r) => r.dataset.cmdId === 'menu:btn-reset-view');
    expect(reset.querySelector('.cmdk-label').textContent).toBe('Reset View');
    expect(reset.querySelector('.cmdk-key').textContent).toMatch(/0$/);
    expect(labels()).toContain('New layer: Flowfield');
    expect(labels().some((l) => /^(‹ |< )?Back$|No recent files/.test(l))).toBe(false);
  });

  test('typing filters, highlights the matched letters and keeps aria state in sync', () => {
    openPalette();
    type('export');
    const out = labels();
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThan(40);
    expect(out[0]).toMatch(/^Export/);
    const first = rows()[0];
    expect(Array.from(first.querySelectorAll('.cmdk-hit')).map((h) => h.textContent).join('').toLowerCase()).toBe('export');
    expect(active()).toBe(first);
    expect(input().getAttribute('aria-activedescendant')).toBe(first.id);
    type('zzzzqq');
    expect(rows()).toHaveLength(0);
    expect(document.querySelector('.cmdk-empty')).toBeTruthy();
  });

  test('disabled commands are dimmed with their reason and Enter does not run them', () => {
    app.engine.layers.length = 0;
    app.ui.refreshTopMenuItemStates();
    const spy = vi.fn();
    document.getElementById('btn-export').addEventListener('click', spy);
    openPalette();
    type('export svg');
    const row = rows().find((r) => r.dataset.cmdId === 'menu:btn-export');
    expect(row.classList.contains('is-disabled')).toBe(true);
    expect(row.getAttribute('aria-disabled')).toBe('true');
    expect(row.querySelector('.cmdk-reason').textContent).toMatch(/Add a layer/);
    row.dispatchEvent(new window.MouseEvent('mousemove', { bubbles: true }));
    expect(active()).toBe(row);
    press({ key: 'Enter' }, input());
    expect(spy).not.toHaveBeenCalled();
    expect(CP.isOpen()).toBe(true);
  });

  test('arrow keys move, Enter runs the command (spy), closes, and the command floats to Recent', () => {
    const spy = vi.fn((e) => e.preventDefault());
    document.getElementById('btn-reset-view').addEventListener('click', spy);
    openPalette();
    const before = active();
    press({ key: 'ArrowDown' }, input());
    expect(active()).not.toBe(before);
    press({ key: 'ArrowUp' }, input());
    expect(active()).toBe(before);
    type('reset view');
    expect(labels()[0]).toBe('Reset View');
    press({ key: 'Enter' }, input());
    expect(spy).toHaveBeenCalledTimes(1);
    expect(CP.isOpen()).toBe(false);
    openPalette();
    expect(document.querySelector('.cmdk-header').textContent).toBe('Recent');
    expect(rows()[0].querySelector('.cmdk-label').textContent).toBe('Reset View');
  });

  test('mouse: hover activates, click runs', () => {
    const spy = vi.fn((e) => e.preventDefault());
    document.getElementById('btn-reset-view').addEventListener('click', spy);
    openPalette();
    type('reset view');
    const row = rows()[0];
    row.dispatchEvent(new window.MouseEvent('mousemove', { bubbles: true }));
    expect(active()).toBe(row);
    row.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(CP.isOpen()).toBe(false);
  });

  test('Esc closes and restores focus to the element that had it; Tab stays inside', () => {
    const trigger = document.getElementById('btn-add-layer');
    trigger.focus();
    expect(document.activeElement).toBe(trigger);
    openPalette();
    expect(document.activeElement).toBe(input());
    const tab = press({ key: 'Tab' }, input());
    expect(root().contains(document.activeElement) || tab.defaultPrevented).toBe(true);
    const esc = press({ key: 'Escape' }, input());
    expect(esc.defaultPrevented).toBe(true);
    expect(CP.isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  test('clicking the backdrop closes it; clicking inside does not', () => {
    openPalette();
    root().dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
    expect(CP.isOpen()).toBe(true);
    document.querySelector('.cmdk-backdrop').dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
    expect(CP.isOpen()).toBe(false);
  });

  test('algorithm commands create a layer; preset commands appear for the active layer', async () => {
    const before = app.engine.layers.length;
    openPalette();
    type('new layer flowfield');
    expect(labels()[0]).toBe('New layer: Flowfield');
    press({ key: 'Enter' }, input());
    expect(app.engine.layers.length).toBe(before + 1);
    expect(app.engine.getActiveLayer().type).toBe('flowfield');
    await nextFrames();
    openPalette();
    type('preset');
    expect(labels().some((l) => l.startsWith('Preset: '))).toBe(true);
    expect(labels().some((l) => l.startsWith("Hide layer '"))).toBe(false);
    type('hide layer');
    expect(labels().some((l) => /^Hide layer '.+'$/.test(l))).toBe(true);
  });

  test('does not open over a modal dialog', () => {
    const overlay = document.getElementById('modal-overlay');
    overlay.classList.add('open');
    openPalette();
    expect(CP.isOpen()).toBe(false);
    overlay.classList.remove('open');
  });
});
