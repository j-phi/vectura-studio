/*
 * Draft-then-refine status chip (wave 1, foundation). One small chip over the canvas:
 *   "Draft preview"  while a coarse preview is on screen,
 *   "Refining 42%"   (or "Refining…" when the job cannot report a fraction) while the full result is computed,
 *   "Ready"          briefly, then it fades out.
 * The API is keyed so several jobs can overlap; the chip shows the most advanced state of the busiest key.
 *
 *   PreviewStatus.draft(key)            coarse preview applied
 *   PreviewStatus.refine(key)           full computation started (no fraction known)
 *   PreviewStatus.progress(key, 0..1)   full computation at a fraction
 *   PreviewStatus.ready(key)            key finished (chip says Ready once nothing is left, then fades)
 *   PreviewStatus.clear(key)            key abandoned (no "Ready")
 *   PreviewStatus.track(sched, key, spec)  PreviewScheduler.request wrapper: spec.run(ctx, report) may call
 *                                       report(fraction); draft/refine/ready are driven from the job events.
 * Today only the Scene3D worker bake reports (refine/ready, no fraction); nothing else emits percentages yet.
 */
(function registerPreviewStatus(root) {
  'use strict';
  const Vectura = (root.Vectura = root.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const READY_HOLD_MS = 900;
  const FADE_MS = 400;
  const jobs = new Map(); // key -> { phase: 'draft'|'refining', fraction: number|null }
  let chip = null;
  let readyTimer = null;
  let fadeTimer = null;
  let readyShown = false;

  const compute = () => {
    let refining = null; let draft = false;
    jobs.forEach((j) => {
      if (j.phase === 'refining') {
        if (!refining) refining = { fraction: j.fraction };
        else if (Number.isFinite(j.fraction) && (!Number.isFinite(refining.fraction) || j.fraction < refining.fraction)) refining.fraction = j.fraction;
      } else draft = true;
    });
    if (refining) {
      const pct = Number.isFinite(refining.fraction) ? Math.round(Math.max(0, Math.min(1, refining.fraction)) * 100) : null;
      return { phase: 'refining', text: pct === null ? 'Refining…' : `Refining ${pct}%`, pct };
    }
    if (draft) return { phase: 'draft', text: 'Draft preview', pct: null };
    return readyShown ? { phase: 'ready', text: 'Ready', pct: null } : { phase: 'idle', text: '', pct: null };
  };

  const ensureChip = () => {
    if (chip && chip.isConnected) return chip;
    if (typeof document === 'undefined') return null;
    chip = document.getElementById('preview-status-chip');
    if (chip) return chip;
    const host = document.getElementById('viewport-container') || document.body;
    if (!host) return null;
    chip = document.createElement('div');
    chip.id = 'preview-status-chip';
    chip.className = 'preview-status-chip';
    chip.setAttribute('role', 'status');
    chip.setAttribute('aria-live', 'polite');
    chip.hidden = true;
    const dot = document.createElement('span');
    dot.className = 'preview-status-dot';
    dot.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'preview-status-text';
    chip.append(dot, text);
    host.appendChild(chip);
    return chip;
  };

  const paint = () => {
    const state = compute();
    listeners.forEach((fn) => { try { fn(state); } catch (_) { /* a listener must not break the chip */ } });
    const el = ensureChip();
    if (!el) return;
    el.dataset.phase = state.phase;
    if (state.pct !== null) el.dataset.pct = String(state.pct); else delete el.dataset.pct;
    el.querySelector('.preview-status-text').textContent = state.text;
    el.classList.remove('is-fading');
    el.hidden = state.phase === 'idle';
  };

  const cancelTimers = () => {
    if (readyTimer) { clearTimeout(readyTimer); readyTimer = null; }
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null; }
  };

  const listeners = new Set();

  const set = (key, phase, fraction) => {
    cancelTimers();
    readyShown = false;
    jobs.set(key, { phase, fraction: Number.isFinite(fraction) ? fraction : null });
    paint();
  };

  const finish = (key, showReady) => {
    const had = jobs.delete(key);
    if (jobs.size) { paint(); return; }
    if (!had || !showReady) { cancelTimers(); readyShown = false; paint(); return; }
    cancelTimers();
    readyShown = true;
    paint();
    readyTimer = setTimeout(() => {
      readyTimer = null;
      const el = ensureChip();
      if (el) el.classList.add('is-fading');
      fadeTimer = setTimeout(() => { fadeTimer = null; readyShown = false; paint(); }, FADE_MS);
    }, READY_HOLD_MS);
  };

  const PreviewStatus = {
    draft: (key) => { const cur = jobs.get(key); if (cur && cur.phase === 'refining') return; set(key, 'draft', null); },
    refine: (key) => set(key, 'refining', null),
    progress: (key, fraction) => set(key, 'refining', fraction),
    ready: (key) => finish(key, true),
    clear: (key) => finish(key, false),
    has: (key) => jobs.has(key),
    /** After an engine pass: a layer (or its scene) whose ink came from a draft tier shows the chip; a full pass settles it. */
    syncLayer(engine, layer) {
      if (!layer) return;
      let owner = layer;
      try { if (!layer.isGroup && engine && typeof engine._sceneOwnerGroup === 'function') owner = engine._sceneOwnerGroup(layer) || layer; } catch (_) { owner = layer; }
      const key = owner.type === 'scene3d' ? `scene:${owner.id}` : `layer:${owner.id}`;
      if (owner._pathsFromDraft === true || layer._pathsFromDraft === true) PreviewStatus.draft(key);
      else if (jobs.has(key) && jobs.get(key).phase === 'draft') PreviewStatus.ready(key);
    },
    state: compute,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    reset() { jobs.clear(); cancelTimers(); readyShown = false; paint(); },
    track(sched, key, spec = {}) {
      const S = PreviewStatus;
      const report = (f) => S.progress(key, f);
      const handle = sched.request(key, {
        delayMs: spec.delayMs,
        draft: spec.draft,
        run: (ctx) => { S.refine(key); return spec.run(ctx, report); },
        onDraft: (r) => { S.draft(key); if (spec.onDraft) spec.onDraft(r); },
        onResult: (r) => { if (spec.onResult) spec.onResult(r); S.ready(key); },
        onError: (e) => { S.clear(key); if (spec.onError) spec.onError(e); },
      });
      handle.promise.then((r) => { if (r && r.status === 'cancelled') S.clear(key); });
      return handle;
    },
    READY_HOLD_MS,
    FADE_MS,
  };

  UI.PreviewStatus = PreviewStatus;
  if (typeof module !== 'undefined' && module.exports) module.exports = PreviewStatus;
}(typeof window !== 'undefined' ? window : globalThis));
