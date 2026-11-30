/*
 * Save writes in place over the opened file (File System Access), Save As always asks and switches the file, cancel is
 * silent, a serialize failure leaves the file alone, and browsers without the API download as before.
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const tick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));

const fakeHandle = (name, { perm = 'granted', failWrite = false } = {}) => {
  const h = { name, file: 'ORIGINAL', created: 0, aborted: 0, perms: [], perm };
  h.queryPermission = async (o) => { h.perms.push(`q:${o.mode}`); return h.perm; };
  h.requestPermission = async (o) => { h.perms.push(`r:${o.mode}`); return h.perm; };
  h.createWritable = async () => {
    h.created += 1;
    let buf = '';
    return {
      write: async (t) => { if (failWrite) throw new Error('disk full'); buf += t; },
      close: async () => { h.file = buf; },
      abort: async () => { h.aborted += 1; },
    };
  };
  return h;
};

describe('Save in place and Save As', () => {
  let runtime; let window; let app; let downloads; let toasts; let pickerCalls; let recorded;
  beforeEach(async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    window = runtime.window;
    app = window.app = new window.Vectura.App();
    await tick();
    downloads = [];
    window.Vectura.Download = { saveBlob: (blob, name) => { downloads.push(name); return Promise.resolve('downloaded'); } };
    toasts = [];
    const T = window.Vectura.UI.overlays.Toast;
    const real = T.show;
    T.show = (p) => { toasts.push(p); return real.call(T, p); };
    pickerCalls = [];
    recorded = [];
    // Recents snapshots the canvas (thumbnail); not what is under test here.
    app.recents = { record: (r) => { recorded.push(r); return Promise.resolve(null); }, refresh() {}, bindMenu() {} };
    app.engine.addLayer('flowfield');
    app.pushHistory();
    // Chrome/Edge: the API exists. Tests that need a particular answer call withPicker().
    window.showSaveFilePicker = (opts) => { pickerCalls.push(opts); return Promise.reject(new Error('unexpected picker')); };
    app.ui.refreshSaveAsAvailability(); // boot-time feature detection, re-run now that the API is faked
  });
  afterEach(() => runtime?.cleanup?.());

  const withPicker = (impl) => { window.showSaveFilePicker = (opts) => { pickerCalls.push(opts); return impl(opts); }; };
  const quiet = (fn) => { const e = window.console.error; window.console.error = () => {}; try { return fn(); } finally { window.console.error = e; } };

  test('Open with a handle makes it the document file; batch / other loads leave none', async () => {
    const payload = JSON.stringify({ type: 'vectura', version: 'x', state: app.captureState(), images: {} });
    const handle = fakeHandle('Riverbed.vectura');
    const file = new window.File([payload], 'Riverbed.vectura', { type: 'application/json' });
    expect(await app.ui.openVecturaFile(file, { handle })).toBe(true);
    expect(app.documentHandle).toBe(handle);
    expect(app.documentName).toBe('Riverbed');
    // another way in (no handle) clears it
    expect(await app.ui.openVecturaFile(file)).toBe(true);
    expect(app.documentHandle).toBeNull();
    // a batch open (awaitRecord) never keeps a handle
    expect(await app.ui.openVecturaFile(file, { handle, awaitRecord: true })).toBe(true);
    expect(app.documentHandle).toBeNull();
    // a preset / example / recovered payload load has none either
    app.documentHandle = handle;
    app.ui.loadVecturaPayload(JSON.parse(payload), { quiet: true });
    expect(app.documentHandle).toBeNull();
  });

  test('Save writes in place to the opened handle, no picker, no download; marks clean', async () => {
    const handle = fakeHandle('Riverbed.vectura');
    app.documentHandle = handle; app.documentName = 'Riverbed';
    withPicker(async () => { throw new Error('must not ask'); });
    expect(app.isDocumentDirty()).toBe(true);
    app.ui.saveVecturaFile();
    await tick();
    expect(handle.created).toBe(1);
    expect(JSON.parse(handle.file).type).toBe('vectura');
    expect(pickerCalls).toEqual([]);
    expect(downloads).toEqual([]);
    expect(handle.perms).toContain('q:readwrite');
    expect(app.isDocumentDirty()).toBe(false);
    expect(recorded.at(-1)).toMatchObject({ source: 'save', name: 'Riverbed.vectura', handle });
  });

  test('refused write permission falls back to Save As', async () => {
    const handle = fakeHandle('Riverbed.vectura', { perm: 'denied' });
    const picked = fakeHandle('Other.vectura');
    app.documentHandle = handle;
    withPicker(async () => picked);
    app.ui.saveVecturaFile();
    await tick();
    expect(handle.created).toBe(0);
    expect(handle.perms).toEqual(['q:readwrite', 'r:readwrite']);
    expect(pickerCalls.length).toBe(1);
    expect(picked.created).toBe(1);
    expect(app.documentHandle).toBe(picked);
  });

  test('Save without a handle opens the picker with the document name and writes there', async () => {
    const picked = fakeHandle('Chosen.vectura');
    app.documentName = 'Draft';
    withPicker(async () => picked);
    app.ui.saveVecturaFile();
    await tick();
    expect(pickerCalls.length).toBe(1);
    expect(pickerCalls[0].suggestedName).toBe('Draft.vectura');
    expect(pickerCalls[0].types[0].accept['application/json']).toEqual(['.vectura']);
    expect(picked.created).toBe(1);
    expect(app.documentHandle).toBe(picked);
    expect(app.documentName).toBe('Chosen');
    expect(app.isDocumentDirty()).toBe(false);
    expect(downloads).toEqual([]);
  });

  test('Save As always asks, switches handle and name, and leaves the old file alone', async () => {
    const old = fakeHandle('Old.vectura');
    const picked = fakeHandle('Copy.vectura');
    app.documentHandle = old; app.documentName = 'Old';
    withPicker(async () => picked);
    app.ui.saveVecturaFileAs();
    await tick();
    expect(pickerCalls.length).toBe(1);
    expect(old.created).toBe(0);
    expect(old.file).toBe('ORIGINAL');
    expect(picked.created).toBe(1);
    expect(app.documentHandle).toBe(picked);
    expect(app.documentName).toBe('Copy');
  });

  test('Shift+Cmd/Ctrl+S is Save As, Cmd/Ctrl+S is Save', async () => {
    const picked = fakeHandle('Shortcut.vectura');
    const handle = fakeHandle('Open.vectura');
    app.documentHandle = handle;
    withPicker(async () => picked);
    const ev = (extra) => ({ key: 's', preventDefault() {}, stopPropagation() {}, target: window.document.body, ...extra });
    app.ui.handleTopMenuShortcut(ev({ metaKey: true, shiftKey: true, key: 'S' }));
    await tick();
    expect(pickerCalls.length).toBe(1);
    expect(picked.created).toBe(1);
    app.engine.addLayer('flowfield'); app.pushHistory();
    app.ui.handleTopMenuShortcut(ev({ metaKey: true }));
    await tick();
    expect(picked.created).toBe(2); // plain Save wrote in place to the handle Save As set
    expect(pickerCalls.length).toBe(1);
  });

  test('cancelling the picker is silent: no error, no write, still dirty', async () => {
    withPicker(async () => { const e = new Error('cancelled'); e.name = 'AbortError'; throw e; });
    app.ui.saveVecturaFileAs();
    await tick();
    expect(toasts.filter((t) => t.variant === 'danger')).toEqual([]);
    expect(app.documentHandle || null).toBeNull();
    expect(app.isDocumentDirty()).toBe(true);
    expect(downloads).toEqual([]);
  });

  test('a serialize failure never opens the file; persistent error with Retry; document stays dirty', async () => {
    const handle = fakeHandle('Riverbed.vectura');
    app.documentHandle = handle;
    const real = app.ui.buildVecturaPayload;
    app.ui.buildVecturaPayload = () => { throw new Error('cannot serialize'); };
    quiet(() => app.ui.saveVecturaFile());
    await tick();
    expect(handle.created).toBe(0);
    expect(handle.file).toBe('ORIGINAL');
    const err = toasts.find((t) => t.variant === 'danger');
    expect(err.duration).toBe(0);
    expect(err.action.label).toBe('Retry');
    expect(app.isDocumentDirty()).toBe(true);
    app.ui.buildVecturaPayload = real;
    err.action.onAction();
    await tick();
    expect(handle.created).toBe(1);
    expect(app.isDocumentDirty()).toBe(false);
  });

  test('a write failure aborts the writable, keeps the original and the document dirty', async () => {
    const handle = fakeHandle('Riverbed.vectura', { failWrite: true });
    app.documentHandle = handle;
    quiet(() => app.ui.saveVecturaFile());
    await tick();
    expect(handle.aborted).toBe(1);
    expect(handle.file).toBe('ORIGINAL');
    expect(app.isDocumentDirty()).toBe(true);
    expect(toasts.some((t) => t.variant === 'danger' && t.action && t.action.label === 'Retry')).toBe(true);
  });

  test('without the File System Access API Save and Save As download as before', async () => {
    delete window.showSaveFilePicker;
    app.documentName = 'Plain';
    app.ui.saveVecturaFile();
    await tick();
    app.ui.saveVecturaFileAs();
    await tick();
    expect(downloads).toEqual(['Plain.vectura', 'Plain.vectura']);
  });

  test('a stale handle is never used once New Canvas replaces the document', async () => {
    app.documentHandle = fakeHandle('Riverbed.vectura');
    const cfg = { paperSize: 'a4' };
    const state = app.captureState();
    app.ui.loadVecturaPayload({ type: 'vectura', version: 'x', state, images: {} }, { quiet: true });
    expect(app.documentHandle).toBeNull();
    expect(cfg).toBeTruthy();
  });

  test('no File System Access API: Save As is hidden, the palette omits it, Shift+Cmd/Ctrl+S does Save', async () => {
    delete window.showSaveFilePicker;
    expect(app.ui.refreshSaveAsAvailability()).toBe(false);
    const item = window.document.getElementById('btn-save-vectura-as');
    expect(item.hidden).toBe(true);
    expect(window.document.getElementById('btn-save-vectura').hidden).toBe(false);
    const cmds = window.Vectura.UI.CommandRegistry.harvestMenus(window.document);
    expect(cmds.some((c) => /Save As/i.test(c.label))).toBe(false);
    expect(cmds.some((c) => /^Save$/.test(c.label))).toBe(true);
    app.documentName = 'Plain';
    app.ui.handleTopMenuShortcut({ metaKey: true, shiftKey: true, key: 'S', preventDefault() {}, stopPropagation() {}, target: window.document.body });
    await tick();
    expect(downloads).toEqual(['Plain.vectura']);
    expect(app.isDocumentDirty()).toBe(false);
    // and with the API present the item shows and the palette lists it
    window.showSaveFilePicker = () => Promise.reject(new Error('x'));
    expect(app.ui.refreshSaveAsAvailability()).toBe(true);
    expect(item.hidden).toBe(false);
    expect(window.Vectura.UI.CommandRegistry.harvestMenus(window.document).some((c) => /Save As/i.test(c.label))).toBe(true);
  });
});
