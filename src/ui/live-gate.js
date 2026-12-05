/*
 * Live / Generate gate (wave 1, foundation). Heavy algorithms (Vectura.HEAVY_ALGORITHMS) get a "Live"
 * switch in the Algorithm Configuration panel. Live on (the default) is today's behavior. With Live off,
 * App.regen() is intercepted: the edit is kept, the layer is flagged "pending", and the canvas keeps its last
 * result until Generate (button, or G outside a text field) runs one regeneration.
 *
 * State is per layer id and session-only: it is not saved in the document (there is no clean per-layer
 * UI-state slot in the file format, and a reopened document should come up Live and in sync).
 * A layer with no geometry yet is never held, so adding a layer or switching algorithm still draws.
 */
(function registerLiveGate(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const off = new Set();      // layer ids with Live switched off
  const pending = new Set();  // layer ids with edits waiting for Generate

  const isHeavy = (type) => (Vectura.HEAVY_ALGORITHMS || []).includes(type);
  const idOf = (layer) => (layer && layer.id != null ? layer.id : layer);
  const isLive = (layer) => !off.has(idOf(layer));
  const hasPending = (layer) => pending.has(idOf(layer));
  const hasGeometry = (layer) => !!layer && (
    (Array.isArray(layer.paths) && layer.paths.length > 0)
    || (Array.isArray(layer.scenePaths) && layer.scenePaths.length > 0)
  );
  const activeLayer = (app) => (app && app.engine && app.engine.getActiveLayer ? app.engine.getActiveLayer() : null);

  const refreshUi = () => {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.live-gate').forEach((el) => {
      const id = el.dataset.layerId;
      const live = !off.has(id);
      const pend = pending.has(id);
      el.classList.toggle('is-pending', pend);
      const sw = el.querySelector('.live-gate-switch');
      if (sw) {
        sw.setAttribute('aria-checked', live ? 'true' : 'false');
        sw.classList.toggle('is-on', live);
        const box = sw.querySelector('input[type="checkbox"]');
        if (box) box.checked = live;
      }
      const btn = el.querySelector('.live-gate-generate');
      if (btn) {
        btn.hidden = live;
        btn.disabled = !pend;
        btn.classList.toggle('is-attention', pend);
        btn.title = pend
          ? 'Apply the pending changes: one regeneration with the current settings (G)'
          : 'Nothing to apply yet. Change a setting, then press Generate (G)';
      }
      const note = el.querySelector('.live-gate-pending');
      if (note) note.hidden = live || !pend;
      // Live off with nothing queued: say what the switch did, so the paused state is not silent.
      const hint = el.querySelector('.live-gate-hint');
      if (hint) hint.hidden = live || pend;
    });
  };

  /** Called first thing in App.regen. True means "swallow this regen". `options.force` always runs. */
  const defer = (app, options) => {
    if (options && options.force === true) return false;
    const layer = activeLayer(app);
    if (!layer || !isHeavy(layer.type) || isLive(layer) || !hasGeometry(layer)) return false;
    pending.add(layer.id);
    refreshUi();
    return true;
  };

  const generate = (app) => {
    const layer = activeLayer(app);
    if (!layer) return false;
    pending.delete(layer.id);
    app.regen({ force: true });
    refreshUi();
    return true;
  };

  const setLive = (app, layer, live) => {
    if (!layer) return;
    if (live) {
      off.delete(layer.id);
      const had = pending.delete(layer.id);
      if (had && app) app.regen({ force: true });
    } else {
      off.add(layer.id);
    }
    refreshUi();
  };

  /** G with focus outside a text field: one regeneration for the active heavy layer with Live off. */
  const handleKey = (ui, e) => {
    if (!e || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || String(e.key).toLowerCase() !== 'g') return false;
    const layer = activeLayer(ui && ui.app);
    if (!layer || !isHeavy(layer.type) || isLive(layer)) return false;
    return generate(ui.app);
  };

  /** Builds the switch row for `layer` and prepends it to `container`. No-op for non-heavy algorithms. */
  const mount = (ui, container, layer) => {
    if (!container || !layer || !isHeavy(layer.type)) return null;
    const doc = container.ownerDocument || document;
    const wrap = doc.createElement('div');
    wrap.className = 'live-gate';
    wrap.dataset.layerId = layer.id;

    // The switch is the shared pill toggle (.sw-toggle: label + hidden checkbox + track + thumb), the same one the
    // parameter rows use. A bare <button> styled as a pill was squared up by the touch 44 px button floor and drew as
    // a circle whose knob slid around inside it.
    const label = doc.createElement('span');
    label.className = 'live-gate-label';
    label.textContent = 'Live';
    const sw = doc.createElement('label');
    sw.className = 'sw-toggle live-gate-switch';
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-label', 'Live preview: regenerate after every edit');
    sw.title = 'On: every edit regenerates right away. Off: edits wait until you press Generate (G).';
    const box = doc.createElement('input');
    box.type = 'checkbox';
    box.setAttribute('aria-label', 'Live preview: regenerate after every edit');
    box.checked = isLive(layer);
    const track = doc.createElement('span');
    track.className = 'sw-track';
    const thumb = doc.createElement('span');
    thumb.className = 'sw-thumb';
    sw.append(box, track, thumb);
    box.addEventListener('change', () => setLive(ui.app, layer, box.checked));
    // A click on the visible "Live" word flips the switch too.
    label.addEventListener('click', () => box.click());

    const hint = doc.createElement('span');
    hint.className = 'live-gate-hint';
    hint.setAttribute('role', 'status');
    hint.textContent = 'Paused until Generate';
    const note = doc.createElement('span');
    note.className = 'live-gate-pending';
    note.setAttribute('role', 'status');
    note.textContent = 'Pending changes';
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'live-gate-generate';
    btn.textContent = 'Generate';
    btn.title = 'Run one regeneration with the current settings (G)';
    btn.addEventListener('click', () => generate(ui.app));

    wrap.append(label, sw, hint, note, btn);
    container.insertBefore(wrap, container.firstChild);
    refreshUi();
    return wrap;
  };

  const reset = () => { off.clear(); pending.clear(); };

  const LiveGate = { isHeavy, isLive, hasPending, defer, generate, setLive, handleKey, mount, reset };
  Vectura.LiveGate = LiveGate;
  UI.LiveGate = LiveGate;
  if (typeof module !== 'undefined' && module.exports) module.exports = LiveGate;
}(typeof window !== 'undefined' ? window : globalThis));
