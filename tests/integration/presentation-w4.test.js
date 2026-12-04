/*
 * Presentation wave 4 (w4-presentation): Gallery as editable copies, and the Generator field guide.
 * Full app stack in JSDOM. The preview pixels are checked in the live run; here we check data, wiring and the
 * copy contract (the source project is never changed).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('Gallery and Generator field guide', () => {
  let runtime; let window; let document; let app; let Gallery; let Guide; let V;
  const $ = (id) => document.getElementById(id);

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    V = window.Vectura;
    Gallery = V.UI.Gallery;
    Guide = V.UI.FieldGuide;
    Gallery.init(app);
    Guide.init(app);
    await wait(60);
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  describe('Gallery', () => {
    test('the View menu has the entry and the dialog is closed until asked for', () => {
      expect($('btn-view-gallery')).toBeTruthy();
      expect(Gallery.isOpen()).toBe(false);
      expect($('gallery-dialog')).toBeNull();
    });

    test('items are full projects with a title; preset items resolve to real bundled presets', () => {
      const list = Gallery.items();
      expect(list.length).toBeGreaterThanOrEqual(8);
      list.forEach((it) => expect(it.title.length).toBeGreaterThan(0));
      const ids = list.map((it) => it.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(list.some((it) => it.kind === 'file')).toBe(true);
      expect(list.some((it) => it.kind === 'preset')).toBe(true);
    });

    test('clicking the menu item opens a dialog with one open-copy button per item', async () => {
      $('btn-view-gallery').click();
      await wait(30);
      expect(Gallery.isOpen()).toBe(true);
      const dlg = $('gallery-dialog');
      expect(dlg.hidden).toBe(false);
      expect(dlg.getAttribute('role')).toBe('dialog');
      const buttons = dlg.querySelectorAll('[data-action="open-copy"]');
      expect(buttons.length).toBe(Gallery.items().length);
      expect(buttons[0].textContent).toBe('Open an editable copy');
    });

    test('Escape closes the dialog', () => {
      $('gallery-dialog').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(Gallery.isOpen()).toBe(false);
      expect($('gallery-dialog').hidden).toBe(true);
    });

    let confirm;
    beforeAll(() => { confirm = vi.spyOn(app, 'confirmDiscardChanges').mockResolvedValue(true); });
    afterAll(() => { confirm.mockRestore(); });

    test('a cancelled discard prompt opens nothing and leaves the document alone', async () => {
      const fileItem = Gallery.items().find((it) => it.kind === 'file');
      Gallery.setLoader(async () => { throw new Error('must not load'); });
      confirm.mockResolvedValueOnce(false);
      const name = app.documentName;
      expect(await Gallery.openCopy(fileItem.id)).toBe(false);
      expect(app.documentName).toBe(name);
      Gallery.setLoader(null);
    });

    test('opening a copy loads a detached, unsaved "<title> copy" and never changes the source', async () => {
      const fileItem = Gallery.items().find((it) => it.kind === 'file');
      // A tiny project served by the loader (a real 3-layer file is exercised in the live run).
      const eng = new V.VectorEngine();
      eng.setProfile(V.SETTINGS.paperSize);
      const lid = eng.addLayer('spiral');
      const src = { type: 'vectura', version: '1', state: { engine: eng.exportState(), settings: JSON.parse(JSON.stringify({ paperSize: V.SETTINGS.paperSize, paperOrientation: V.SETTINGS.paperOrientation })) } };
      src.state.engine.layers.find((l) => l.id === lid).params.rings = 7;
      Gallery.setLoader(async () => src);
      const before = JSON.stringify(src);

      const ok = await Gallery.openCopy(fileItem.id);
      expect(ok).toBe(true);
      expect(JSON.stringify(src)).toBe(before);
      expect(app.documentName).toMatch(/ copy$/);
      expect(app.currentRecentId).toBeNull();
      expect(app.documentHandle).toBeNull();
      const layer = app.engine.layers.find((l) => l.type === 'spiral');
      expect(layer).toBeTruthy(); // still the generator layer, controls live
      expect(layer.params.rings).toBe(7);

      // Edit the copy, then open again: the source still gives the original value.
      layer.params.rings = 31;
      expect(Gallery.copyOf(src)).not.toBe(src);
      const ok2 = await Gallery.openCopy(fileItem.id);
      expect(ok2).toBe(true);
      expect(app.engine.layers.find((l) => l.type === 'spiral').params.rings).toBe(7);
      expect(JSON.stringify(src)).toBe(before);
      Gallery.setLoader(null);
    });

    test('a preset item opens as a one-layer editable copy', async () => {
      const presetItem = Gallery.items().find((it) => it.kind === 'preset');
      const ok = await Gallery.openCopy(presetItem.id);
      expect(ok).toBe(true);
      expect(app.documentName).toBe(`${presetItem.title} copy`);
      expect(app.engine.layers.some((l) => !l.isGroup)).toBe(true);
    });

    test('a failed load reports it and opens nothing', async () => {
      const fileItem = Gallery.items().find((it) => it.kind === 'file');
      Gallery.setLoader(async () => { throw new Error('offline'); });
      const name = app.documentName;
      expect(await Gallery.openCopy(fileItem.id)).toBe(false);
      expect(app.documentName).toBe(name);
      Gallery.setLoader(null);
    });
  });

  describe('Generator field guide', () => {
    test('there is one entry per drawable generator and per effect type, each with a blurb and a valid badge', () => {
      const entries = Guide.entries();
      const gens = V.UI.utils.getDrawableAlgorithmOptions().map((o) => o.type);
      gens.forEach((t) => expect(entries.some((e) => e.kind === 'generator' && e.type === t)).toBe(true));
      V.EFFECTS_CONFIG.types.forEach((t) => expect(entries.some((e) => e.kind === 'effect' && e.type === t)).toBe(true));
      // Every effect has its own blurb (not the fallback line).
      entries.filter((e) => e.kind === 'effect').forEach((e) => expect(e.blurb).not.toBe(V.PRESENTATION_W4.guide.fallbackBlurb));
      const badges = Object.keys(V.PRESENTATION_W4.guide.badges);
      entries.forEach((e) => {
        expect(e.blurb.length).toBeGreaterThan(5);
        expect(badges).toContain(e.badge);
      });
      // Generator blurbs come from descriptions.js (the first sentence).
      const wave = entries.find((e) => e.type === 'wavetable');
      expect(V.DESCRIPTIONS.wavetable.startsWith(wave.blurb.replace(/…$/, ''))).toBe(true);
    });

    test('search needs every word; kind and stability filters narrow the list', () => {
      const entries = Guide.entries();
      const hit = Guide.search(entries, { query: 'ripple' });
      expect(hit.some((e) => e.type === 'ripple')).toBe(true);
      expect(Guide.search(entries, { query: 'zzzqqq' })).toHaveLength(0);
      const both = Guide.search(entries, { query: 'spiral rings' });
      both.forEach((e) => expect(`${e.label} ${e.type} ${e.blurb}`.toLowerCase()).toMatch(/spiral[\s\S]*rings|rings[\s\S]*spiral/));
      expect(Guide.search(entries, { kind: 'effect' }).every((e) => e.kind === 'effect')).toBe(true);
      const exp = Guide.search(entries, { badge: 'experimental' });
      expect(exp.length).toBeGreaterThan(0);
      expect(exp.every((e) => e.badge === 'experimental')).toBe(true);
      expect(Guide.search(entries, { query: 'beta', kind: 'effect' }).every((e) => e.badge === 'beta')).toBe(true);
    });

    test('the dialog opens from the menu, filters as you type, and Add layer adds a generator layer', async () => {
      $('btn-view-field-guide').click();
      await wait(30);
      expect(Guide.isOpen()).toBe(true);
      const cards = () => document.querySelectorAll('#field-guide-list .pw4-guide-card');
      expect(cards().length).toBe(Guide.entries().length);
      const q = $('field-guide-search');
      q.value = 'ripple';
      q.dispatchEvent(new window.Event('input'));
      expect(cards().length).toBeLessThan(Guide.entries().length);
      expect(document.querySelector('#field-guide-list [data-type="ripple"]')).toBeTruthy();
      expect($('field-guide-kind').value).toBe('all');
      q.value = 'spiral';
      q.dispatchEvent(new window.Event('input'));
      const card = document.querySelector('#field-guide-list [data-kind="generator"][data-type="spiral"]');
      expect(card).toBeTruthy();
      expect(card.querySelector('.pw4-badge').textContent).toBeTruthy();
      const before = app.engine.layers.length;
      card.querySelector('[data-action="add-layer"]').click();
      expect(app.engine.layers.length).toBe(before + 1);
      expect(Guide.isOpen()).toBe(false);
    });

    test('an empty result says so', async () => {
      Guide.open();
      const q = $('field-guide-search');
      q.value = 'zzzqqq';
      q.dispatchEvent(new window.Event('input'));
      expect(document.querySelector('#field-guide-list .pw4-empty')).toBeTruthy();
      $('field-guide').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(Guide.isOpen()).toBe(false);
    });
  });
});
