/*
 * Vectura Studio - DialSlider (layer-effects 1C, spec 11.5).
 *
 * One component for every angle: the Mirror panel's drag-to-rotate dial beside a slider with a value
 * box. Look and behavior are lifted from the Mirror panel unchanged:
 *   - mouse: absolute (click or drag points the pin; Shift snaps 15 deg, or 5 on a range dial);
 *   - touch: relative fine drag, TOUCH_DIAL_DEG_PER_PX deg per px, a tap changes nothing (TUX-027);
 *   - double-click resets to the default; the slider row's own finger drag uses the same fine rule;
 *   - 'compass' dials (the default for every angle) show the value as a compass bearing, 0 at the top;
 *     'range' dials map the top semicircle onto [min, max] (Mirror's tile-angle gauge) and are an explicit opt-in.
 *
 *   UI.DialSlider.html(def)              the dial + slider row markup
 *   UI.DialSlider.bind(root, cfg)        wire every .mp-dial in root to its (already hydrated) range input
 *   UI.DialSlider.sync(root, param, v)   move the pin when the value changes elsewhere
 *   UI.DialSlider.mount(host, { label, value, min, max, step, defaultValue, onChange, onCommit })
 *
 * def: { param, label, value, min=0, max=360, step?, fmt='deg', mode='compass'|'range', modeAttr?,
 *        offset? (compass only: the pin sits at value + offset degrees, so a param stored 0 = east can use the
 *        0-up dial; the slider and value box stay in the param's own units),
 *        ariaLabel?, rowClass?, groupClass?, labelHtml?, noteHtml?, disabled?, locked? }
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // step (optional): a fractional step rounds the pointer angle to that step instead of whole degrees, so a
  // 0.01-step param stores what the pointer points at (the pre-DialSlider AngleDial committed to its step).
  function pointToAngleDeg(clientX, clientY, rect, shift, step) {
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    deg = ((deg % 360) + 360) % 360;
    if (shift) deg = Math.round(deg / 15) * 15;
    else if (Number.isFinite(step) && step > 0 && step < 1) {
      const dec = (String(step).split('.')[1] || '').length;
      deg = Number((Math.round(deg / step) * step).toFixed(dec));
    } else deg = Math.round(deg);
    return deg >= 360 ? deg - 360 : deg;
  }

  // Fold a compass angle into a param's own [min, max] domain (the AngleDial rule, kept so a click gives the
  // value main gave). Full-circle domains fold modularly. Narrower ones (0..180, -90..90) take whichever of
  // the 360-degree twins needs the smallest clamp, so a click on the far side saturates to the nearest edge.
  const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function wrapToDomain(deg, min = 0, max = 360) {
    const span = max - min;
    if (!Number.isFinite(span) || span <= 0) return deg;
    if (span >= 360) return ((((deg - min) % span) + span) % span) + min;
    const folded = ((((deg - min) % 360) + 360) % 360) + min;
    const candidates = [folded - 360, folded, folded + 360];
    let best = candidates[0];
    let bestAdj = Math.abs(clampNum(candidates[0], min, max) - candidates[0]);
    for (let i = 1; i < candidates.length; i += 1) {
      const adj = Math.abs(clampNum(candidates[i], min, max) - candidates[i]);
      if (adj < bestAdj) { best = candidates[i]; bestAdj = adj; }
    }
    return clampNum(best, min, max);
  }

  // TUX-027: touch fine drag. A finger moves the value RELATIVE to where the drag started: exactly
  // TOUCH_DIAL_DEG_PER_PX degrees per px of horizontal travel. A tap never changes the value. Compass
  // dials round to whole degrees and wrap to 0..359; range dials round and clamp to [min, max].
  const TOUCH_DIAL_DEG_PER_PX = 0.5;
  function touchDialValue(start, dx, mode, min, max) {
    const v = Math.round(start + dx * TOUCH_DIAL_DEG_PER_PX);
    if (mode === 'range' || mode === 'elevation') return Math.max(min, Math.min(max, v));
    // control-consistency: a multi-turn domain (e.g. a +-720 twist) keeps counting past a full turn.
    if (Number.isFinite(min) && Number.isFinite(max) && max - min > 360) return Math.max(min, Math.min(max, v));
    if (Number.isFinite(min) && Number.isFinite(max) && max - min < 360) return wrapToDomain(v, min, max);
    // A signed full-circle domain (-180..180) folds into [min, min + 360); 0..360 folds exactly as before.
    const lo = Number.isFinite(min) && min < 0 ? min : 0;
    return ((((v - lo) % 360) + 360) % 360) + lo;
  }

  // control-consistency: a multi-turn domain (span > 360, e.g. a +-720 twist). The pointer gives a bearing in
  // 0..359; the value takes the 360-degree twin of that bearing nearest the current value, so dragging round
  // the dial counts on through whole turns instead of snapping back into the first turn.
  function nearestTurn(bearing, current, min, max) {
    const cur = Number.isFinite(current) ? current : 0;
    const k = Math.round((cur - bearing) / 360);
    return clampNum(bearing + k * 360, min, max);
  }

  // control-consistency: THE rule for which parameters get the dial, shared by the algorithm panel, the card
  // controls and the Marbling gesture editor. `angle` defs and degree `range` defs ('°' unit or a "(°)" label)
  // get a dial: a compass for full-circle and multi-turn spans, the Mirror-style range gauge for spans of 180
  // or less. `cfg` is the display config ({ min, max }); it defaults to the def's display or stored bounds.
  // Returns 'compass' | 'range' | null (null = a plain slider).
  function modeForDef(def, cfg) {
    if (!def || def.noDial) return null;
    const isDeg = def.type === 'range' && (def.displayUnit === '\u00b0' || /\(\u00b0\)\s*$/.test(def.label || ''));
    if (def.type !== 'angle' && !isDeg) return null;
    const min = cfg && cfg.min !== undefined ? cfg.min : (def.displayMin !== undefined ? def.displayMin : def.min);
    const max = cfg && cfg.max !== undefined ? cfg.max : (def.displayMax !== undefined ? def.displayMax : def.max);
    const span = max - min;
    if (def.dialMode === 'elevation') return 'elevation';
    if (def.dialMode === 'range') return span <= 180 ? 'range' : null;
    if (def.type === 'angle' || span >= 360) return 'compass';
    return span <= 180 ? 'range' : null;
  }

  function dialRangeMeta(dial) {
    const min = Number(dial?.getAttribute('aria-valuemin'));
    const max = Number(dial?.getAttribute('aria-valuemax'));
    return { min: Number.isFinite(min) ? min : 45, max: Number.isFinite(max) ? max : 135 };
  }
  function compassMeta(dial) {
    const min = Number(dial?.getAttribute('aria-valuemin'));
    const max = Number(dial?.getAttribute('aria-valuemax'));
    return { min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 360 };
  }
  // value -> pin compass angle (deg, 0 = up, clockwise) for a range-gauge dial.
  function rangePinAngle(value, min, max) {
    const center = (min + max) / 2;
    const half = (max - min) / 2 || 1;
    const frac = Math.max(-1, Math.min(1, (value - center) / half));
    return (frac * 90 + 360) % 360;
  }
  // pointer compass angle -> value for a range-gauge dial.
  function rangeValueFromCompass(compassDeg, min, max) {
    const center = (min + max) / 2;
    const half = (max - min) / 2 || 1;
    const signed = compassDeg <= 180 ? compassDeg : compassDeg - 360;
    const frac = Math.max(-1, Math.min(1, signed / 90));
    return Math.round(center + frac * half);
  }

  // Elevation protractor: the pin is a line at `value` degrees above the right-hand horizon, so 0 points right
  // (compass 90) and 90 points up (compass 0). Compass angle = 90 - value.
  function elevationPinAngle(value) {
    return (((90 - value) % 360) + 360) % 360;
  }
  // pointer compass angle -> elevation value. The lower right quadrant clamps to min, the left half to max.
  function elevationValueFromCompass(compassDeg, min, max) {
    const c = ((compassDeg % 360) + 360) % 360;
    const v = c <= 180 ? 90 - c : 450 - c;
    return Math.round(Math.max(min, Math.min(max, v)));
  }

  function fireDialBlip(dial) {
    const pin = dial.querySelector('.mp-dial-pin');
    if (!pin) return;
    const angle = parseFloat(pin.style.getPropertyValue('--angle')) || 0;
    const colorRaw = getComputedStyle(dial).getPropertyValue('--mp-type-color').trim()
      || getComputedStyle(dial).getPropertyValue('--vx-type-color').trim();
    let rgb = '78, 158, 225';
    try {
      const n = parseInt(colorRaw.replace('#', ''), 16);
      if (Number.isFinite(n) && /^#[0-9a-f]{6}$/i.test(colorRaw)) rgb = `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
    } catch (_) {}

    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    const SIZE = 50;
    const cvs = document.createElement('canvas');
    cvs.width = SIZE * DPR;
    cvs.height = SIZE * DPR;
    cvs.style.cssText = `position:absolute;top:0;left:0;width:${SIZE}px;height:${SIZE}px;pointer-events:none;border-radius:50%;z-index:1;`;
    dial.appendChild(cvs);

    const ctx = cvs.getContext && cvs.getContext('2d');
    if (!ctx) { cvs.remove(); return; }
    ctx.scale(DPR, DPR);

    // Dial geometry in CSS px: 50x50 face, pin 20px from center.
    const CX = 25, CY = 25, DIAL_R = 25, PIN_LEN = 20;
    const rad = angle * Math.PI / 180;
    const tipX = CX + Math.sin(rad) * PIN_LEN;
    const tipY = CY - Math.cos(rad) * PIN_LEN;
    const MAX_R = DIAL_R + PIN_LEN + 1;
    const DURATION = 480;
    const start = performance.now();

    (function frame(now) {
      const t = Math.min((now - start) / DURATION, 1);
      const ringR = (1 - (1 - t) * (1 - t)) * MAX_R;
      const alpha = (1 - t * t * t) * 0.65;
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.save();
      ctx.beginPath();
      ctx.arc(CX, CY, DIAL_R - 0.5, 0, Math.PI * 2);
      ctx.clip();
      if (ringR > 0.5) {
        ctx.beginPath();
        ctx.arc(tipX, tipY, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
      if (t < 1) requestAnimationFrame(frame);
      else cvs.remove();
    }(performance.now()));
  }

  // The dial face only (used by html() and by callers that wrap it in their own row).
  function faceHtml(def) {
    const range = def.mode === 'range';
    const elev = def.mode === 'elevation';
    const min = def.min != null ? def.min : (range ? 45 : 0);
    const max = def.max != null ? def.max : (range ? 135 : 360);
    const value = def.value != null ? def.value : min;
    const offset = !range && Number.isFinite(def.offset) ? def.offset : 0;
    const pin = elev ? elevationPinAngle(value) : range ? rangePinAngle(value, min, max) : value + offset;
    const attrs = [
      'class="mp-dial vx-dial"', 'role="slider"', `aria-valuemin="${min}"`, `aria-valuemax="${max}"`,
      `aria-valuenow="${value}"`, `aria-label="${esc(def.ariaLabel || def.label)}"`, `data-dial-param="${esc(def.param)}"`,
    ];
    if (def.modeAttr || range || elev) attrs.push(`data-dial-mode="${elev ? 'elevation' : range ? 'range' : 'compass'}"`);
    if (offset) attrs.push(`data-dial-offset="${offset}"`);
    if (def.disabled) attrs.push('aria-disabled="true"');
    return `<div ${attrs.join(' ')}>`
      + `<span class="mp-dial-tick"></span><span class="mp-dial-tick mp-tick-90"></span>${range ? '' : '<span class="mp-dial-tick mp-tick-180"></span>'}<span class="mp-dial-tick mp-tick-270"></span>`
      + `<div class="mp-dial-pin vx-dial-pin" style="--angle: ${pin}deg;"></div><div class="mp-dial-knob"></div></div>`;
  }

  function html(def) {
    const P = UI.PairedSlider;
    const min = def.min != null ? def.min : (def.mode === 'range' ? 45 : 0);
    const max = def.max != null ? def.max : (def.mode === 'range' ? 135 : 360);
    const slider = P.hostHtml({ param: def.param, min, max, step: def.step, fmt: def.fmt || 'deg', label: def.label, locked: def.locked });
    return `<div class="mp-dial-row vx-dial-row${def.rowClass || ''}">${faceHtml({ ...def, min, max })}`
      + `<div class="mp-ctrl-grp vx-field${def.groupClass || ''}"><div class="mp-ctrl-lbl vx-field-lbl">${def.labelHtml != null ? def.labelHtml : esc(def.label)}</div>${slider}${def.noteHtml || ''}</div></div>`;
  }

  function sync(root, param, v) {
    const dial = root.querySelector(`.mp-dial[data-dial-param="${param}"]`);
    if (!dial) return;
    const pin = dial.querySelector('.mp-dial-pin');
    if (pin) {
      let pinDeg = v + (Number(dial.dataset.dialOffset) || 0);
      const dm = dial.dataset.dialMode || 'compass';
      if (dm === 'range') {
        const meta = dialRangeMeta(dial);
        pinDeg = rangePinAngle(v, meta.min, meta.max);
      } else if (dm === 'elevation') {
        pinDeg = elevationPinAngle(v);
      }
      pin.style.setProperty('--angle', `${pinDeg}deg`);
    }
    dial.setAttribute('aria-valuenow', String(v));
  }

  // cfg: { defaultFor(param) -> number|undefined }. Needs the row's range input hydrated first
  // (UI.PairedSlider.hydrate), because the dial drives the slider by dispatching input/change.
  function bind(root, cfg = {}) {
    root.querySelectorAll('.mp-dial').forEach((dial) => {
      const row = dial.closest('.mp-dial-row');
      const dialParam = dial.dataset.dialParam;
      const slider = row && dialParam && row.querySelector(`input[type=range][data-param="${dialParam}"]`);
      if (!slider) return;
      const readMods = (ev) => (Vectura.InputModifiers ? Vectura.InputModifiers.readModifiers(ev) : { shift: false });
      let activePointerId = null;
      const apply = (ev) => {
        if (slider.disabled) return;
        const r = dial.getBoundingClientRect();
        let v;
        if ((dial.dataset.dialMode || 'compass') === 'elevation') {
          const { min, max } = dialRangeMeta(dial);
          const compass = pointToAngleDeg(ev.clientX, ev.clientY, r, false);
          v = elevationValueFromCompass(compass, min, max);
          if (readMods(ev).shift) v = Math.max(min, Math.min(max, Math.round(v / 5) * 5));
        } else if ((dial.dataset.dialMode || 'compass') === 'range') {
          // Top-semicircle gauge: map pointer onto [min,max]; snap to 5 with Shift.
          const { min, max } = dialRangeMeta(dial);
          const compass = pointToAngleDeg(ev.clientX, ev.clientY, r, false);
          v = rangeValueFromCompass(compass, min, max);
          if (readMods(ev).shift) v = Math.round(v / 5) * 5;
        } else {
          const off = Number(dial.dataset.dialOffset) || 0;
          const sStep = parseFloat(slider.step);
          v = pointToAngleDeg(ev.clientX, ev.clientY, r, readMods(ev).shift, sStep);
          if (off) v = ((v - off) % 360 + 360) % 360;
          const cm = compassMeta(dial);
          if (cm.max - cm.min < 360) v = wrapToDomain(v, cm.min, cm.max); // 0..180: the far side saturates to the nearest edge
          else if (cm.max - cm.min > 360) v = nearestTurn(v, +slider.value, cm.min, cm.max); // multi-turn: keep whole turns
          else if (cm.min < 0 && v > cm.max) v -= 360; // signed domain: 270 deg reads as -90
        }
        if (+slider.value === v) return;
        slider.value = v;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      };
      // Touch fine drag state (per dial element; never keyed on the param name).
      let touchDrag = null;
      let startHist = 0;
      let startValue = null; // value at pointerdown, restored if the browser cancels the gesture
      const dialMode = () => (dial.dataset.dialMode || 'compass');
      const fineBounds = () => (dialMode() === 'range' || dialMode() === 'elevation' ? dialRangeMeta(dial) : compassMeta(dial));
      dial.addEventListener('pointerdown', (e) => {
        if (slider.disabled) return;
        e.preventDefault();
        activePointerId = e.pointerId;
        try { dial.setPointerCapture(e.pointerId); } catch (_) {}
        dial.classList.add('is-dragging');
        startValue = +slider.value;
        startHist = (Vectura.app || window.app)?.history?.length || 0;
        if (e.pointerType === 'touch') {
          // Relative drag: no apply() on pointerdown, so a pure tap changes nothing.
          touchDrag = { x: e.clientX, y: e.clientY, acc: 0, v0: startValue, moved: false };
          return;
        }
        touchDrag = null;
        apply(e);
      });
      dial.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activePointerId) return;
        if (!touchDrag) { apply(e); return; }
        if (slider.disabled) return;
        const { min, max } = fineBounds();
        // Fine drag, 0.5 deg per px of travel: horizontal travel counts as-is, vertical travel counts
        // clockwise on the right half of the dial and counter-clockwise on the left, so a finger
        // dragging up or down beside the centre turns it too.
        const cr = dial.getBoundingClientRect();
        const side = e.clientX >= cr.left + cr.width / 2 ? 1 : -1;
        touchDrag.acc += (e.clientX - touchDrag.x) + (e.clientY - touchDrag.y) * side;
        touchDrag.x = e.clientX; touchDrag.y = e.clientY;
        const v = touchDialValue(touchDrag.v0, touchDrag.acc, dialMode(), min, max);
        if (+slider.value === v) return;
        touchDrag.moved = true;
        slider.value = v;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const end = (e) => {
        if (e.pointerId !== activePointerId) return;
        activePointerId = null;
        dial.classList.remove('is-dragging');
        try { dial.releasePointerCapture(e.pointerId); } catch (_) {}
        if (e.type === 'pointercancel') {
          // The browser took the gesture (scroll, system gesture): put the start value back, no history.
          if (startValue != null && +slider.value !== startValue) {
            slider.value = startValue;
            slider.dispatchEvent(new Event('input', { bubbles: true }));
          }
          // The panel pushes its pre-gesture snapshot on the first input; a cancelled gesture drops it.
          const app = Vectura.app || window.app;
          if (app && app.cancelLastHistory && (app.history?.length || 0) > startHist) app.cancelLastHistory();
          touchDrag = null;
          startValue = null;
          return;
        }
        startValue = null;
        const wasTouch = !!touchDrag;
        const moved = !wasTouch || touchDrag.moved;
        touchDrag = null;
        if (!moved) return; // a touch tap pushes no history
        slider.dispatchEvent(new Event('change', { bubbles: true }));
        fireDialBlip(dial);
      };
      dial.addEventListener('pointerup', end);
      dial.addEventListener('pointercancel', end);
      // touch-alt: TUX-038 via attachResetHold - the row's label long-press resets the same param
      dial.addEventListener('dblclick', (e) => {
        e.preventDefault();
        if (!slider || slider.disabled) return;
        const d = cfg.defaultFor ? cfg.defaultFor(dialParam) : undefined;
        if (d == null) return;
        slider.value = d;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
      });

      // The row's own range slider uses the same fine rule for finger/pen drags (it is 120 px wide, so
      // the generic RangeTouch gain would turn 40 px into ~150 deg). The generic controller is switched
      // off for this input; mouse stays native. Direction lock matches TUX-043: past 8 px, mostly
      // vertical = scroll (value untouched).
      // touch-alt: TUX-043 via touchDialValue - this row's own finger drag (sg/sEnd below) replaces RangeTouch
      slider.setAttribute('data-range-touch', 'off');
      let sg = null;
      let sHeld = null; // { value, until } while a finger gesture (and its native tail) is guarded
      const LOCK_PX = 8;
      const GUARD_MS = 500;
      slider.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' || slider.disabled || (sg && sg.id !== e.pointerId)) return;
        sg = { id: e.pointerId, x0: e.clientX, y0: e.clientY, v0: +slider.value, mode: 'undecided', moved: false };
        sHeld = { value: slider.value, until: Infinity };
      });
      slider.addEventListener('pointermove', (e) => {
        if (!sg || e.pointerId !== sg.id) return;
        const dx = e.clientX - sg.x0;
        if (sg.mode === 'undecided') {
          const dy = e.clientY - sg.y0;
          if (Math.hypot(dx, dy) <= LOCK_PX) return;
          sg.mode = Math.abs(dx) < Math.abs(dy) ? 'scroll' : 'drag';
          if (sg.mode === 'drag') { try { slider.setPointerCapture(e.pointerId); } catch (_) {} }
        }
        if (sg.mode !== 'drag') return;
        const { min, max } = fineBounds();
        const v = touchDialValue(sg.v0, dx, dialMode(), min, max);
        if (+slider.value === v) return;
        sg.moved = true;
        slider.value = v;
        sHeld.value = slider.value;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const sEnd = (e) => {
        if (!sg || e.pointerId !== sg.id) return;
        const g = sg;
        sg = null;
        try { slider.releasePointerCapture(e.pointerId); } catch (_) {}
        if (e.type === 'pointercancel') {
          if (g.moved) {
            slider.value = g.v0;
            slider.dispatchEvent(new Event('input', { bubbles: true }));
          }
          sHeld = { value: String(g.v0), until: performance.now() + GUARD_MS };
          return;
        }
        sHeld.until = performance.now() + GUARD_MS;
        if (g.moved) slider.dispatchEvent(new Event('change', { bubbles: true }));
      };
      slider.addEventListener('pointerup', sEnd);
      slider.addEventListener('pointercancel', sEnd);
      // Native (trusted) input/change from the browser's own range handling would set an absolute value;
      // swallow them while a gesture runs and for GUARD_MS after (the native tap lands late).
      const sGuard = (e) => {
        if (!slider.isConnected) {
          window.removeEventListener('input', sGuard, true);
          window.removeEventListener('change', sGuard, true);
          return;
        }
        if (e.target !== slider || !e.isTrusted || !sHeld || performance.now() > sHeld.until) return;
        if (slider.value !== sHeld.value) slider.value = sHeld.value;
        e.stopImmediatePropagation();
      };
      window.addEventListener('input', sGuard, true);
      window.addEventListener('change', sGuard, true);
    });
  }

  function mount(host, opts = {}) {
    const param = opts.param || 'value';
    const def = {
      param, label: opts.label || 'Angle', value: opts.value, min: opts.min, max: opts.max,
      step: opts.step, fmt: opts.fmt, mode: opts.mode, ariaLabel: opts.ariaLabel, offset: opts.offset,
    };
    host.innerHTML = html(def);
    const instances = UI.PairedSlider.hydrate(host, {
      value: () => opts.value,
      defaults: () => opts.defaultValue,
      onChange: (p, v, info) => { sync(host, p, v); if (opts.onChange) opts.onChange(v, info); },
      onCommit: (p, v) => { if (opts.onCommit) opts.onCommit(v); },
    });
    bind(host, { defaultFor: () => opts.defaultValue });
    return {
      el: host.firstElementChild,
      setValue(v) { instances[param]?.setValue?.(v); sync(host, param, v); },
      destroy() { Object.values(instances).forEach((i) => i.destroy && i.destroy()); host.innerHTML = ''; },
    };
  }

  UI.DialSlider = {
    html, faceHtml, bind, sync, mount, modeForDef,
    pointToAngleDeg, wrapToDomain, touchDialValue, nearestTurn, TOUCH_DIAL_DEG_PER_PX,
    dialRangeMeta, rangePinAngle, rangeValueFromCompass, elevationPinAngle, elevationValueFromCompass, fireDialBlip,
  };
})();
