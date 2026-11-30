/*
 * Help > About panel (src/ui/modals/about.js). Pins the contract:
 *   - the version shown is Vectura.APP_VERSION (synced from package.json, which is what GitHub main ships);
 *   - the panel links to the GitHub repo and credits j-phi for personal use;
 *   - the wordmark reads "VECTURA.STUDIO" with no space before the period;
 *   - Shift+Click on the wordmark toggles the native panel to the retro splash and back;
 *     a plain click does not;
 *   - Esc closes it and stops the header animation.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILES = ['src/config/version.js', 'src/config/about.js', 'src/ui/input-modifiers.js', 'src/ui/overlays/modal.js', 'src/ui/modals/about.js'];

describe('Help > About panel', () => {
  let dom;
  let win;
  let About;

  beforeEach(() => {
    dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
    win = dom.window;
    const ctx = dom.getInternalVMContext();
    for (const rel of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
    win.Vectura.APP_VERSION = '9.8.76';
    About = win.Vectura.UI.Modals.About;
  });
  afterEach(() => { try { About?.close(); } catch (_) { /* noop */ } win?.close?.(); });

  const panel = () => win.document.querySelector('.about-panel');
  const wordmark = () => win.document.querySelector('.about-panel [data-about-wordmark]');
  const shiftClick = (el, shiftKey = true) => el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey }));

  it('opens the native variant with the live APP_VERSION, the repo link and the credit', () => {
    About.open();
    expect(About.isOpen()).toBe(true);
    expect(panel().dataset.variant).toBe('native');
    expect(panel().textContent).toContain('9.8.76');
    const link = win.document.querySelector('.about-panel a[href="https://github.com/j-phi/vectura-studio"]');
    expect(link).not.toBeNull();
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(panel().textContent).toMatch(/Developed by j-phi for personal use/);
  });

  it('writes the wordmark as VECTURA.STUDIO with no space before the period', () => {
    About.open();
    expect(wordmark().textContent).toBe('VECTURA.STUDIO');
  });

  it('Shift+Click on the wordmark toggles to the retro splash and back; a plain click does nothing', () => {
    About.open();
    shiftClick(wordmark(), false);
    expect(panel().dataset.variant).toBe('native');
    shiftClick(wordmark());
    expect(panel().dataset.variant).toBe('retro');
    expect(wordmark().textContent).toBe('Vectura Studio');
    expect(panel().textContent).toContain('9.8.76');
    expect(win.document.querySelector('.about-panel a[href="https://github.com/j-phi/vectura-studio"]')).not.toBeNull();
    expect(panel().textContent).toMatch(/j-phi/);
    shiftClick(wordmark());
    expect(panel().dataset.variant).toBe('native');
    expect(win.document.querySelectorAll('.about-panel')).toHaveLength(1);
  });

  it('Esc closes the panel and stops the header animation', () => {
    About.open();
    expect(About._isAnimating()).toBe(true);
    win.document.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(About.isOpen()).toBe(false);
    expect(About._isAnimating()).toBe(false);
  });

  it('reopens on the native variant after closing from the retro one', () => {
    About.open();
    shiftClick(wordmark());
    About.close();
    About.open();
    expect(panel().dataset.variant).toBe('native');
  });
});
