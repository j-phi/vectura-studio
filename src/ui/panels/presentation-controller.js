/*
 * Presentation controller (snapshot sequence). window.Vectura.UI.PresentationController
 *
 * Owns the document's snapshot sequence and everything that touches the live document:
 *   capture()                          add a whole-document frame (with a small thumbnail)
 *   remove/rename/move/setDuration     edit the strip
 *   setEasing / setLoop
 *   play() / stop()                    play with interpolation; stop restores the user's document exactly
 *   exportAnimated()                   render the sequence through the Animated SVG export
 *   toPayload() / loadFromPayload(raw) the optional `presentation` field of a .vectura file
 *
 * Playback never writes history and never marks the document dirty: the document the user had is captured
 * before the first frame and put back (App#applyState) when playback stops, ends, or the document is replaced.
 * The core maths lives in src/core/snapshot-sequence.js; limits and choice lists in src/config/presentation.js.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};

  const cfg = () => Vectura.PRESENTATION_CONFIG;
  const Seq = () => Vectura.SnapshotSequence;
  const toast = (msg, kind, ms) => {
    try { if (UI.toast) UI.toast(msg, kind, ms); else if (Vectura.toast) Vectura.toast(msg, kind, ms); } catch { /* a missing toast never blocks */ }
  };

  const THUMB_W = 176;

  function create(app) {
    const listeners = new Set();
    let sequence = Seq().createSequence();
    let playing = false;
    let busy = false; // an export is stepping through frames
    let cancelled = false; // the document was replaced during an export: stop and restore nothing
    let saved = null; // the user's document, captured before playback or export
    let raf = null;
    let startedAt = 0;
    let lastDrawAt = 0;
    let lastPenKey = null;
    let keyGuard = null;
    let progress = 0; // 0..1 of the current pass, for the strip's playhead

    const settings = () => Vectura.SETTINGS || {};
    const emit = () => listeners.forEach((fn) => { try { fn(); } catch (err) { if (G.console) G.console.error(err); } });
    const set = (next) => { sequence = next; emit(); };

    // ── thumbnails ──────────────────────────────────────────────────────
    const thumbnail = () => {
      try {
        const doc = G.document;
        const src = doc && doc.getElementById('main-canvas');
        if (!src || !src.width || !src.height) return null;
        const out = doc.createElement('canvas');
        out.width = THUMB_W;
        out.height = Math.max(1, Math.round(THUMB_W * (src.height / src.width)));
        const ctx = out.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(src, 0, 0, out.width, out.height);
        const url = out.toDataURL('image/jpeg', 0.6);
        return typeof url === 'string' && url.startsWith('data:image/jpeg') ? url : null;
      } catch { return null; }
    };

    // ── editing ─────────────────────────────────────────────────────────
    const capture = () => {
      if (playing || busy) return null;
      if (sequence.snapshots.length >= cfg().maxSnapshots) {
        toast(`A sequence holds up to ${cfg().maxSnapshots} snapshots. Delete one to capture another.`, 'warning');
        return null;
      }
      const snap = Seq().createSnapshot(app.captureState(), {
        name: `Snapshot ${sequence.snapshots.length + 1}`,
        durationMs: cfg().defaultDurationMs,
        thumb: thumbnail(),
      });
      set(Seq().addSnapshot(sequence, snap));
      return snap;
    };
    const guard = (fn) => (...args) => { if (playing || busy) return; set(fn(sequence, ...args)); };
    const remove = guard((q, id) => Seq().removeSnapshot(q, id));
    const rename = guard((q, id, name) => Seq().renameSnapshot(q, id, name));
    const move = guard((q, id, to) => Seq().moveSnapshot(q, id, to));
    const setDuration = guard((q, id, ms) => Seq().setSnapshotDuration(q, id, ms));
    const setEasing = (name) => {
      if (!cfg().easings.some((e) => e.value === name)) return;
      set({ ...sequence, easing: name });
    };
    const setLoop = (on) => set({ ...sequence, loop: on === true });

    // ── applying frames ─────────────────────────────────────────────────
    // Frames that keep the same pens and sheet go through the light path (layers, page colour, redraw). A frame
    // whose pens or sheet differ (or whose margin, stroke width or precision differ), and the very first frame, take the full App#applyState (which validates them).
    const heavyKey = (st) => {
      const s = (st && st.settings) || {};
      return JSON.stringify([s.pens, s.paperSize, s.paperWidth, s.paperHeight, s.paperOrientation, s.documentUnits, s.margin, s.strokeWidth, s.precision]);
    };
    const applyFrame = (st) => {
      const key = heavyKey(st);
      if (key !== lastPenKey) {
        lastPenKey = key;
        app.applyState(st);
        return;
      }
      const S = settings();
      const Paper = Vectura.Paper;
      if (Paper && Paper.resolveProjectPaper) {
        const paper = Paper.resolveProjectPaper(st.settings, S.paperDefault);
        S.paper = paper;
        S.bgColor = paper.color;
      } else if (st.settings && st.settings.bgColor) {
        S.bgColor = st.settings.bgColor;
      }
      app.engine.importState(st.engine);
      app.render();
    };

    const swallowKeys = (e) => {
      if (e.key === 'Escape' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); stop(); return; }
      e.preventDefault();
      e.stopPropagation();
    };

    // ── playback ────────────────────────────────────────────────────────
    const finish = () => {
      if (raf != null && G.cancelAnimationFrame) G.cancelAnimationFrame(raf);
      raf = null;
      if (keyGuard) { G.document.removeEventListener('keydown', keyGuard, true); keyGuard = null; }
      G.document.body.classList.remove('presentation-playing');
    };

    const stop = () => {
      if (!playing) return false;
      playing = false;
      finish();
      const back = saved;
      saved = null;
      lastPenKey = null;
      progress = 0;
      if (back) app.applyState(back);
      emit();
      return true;
    };

    const clock = () => (G.performance ? G.performance.now() : Date.now());
    const tick = () => {
      if (!playing) return;
      const now = clock(); // not the rAF argument: its origin can differ from performance.now() across hosts
      const total = Seq().totalDurationMs(sequence);
      let elapsed = now - startedAt;
      if (!sequence.loop && elapsed >= total) {
        applyFrame(Seq().stateAt(sequence, total));
        stop();
        return;
      }
      if (sequence.loop && total > 0) elapsed %= total;
      if (now - lastDrawAt >= 1000 / cfg().playbackMaxFps) {
        lastDrawAt = now;
        applyFrame(Seq().stateAt(sequence, elapsed));
        progress = total > 0 ? Math.min(1, elapsed / total) : 0;
        emit();
      }
      raf = G.requestAnimationFrame(tick);
    };

    const play = () => {
      if (playing || busy || sequence.snapshots.length < 2) return false;
      saved = app.captureState();
      lastPenKey = null;
      playing = true;
      G.document.body.classList.add('presentation-playing');
      keyGuard = swallowKeys;
      G.document.addEventListener('keydown', keyGuard, true);
      startedAt = clock();
      lastDrawAt = -1e9;
      raf = G.requestAnimationFrame(tick);
      emit();
      return true;
    };

    // ── export ──────────────────────────────────────────────────────────
    const tick0 = () => new Promise((r) => setTimeout(r, 0));
    const exportAnimated = async () => {
      if (playing) stop();
      if (busy) return false;
      const builder = Vectura.AnimatedSvg;
      if (sequence.snapshots.length < 2) { toast('Capture at least two snapshots to export a sequence.', 'warning'); return false; }
      if (!builder || typeof builder.buildSequence !== 'function') { toast('Animated export unavailable', 'danger'); return false; }
      const ui = app.ui;
      const total = Seq().totalDurationMs(sequence);
      const E = cfg().export;
      let fps = E.fps;
      let count = Math.max(2, Math.ceil((total / 1000) * fps));
      let note = '';
      if (count > E.maxFrames) {
        count = E.maxFrames;
        fps = count / (total / 1000);
        note = fps < 1
          ? ` Playback is one frame every ${(1 / fps).toFixed(1)} seconds to stay within ${E.maxFrames} frames.`
          : ` Playback is ${fps.toFixed(1)} frames a second to stay within ${E.maxFrames} frames.`;
      }
      busy = true;
      cancelled = false;
      saved = app.captureState();
      lastPenKey = null;
      // The document shows frames while rendering: lock the canvas and panes (as playback does) and swallow keys, so an edit or
      // an Open cannot land between frames and be overwritten when the saved state is restored.
      G.document.body.classList.add('presentation-playing');
      keyGuard = swallowKeys;
      G.document.addEventListener('keydown', keyGuard, true);
      emit();
      const frames = [];
      let paths = 0;
      let dims = null;
      let precision = 2;
      try {
        for (let i = 0; i < count; i += 1) {
          if (cancelled) return false;
          const t = sequence.loop ? (i / count) * total : (i / (count - 1)) * total;
          applyFrame(Seq().stateAt(sequence, t));
          const snap = ui.getExportSnapshot();
          dims = dims || snap.prof;
          precision = snap.precision;
          const groups = [];
          snap.groups.forEach((group) => {
            const polylines = [];
            let width = 0.3;
            group.items.forEach((item) => {
              const pts = Array.isArray(item.path) ? item.path : null;
              if (pts && pts.length > 1 && pts.every((pt) => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y))) {
                polylines.push(pts.map((pt) => ({ x: pt.x, y: pt.y })));
                width = item.strokeWidth || width;
              }
            });
            if (polylines.length) groups.push({ stroke: (group.pen && group.pen.color) || 'black', strokeWidth: width, polylines });
          });
          paths += groups.reduce((a, g) => a + g.polylines.length, 0);
          if (paths > E.maxPaths) {
            throw new Error(`The sequence holds more than ${E.maxPaths.toLocaleString()} paths across its frames. Shorten the durations or reduce Density/Count on the heaviest layer.`);
          }
          frames.push({ background: settings().bgColor || null, groups });
          if (i % 2 === 1) { await tick0(); if (cancelled) return false; }
        }
      } catch (err) {
        toast(err && err.message ? err.message : 'Could not render the sequence.', 'danger', 8000);
        return false;
      } finally {
        const back = cancelled ? null : saved; // a replaced document is never overwritten by the old one
        saved = null;
        busy = false;
        lastPenKey = null;
        finish();
        if (back) app.applyState(back);
        emit();
      }
      if (cancelled) return false;
      if (!paths) { toast('Animated export needs line-mode paths (no continuous strokes found)', 'danger'); return false; }
      const svg = builder.buildSequence(frames, { width: dims.width, height: dims.height, fps, precision });
      const filename = 'vectura-sequence.svg';
      try {
        const result = await Vectura.Download.saveBlob(new Blob([svg], { type: 'image/svg+xml' }), filename);
        if (result !== 'cancelled') toast(`Exported ${filename}: ${frames.length} frames.${note}`, 'success', 6000);
      } catch (err) {
        if (G.console) G.console.error('presentation export failed', err);
        toast('Could not export the sequence. See the console for details.', 'danger');
      }
      return true;
    };

    // ── document field ──────────────────────────────────────────────────
    const toPayload = () => Seq().toJSON(sequence);
    const loadFromPayload = (raw) => {
      if (playing) stop();
      sequence = Seq().normalizeSequence(raw) || Seq().createSequence();
      emit();
    };
    // Called before a document is replaced (open, new, recovery): playback must not capture the wrong document.
    const beforeDocumentReplace = () => {
      if (busy) { cancelled = true; saved = null; lastPenKey = null; finish(); return; }
      if (playing) { playing = false; finish(); saved = null; lastPenKey = null; emit(); }
    };

    return {
      get sequence() { return sequence; },
      isPlaying: () => playing,
      isBusy: () => busy,
      progress: () => progress,
      // While frames are on screen the document to save is the one the user had.
      savedState: () => (playing || busy ? saved : null),
      subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
      capture, remove, rename, move, setDuration, setEasing, setLoop,
      play, stop, exportAnimated, toPayload, loadFromPayload, beforeDocumentReplace,
    };
  }

  UI.PresentationController = { create };
})();
