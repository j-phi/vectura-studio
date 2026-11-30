/*
 * Integration: autosave snapshot -> next-launch offer -> Recover (loads as unsaved) / Discard, and the save-failure path
 * (serialize throws: nothing is downloaded, a persistent error with Retry appears, the document stays unsaved).
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');
const { makeFakeIdb } = require('../../helpers/fake-indexeddb.js');

const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

describe('autosave recovery flow', () => {
  let runtime; let window; let app; let idb; let R;
  const boot = async () => {
    runtime = await loadVecturaRuntime({ includeRenderer: true, includeUi: true, includeApp: true, useIndexHtml: true });
    window = runtime.window;
    window.Vectura.Recovery.enabled = () => true;
    app = window.app = new window.Vectura.App();
    await tick();
    R = window.Vectura.Recovery;
  };
  // Replace the auto-attached controller with one on the shared fake IDB and a manual clock.
  const attach = (docId) => {
    app.recovery = R.attach(app, { indexedDB: () => idb, docId, coalesceMs: 60000, isOwnerAlive: async () => false });
    return app.recovery;
  };
  beforeEach(async () => { idb = makeFakeIdb(); await boot(); });
  afterEach(() => runtime?.cleanup?.());

  const makeDirty = () => {
    app.engine.addLayer('flowfield');
    app.pushHistory();
    expect(app.isDocumentDirty()).toBe(true);
  };

  test('a dirty document is snapshotted and the next session is offered it; Recover loads it as unsaved', async () => {
    const rec1 = attach('doc-1');
    makeDirty();
    app.documentName = 'Study';
    const layerCount = app.engine.layers.length;
    await rec1.flush();
    expect((await rec1.list()).length).toBe(1);

    // "Reload": a fresh app on the same database.
    await runtime.cleanup(); await boot();
    const rec2 = attach('doc-2');
    expect(app.isDocumentDirty()).toBe(false);
    const bar = await rec2.offerIfPending();
    expect(bar).toBeTruthy();
    expect(bar.textContent).toContain('Recover unsaved changes to “Study”');
    expect(bar.querySelector('[data-action="recover"]')).toBeTruthy();
    expect(bar.querySelector('[data-action="discard"]')).toBeTruthy();

    bar.querySelector('[data-action="recover"]').click();
    await tick(100);
    expect(app.engine.layers.length).toBe(layerCount);
    expect(app.isDocumentDirty()).toBe(true);
    expect(window.document.getElementById('vectura-recovery-offer')).toBeNull();
    // The consumed snapshot is replaced by one for the recovered, still-unsaved document.
    const ids = (await rec2.list()).map((m) => m.id);
    expect(ids).toEqual(['doc-2']);
    expect(await rec2.pending()).toBeNull();
  });

  test('Discard deletes the snapshot and does not offer again', async () => {
    const rec1 = attach('doc-1');
    makeDirty();
    await rec1.flush();
    await runtime.cleanup(); await boot();
    const rec2 = attach('doc-2');
    const bar = await rec2.offerIfPending();
    bar.querySelector('[data-action="discard"]').click();
    await tick(50);
    expect(window.document.getElementById('vectura-recovery-offer')).toBeNull();
    expect(await rec2.pending()).toBeNull();
  });

  test('a clean document is never snapshotted, and Save clears the snapshot', async () => {
    const rec = attach('doc-1');
    await rec.flush();
    expect((await rec.list()).length).toBe(0);
    makeDirty();
    await rec.flush();
    expect((await rec.list()).length).toBe(1);
    window.Vectura.Download = { saveBlob: () => Promise.resolve('downloaded') };
    app.ui.saveVecturaFile();
    await tick(80);
    expect(app.isDocumentDirty()).toBe(false);
    expect((await rec.list()).length).toBe(0);
  });

  test('save failure: serialize throws -> no file is produced, a persistent error with Retry shows, document stays unsaved', async () => {
    attach('doc-1');
    makeDirty();
    const saved = [];
    window.Vectura.Download = { saveBlob: (blob, name) => { saved.push(name); return Promise.resolve('downloaded'); } };
    const shown = [];
    const T = window.Vectura.UI.overlays.Toast;
    const realShow = T.show;
    T.show = (props) => { shown.push(props); return realShow.call(T, props); };
    const realBuild = app.ui.buildVecturaPayload;
    app.ui.buildVecturaPayload = () => { throw new Error('cannot serialize'); };
    const err = window.console.error; window.console.error = () => {};
    app.ui.saveVecturaFile();
    window.console.error = err;
    expect(saved).toEqual([]);
    expect(app.isDocumentDirty()).toBe(true);
    const failure = shown.find((p) => p.variant === 'danger');
    expect(failure).toBeTruthy();
    expect(failure.duration).toBe(0);
    expect(failure.action.label).toBe('Retry');
    expect(failure.message).toContain('Your file was not changed');

    // Retry succeeds once serialization works again.
    app.ui.buildVecturaPayload = realBuild;
    failure.action.onAction();
    await tick(80);
    expect(saved.length).toBe(1);
    expect(app.isDocumentDirty()).toBe(false);
  });
});
