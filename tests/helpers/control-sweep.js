/*
 * Control sweep (punchlist w4 control audit). Drives every control in the Algorithm Configuration panel through
 * the DOM, one at a time from the same baseline, and records what it did:
 *   ok          - layer params changed and the generated geometry changed
 *   paramOnly   - params changed but the geometry did not (by design in this mode, or broken)
 *   noParam     - the control changed nothing in layer.params (unbound control)
 *   error       - driving the control threw
 *
 * Runs in jsdom (tests) and in a real browser (inject with page.addScriptTag). It only uses `window`.
 */
(function controlSweepFactory(root) {
  'use strict';

  const SKIP_SELECTOR = [
    '.live-gate', // the Live / Generate row is audited separately
    '.hg-preset-gallery', '.hg-preset-trigger', '.hg-preset-option', '[class*="preset"]', // preset picker (other lane)
  ].join(',');

  const create = (window) => {
    const { document } = window;
    const app = () => window.app;
    const host = () => document.getElementById('dynamic-controls');
    const clone = (v) => JSON.parse(JSON.stringify(v));

    const pathSig = (layer) => {
      let h = 2166136261 >>> 0;
      let n = 0;
      const mix = (v) => {
        const s = String(Math.round(Number(v) * 1000));
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
        n++;
      };
      const mixStr = (str) => {
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
        n++;
      };
      const walk = (paths) => {
        if (!Array.isArray(paths)) return;
        mix(paths.length);
        paths.forEach((p) => {
          if (!p) return;
          if (p.meta && p.meta.kind === 'circle') { mix(p.meta.cx); mix(p.meta.cy); mix(p.meta.r ?? p.meta.rx); }
          // Pen / weight / tone assignments ride on meta, not on the coordinates.
          if (p.meta) {
            Object.keys(p.meta).sort().forEach((k) => {
              const v = p.meta[k];
              if (typeof v === 'number') mix(v);
              else if (typeof v === 'string' || typeof v === 'boolean') { mixStr(k + '=' + v); }
              else if (Array.isArray(v) && k !== 'anchors' && k !== 'originalAnchors' && v.every((x) => typeof x === 'number')) {
                mixStr(k + '=' + v.join(',')); // dash patterns (meta.strokeDash)
              }
            });
          }
          if (!Array.isArray(p)) return;
          mix(p.length);
          p.forEach((pt) => { if (pt) { mix(pt.x); mix(pt.y); } });
          // The universal curve fit (Smoothing / Simplify / Curves) lands as bezier anchors on meta.
          const anchors = p.meta && p.meta.anchors;
          if (Array.isArray(anchors)) {
            mix(anchors.length);
            anchors.forEach((a) => {
              if (!a) return;
              mix(a.x); mix(a.y);
              ['in', 'out', 'handleIn', 'handleOut'].forEach((k) => { if (a[k]) { mix(a[k].x); mix(a[k].y); } });
            });
          }
        });
      };
      // Whole document: a scene-tree leaf (light, ground, boolean group) draws through its scene group.
      const layers = (app().engine.layers || []).slice();
      if (layer && !layers.includes(layer)) layers.push(layer);
      layers.forEach((l) => { walk(l.paths); walk(l.displayPaths); walk(l.scenePaths); });
      return `${n}:${h.toString(16)}`;
    };

    const changedKeys = (a, b) => {
      const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
      const out = [];
      keys.forEach((k) => { if (JSON.stringify(a?.[k]) !== JSON.stringify(b?.[k])) out.push(k); });
      return out;
    };

    // Info "i" buttons live inside label spans; their glyph is not part of the label.
    const textOf = (el) => {
      if (!el) return '';
      const copy = el.cloneNode(true);
      copy.querySelectorAll('.info-btn').forEach((b) => b.remove());
      return String(copy.textContent || '').replace(/\s+/g, ' ').trim();
    };
    const labelOf = (el) => {
      const aria = el.getAttribute('aria-label');
      if (aria) return aria;
      if (el.id) {
        const lab = document.querySelector(`label[for="${el.id}"]`);
        if (lab) return textOf(lab);
      }
      let node = el.parentElement;
      for (let i = 0; i < 4 && node && node !== host(); i++) {
        const lab = node.querySelector('.control-label, label');
        if (lab && !lab.contains(el)) return textOf(lab).slice(0, 60);
        if (node.getAttribute && node.getAttribute('aria-label')) return node.getAttribute('aria-label');
        node = node.parentElement;
      }
      return textOf(el).slice(0, 40) || el.className || el.tagName;
    };

    const isShown = (el) => {
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.hidden) return false;
        if (n.classList && n.classList.contains('hidden')) return false; // utility class (display: none)
        if (n.style && n.style.display === 'none') return false;
      }
      return true;
    };

    /** Every drivable control in the panel, keyed `kind:label#ordinal`. */
    const enumerate = () => {
      const h = host();
      if (!h) return [];
      const out = [];
      const seen = new Map();
      const push = (kind, el) => {
        if (el.closest(SKIP_SELECTOR) || el.disabled || !isShown(el)) return;
        if (el.closest('.is-disabled, [aria-disabled="true"]')) return; // rows the panel greys out (e.g. scene3d markRowDisabled)
        const label = labelOf(el);
        const base = `${kind}:${label}`;
        const ord = seen.get(base) || 0;
        seen.set(base, ord + 1);
        out.push({ key: `${base}#${ord}`, kind, label, el });
      };
      h.querySelectorAll('input[type="range"]').forEach((el) => push('range', el));
      h.querySelectorAll('select').forEach((el) => push('select', el));
      h.querySelectorAll('input[type="checkbox"]').forEach((el) => push('checkbox', el));
      h.querySelectorAll('[role="radiogroup"]').forEach((el) => push('radio', el));
      h.querySelectorAll('input[type="color"]').forEach((el) => push('color', el));
      return out;
    };

    const fire = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));

    const drive = (c) => {
      const { el, kind } = c;
      if (kind === 'range') {
        const min = Number(el.min || 0); const max = Number(el.max || 100);
        const step = Number(el.step) > 0 ? Number(el.step) : 1;
        const cur = Number(el.value);
        let next = min + (max - min) * 0.73;
        next = Math.round((next - min) / step) * step + min;
        if (Math.abs(next - cur) < step / 2) next = Math.round((min + (max - min) * 0.27 - min) / step) * step + min;
        el.value = String(next);
        fire(el, 'input');
        fire(el, 'change');
        return String(next);
      }
      if (kind === 'select') {
        const opts = Array.from(el.options).filter((o) => !o.disabled);
        const alt = opts.find((o) => o.value !== el.value);
        if (!alt) return null;
        el.value = alt.value;
        fire(el, 'input');
        fire(el, 'change');
        return alt.value;
      }
      if (kind === 'checkbox') {
        el.checked = !el.checked;
        fire(el, 'input');
        fire(el, 'change');
        return String(el.checked);
      }
      if (kind === 'radio') {
        const btns = Array.from(el.querySelectorAll('[role="radio"]'));
        const alt = btns.find((b) => b.getAttribute('aria-checked') !== 'true' && !b.disabled);
        if (!alt) return null;
        alt.click();
        return textOf(alt) || alt.getAttribute('aria-label');
      }
      if (kind === 'color') {
        el.value = el.value === '#ff0000' ? '#00ff00' : '#ff0000';
        fire(el, 'input');
        fire(el, 'change');
        return el.value;
      }
      return null;
    };

    const freshLayer = (type) => {
      const a = app();
      const engine = a.engine;
      (engine.layers || []).slice().forEach((l) => { try { engine.removeLayer(l.id); } catch (_) { /* ignore */ } });
      engine.addLayer(type);
      const layer = engine.getActiveLayer();
      // New layers roll a random seed (src/core/layer.js). Pin it so a sweep is repeatable: a saturated budget or a
      // gated branch can depend on the seed.
      if (layer && layer.params && typeof layer.params.seed === 'number') layer.params.seed = 4242;
      if (window.Vectura.LiveGate) window.Vectura.LiveGate.reset();
      a.regen({ force: true });
      a.ui.renderLayers();
      a.ui.buildControls();
      return layer;
    };

    // `fast` skips the regeneration: generation is seeded, so the baseline geometry is known (baseSig) and the
    // next control's own regen starts from the baseline params. Halves the cost of a sweep.
    const restore = (layer, baseline, fast) => {
      const a = app();
      layer.params = clone(baseline);
      if (!fast) a.regen({ force: true });
      a.ui.buildControls();
    };

    /** Sweep one algorithm. Returns { type, controls: [{ key, kind, label, value, status, keys }] }. */
    // A confirmAbove slider opens a "Heavy computation" dialog; accept it so the commit lands.
    const acceptDialogs = () => {
      let n = 0;
      document.querySelectorAll('.vectura-dialog-footer .add-btn, .vectura-dialog-footer .hdr-btn.is-danger').forEach((btn) => {
        if (btn.offsetParent !== null || btn.isConnected) { btn.click(); n++; }
      });
      return n;
    };

    const sweepType = async (type, opts = {}) => {
      const layer = freshLayer(type);
      const baseline = clone(layer.params);
      const baseSig = pathSig(layer);
      const fast = opts.fast === true;
      const keys = enumerate().map((c) => c.key);
      const results = [];
      for (const key of keys) {
        restore(layer, baseline, fast);
        if (opts.settle) await opts.settle();
        const c = enumerate().find((x) => x.key === key);
        if (!c) { results.push({ key, status: 'gone' }); continue; }
        const beforeParams = clone(layer.params);
        const beforeSig = fast ? baseSig : pathSig(layer);
        let value = null;
        const engine = app().engine;
        const realGenerate = engine.generate;
        let generated = 0;
        engine.generate = function countedGenerate(...args) { generated++; return realGenerate.apply(this, args); };
        try {
          value = drive(c);
        } catch (err) {
          engine.generate = realGenerate;
          results.push({ key, kind: c.kind, label: c.label, status: 'error', error: String(err && err.message || err) });
          continue;
        }
        if (value === null) { results.push({ key, kind: c.kind, label: c.label, status: 'undrivable' }); continue; }
        const confirmed = acceptDialogs() > 0;
        if (opts.settle) await opts.settle();
        engine.generate = realGenerate;
        const live = app().engine.getActiveLayer();
        const changed = changedKeys(beforeParams, live.params).filter((k) => k !== 'preset');
        // In fast mode the drawn geometry may still be the previous control's; a control that did not
        // regenerate has, by definition, not changed the geometry.
        const sig = fast && !generated ? beforeSig : pathSig(live);
        let status = 'ok';
        if (!changed.length) status = 'noParam';
        else if (sig === beforeSig) status = 'paramOnly';
        const row = { key, kind: c.kind, label: c.label, value, status, keys: changed, regen: generated > 0 };
        if (confirmed) row.confirmed = true;
        // Render-time controls (e.g. Curves) change the canvas, not the stored geometry. A browser run can pass a
        // canvas hash to tell those apart from controls that do nothing.
        if (status === 'paramOnly' && opts.canvasSig) {
          const afterParams = clone(live.params);
          live.params = clone(beforeParams);
          app().render();
          const was = opts.canvasSig();
          live.params = afterParams;
          app().render();
          if (opts.canvasSig() !== was) row.status = 'renderOnly';
        }
        results.push(row);
        if (opts.onEach) opts.onEach(row);
      }
      restore(layer, baseline);
      return { type, controls: results };
    };

    return { enumerate, drive, pathSig, sweepType, freshLayer, changedKeys };
  };

  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VecturaControlSweep = api;
}(typeof window !== 'undefined' ? window : globalThis));
