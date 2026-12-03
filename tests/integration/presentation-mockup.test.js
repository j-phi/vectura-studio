/*
 * Mockup studio (w3-presentation): View > Mockup Studio opens a dialog; scene/backdrop/colour/light controls
 * change the options the renderer reads; Esc closes. Full app stack in JSDOM (no canvas backend, so pixels are
 * checked in the Playwright e2e and the live run).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('Mockup studio dialog', () => {
  let runtime; let window; let document; let app; let M;
  const $ = (id) => document.getElementById(id);

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    M = window.Vectura.UI.Mockup;
    M.init(app);
    await wait(60);
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('the View menu has the entry and the dialog is closed until asked for', () => {
    expect($('btn-view-mockup-studio')).toBeTruthy();
    expect(M.isOpen()).toBe(false);
    expect($('mockup-studio')).toBeNull();
  });

  test('clicking the menu item opens the dialog with five scenes and four backdrops', async () => {
    $('btn-view-mockup-studio').click();
    await wait(30);
    expect(M.isOpen()).toBe(true);
    const dlg = $('mockup-studio');
    expect(dlg.hidden).toBe(false);
    expect(dlg.getAttribute('role')).toBe('dialog');
    expect($('mockup-scene').options).toHaveLength(5);
    expect($('mockup-backdrop').options).toHaveLength(4);
    expect(document.body.classList.contains('mockup-open')).toBe(true);
  });

  test('mat colour shows only for the framed scene, curl only for loose paper', () => {
    const sel = $('mockup-scene');
    const mat = Array.from(document.querySelectorAll('.mock-row')).find((r) => r.textContent.startsWith('Mat'));
    const curl = Array.from(document.querySelectorAll('.mock-row')).find((r) => r.textContent.startsWith('Paper curl'));
    sel.value = 'paper'; sel.dispatchEvent(new window.Event('change'));
    return wait(40).then(() => {
      expect(M.state().scene).toBe('paper');
      expect(curl.hidden).toBe(false);
      expect(mat.hidden).toBe(true);
      sel.value = 'framed'; sel.dispatchEvent(new window.Event('change'));
      return wait(40);
    }).then(() => {
      expect(mat.hidden).toBe(false);
      expect(curl.hidden).toBe(true);
    });
  });

  test('wall colour hides on the wood backdrop', async () => {
    const bd = $('mockup-backdrop');
    const wall = Array.from(document.querySelectorAll('.mock-row')).find((r) => r.textContent.startsWith('Wall'));
    bd.value = 'wood'; bd.dispatchEvent(new window.Event('change'));
    await wait(40);
    expect(wall.hidden).toBe(true);
    bd.value = 'plaster'; bd.dispatchEvent(new window.Event('change'));
    await wait(40);
    expect(wall.hidden).toBe(false);
  });

  test('arrow keys on the light handle move the key light and clamp to the picture', () => {
    const h = $('mockup-light');
    const x0 = M.state().light.x;
    h.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(M.state().light.x).toBeGreaterThan(x0);
    for (let i = 0; i < 30; i += 1) h.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }));
    expect(M.state().light.x).toBe(0);
  });

  test('Escape closes the dialog and returns the page to normal', () => {
    $('mockup-studio').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(M.isOpen()).toBe(false);
    expect($('mockup-studio').hidden).toBe(true);
    expect(document.body.classList.contains('mockup-open')).toBe(false);
  });
});
